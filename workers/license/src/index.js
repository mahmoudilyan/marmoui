/**
 * Marmo license Worker (api.marmoui.com).
 *
 * Stateless: all license data lives in Stripe (customer, subscription status,
 * `metadata.github_owner`). Keys are Ed25519-signed and verified offline by
 * the CLI and the GitHub Action; this Worker only issues and refreshes them.
 *
 * Routes
 *   GET  /v1/health
 *   GET  /v1/claim?session_id=cs_...   issue the key for a completed Checkout Session (idempotent)
 *   POST /v1/refresh {key}             re-issue a subscription key while the subscription is payable
 *   POST /v1/webhook                   Stripe webhook (checkout.session.completed, charge.dispute.created)
 *   OPTIONS *                          CORS preflight (claim + refresh only)
 *
 * Environment (secrets via `wrangler secret put`, never in wrangler.toml):
 *   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, ED25519_PRIVATE_KEY_K1 (PKCS#8 PEM),
 *   RESEND_API_KEY, REVOKED (comma list of cus_ ids), OWNER_EMAIL, MAIL_FROM.
 * Optional vars: SIGNING_KID (default "k1"), PUBLIC_KEYS (JSON {kid: PEM or JWK x},
 *   replaces the built-in k1), ACTION_REF (Action shown in the email).
 */

import {
  BUILTIN_PUBLIC_KEYS,
  GRACE_SECONDS,
  LicenseError,
  PLANS,
  buildPayload,
  importPrivateKeyPem,
  importPublicKeys,
  normalizeGithubOwner,
  signLicense,
  verifyLicense,
} from './license.js';
import {
  StripeError,
  getCharge,
  getCheckoutSession,
  getSubscription,
  setCustomerGithubOwner,
  verifyStripeSignature,
} from './stripe.js';
import { EmailError, buildDisputeEmail, buildLicenseEmail, escapeHtml, sendEmail } from './email.js';

export const SERVICE = 'marmo-license';
export const ALLOWED_ORIGINS = Object.freeze(['https://www.marmoui.com', 'http://localhost:3000']);
const CORS_PATHS = new Set(['/v1/claim', '/v1/refresh']);

/** Subscription statuses that may still receive a (refreshed) key. */
export const PAYABLE_STATUSES = Object.freeze(['active', 'trialing', 'past_due']);

const MAX_BODY_BYTES = 1024 * 1024; // Stripe events are far smaller.
const SESSION_ID_RE = /^cs_(?:test|live)_[A-Za-z0-9]{1,250}$/;

/** Error with an HTTP status and a message that is safe to return. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function corsHeaders(request, pathname) {
  const origin = request.headers.get('Origin');
  if (!CORS_PATHS.has(pathname) || !origin || !ALLOWED_ORIGINS.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
}

function withHeaders(response, headers) {
  for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
  return response;
}

/** Read a request body as text with a hard size cap. */
async function readBody(request, limit = MAX_BODY_BYTES) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > limit) throw new HttpError(413, 'payload too large');
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, 'payload too large');
  return text;
}

// ---------------------------------------------------------------------------
// Keys (cached per isolate; inputs are immutable for the isolate's lifetime)
// ---------------------------------------------------------------------------

let privateKeyCache = { pem: null, key: null };
let publicKeyCache = { spec: null, keys: null };

function signingKid(env) {
  return env.SIGNING_KID || 'k1';
}

async function getSigningKey(env) {
  const kid = signingKid(env);
  const pem = env[`ED25519_PRIVATE_KEY_${kid.toUpperCase()}`];
  if (!pem) throw new HttpError(500, 'license signing is not configured');
  if (privateKeyCache.pem !== pem) {
    privateKeyCache = { pem, key: await importPrivateKeyPem(pem) };
  }
  return { kid, key: privateKeyCache.key };
}

async function getPublicKeys(env) {
  const spec = env.PUBLIC_KEYS || null;
  if (publicKeyCache.spec !== spec || !publicKeyCache.keys) {
    let map = BUILTIN_PUBLIC_KEYS;
    if (spec) {
      try {
        map = JSON.parse(spec);
      } catch {
        throw new HttpError(500, 'license verification is not configured');
      }
    }
    publicKeyCache = { spec, keys: await importPublicKeys(map) };
  }
  return publicKeyCache.keys;
}

function revokedSet(env) {
  return new Set(
    String(env.REVOKED || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

// ---------------------------------------------------------------------------
// Stripe object helpers
// ---------------------------------------------------------------------------

function objectId(v) {
  return v && typeof v === 'object' ? v.id : v || null;
}

/** Raw plan tag: price.metadata.plan, falling back to product.metadata.plan ('' when untagged). */
function rawPlanTag(price) {
  if (!price || typeof price !== 'object') return '';
  const fromPrice = price.metadata && price.metadata.plan;
  const product = price.product && typeof price.product === 'object' ? price.product : null;
  const fromProduct = product && product.metadata && product.metadata.plan;
  return String(fromPrice || fromProduct || '').trim().toLowerCase();
}

/** Plan from price.metadata.plan, falling back to product.metadata.plan. */
function planFromPrice(price) {
  const plan = rawPlanTag(price);
  return PLANS.includes(plan) ? plan : null;
}

/**
 * A checkout for something that is not a Marmo license (the Stripe account
 * is shared with services sales). The webhook acknowledges these; /v1/claim
 * answers 404.
 */
class NotMarmoCheckout extends HttpError {
  constructor() {
    super(404, 'not a Marmo license checkout');
    this.notMarmo = true;
  }
}

/**
 * Find the `github_owner` custom field. Stripe custom field keys must be
 * alphanumeric in some flows, so the Dashboard may store "githubowner";
 * match ignoring case and non-alphanumerics.
 */
function githubOwnerFromCustomFields(session) {
  const fields = Array.isArray(session.custom_fields) ? session.custom_fields : [];
  const field = fields.find((f) => f && String(f.key).toLowerCase().replace(/[^a-z0-9]/g, '') === 'githubowner');
  if (!field) return null;
  return (field.text && field.text.value) || (field.dropdown && field.dropdown.value) || null;
}

function customerMetadataOwner(customer) {
  if (!customer || typeof customer !== 'object' || customer.deleted) return null;
  return (customer.metadata && customer.metadata.github_owner) || null;
}

/** Period end of the first subscription item (basil+: lives on the item). */
function itemPeriodEnd(subscription) {
  const item = subscription && subscription.items && subscription.items.data && subscription.items.data[0];
  const end = item && item.current_period_end;
  return Number.isSafeInteger(end) ? end : null;
}

// ---------------------------------------------------------------------------
// Key issuance from a Checkout Session (shared by /v1/claim and the webhook)
// ---------------------------------------------------------------------------

/**
 * Retrieve a session from Stripe and derive the license payload.
 *
 * Deterministic: the payload depends only on Stripe state (iat = session
 * creation time), and Ed25519 signatures are deterministic, so claiming the
 * same session twice returns the identical key.
 *
 * @returns {Promise<{session: any, payload: object, customerId: string|null, customField: string|null, customerOwner: string|null}>}
 */
async function payloadForSession(env, sessionId) {
  const session = await getCheckoutSession(env, sessionId);

  if (session.status !== 'complete') throw new HttpError(402, 'checkout is not complete');
  if (!['paid', 'no_payment_required'].includes(session.payment_status)) {
    throw new HttpError(402, 'payment is not complete');
  }

  // Only prices/products tagged with metadata.plan are Marmo licenses. An
  // untagged checkout is another product on the same Stripe account.
  const items = (session.line_items && Array.isArray(session.line_items.data) && session.line_items.data) || [];
  const lineItem = items.find((li) => li && rawPlanTag(li.price));
  if (!lineItem) throw new NotMarmoCheckout();
  const plan = planFromPrice(lineItem.price);
  if (!plan) throw new HttpError(500, 'product is misconfigured: metadata.plan is not a known plan');

  const customerId = objectId(session.customer);
  const customField = githubOwnerFromCustomFields(session);
  const customerOwner = customerMetadataOwner(session.customer);
  // Customer metadata wins: that is where the owner fixes a typo'd org.
  const org = normalizeGithubOwner(customerOwner || customField);
  if (!org) throw new HttpError(422, 'invalid github_owner: contact support to fix the GitHub owner');

  // Revoked customers never get a key, from the claim page or the webhook.
  const revoked = revokedSet(env);
  if ((customerId && revoked.has(customerId)) || revoked.has(session.id)) throw new HttpError(403, 'license revoked');

  let sub = null;
  let exp = null;
  if (session.mode === 'subscription') {
    if (plan === 'lifetime') throw new HttpError(500, 'product is misconfigured: lifetime plan on a subscription');
    const subscription = session.subscription;
    sub = objectId(subscription);
    const end = itemPeriodEnd(subscription);
    if (!sub || end === null) throw new HttpError(502, 'subscription details unavailable');
    // The session id stays in the buyer's history and email, so a claim can be
    // replayed long after checkout. exp follows the subscription's *current*
    // period, so require the same payable status /v1/refresh requires;
    // otherwise an unpaid or canceled subscription would renew forever.
    if (!PAYABLE_STATUSES.includes(subscription.status)) throw new HttpError(403, 'subscription inactive');
    exp = end + GRACE_SECONDS;
  } else if (session.mode === 'payment') {
    if (plan !== 'lifetime') throw new HttpError(500, 'product is misconfigured: one-time price must be lifetime');
  } else {
    throw new HttpError(400, 'unsupported checkout mode');
  }

  const { kid } = await getSigningKey(env);
  const payload = buildPayload({
    kid,
    plan,
    // Payment Links in payment mode only create a customer when configured to
    // ("Create customers: always", see README). Fall back to the session id so
    // the key can still be revoked via REVOKED if ever needed.
    cus: customerId || session.id,
    sub,
    org,
    iat: session.created,
    exp,
  });
  return { session, payload, customerId, customField, customerOwner };
}

async function signPayload(env, payload) {
  const { key } = await getSigningKey(env);
  return signLicense(payload, key);
}

function licenseResponse(key, payload) {
  return { key, plan: payload.plan, org: payload.org, exp: payload.exp };
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

async function handleClaim(request, env) {
  const sessionId = new URL(request.url).searchParams.get('session_id');
  if (!sessionId || !SESSION_ID_RE.test(sessionId)) throw new HttpError(400, 'missing or invalid session_id');
  const { payload } = await payloadForSession(env, sessionId);
  const key = await signPayload(env, payload);
  return json(200, licenseResponse(key, payload));
}

async function handleRefresh(request, env) {
  let body;
  try {
    body = JSON.parse(await readBody(request, 16 * 1024));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'body must be JSON {"key": "..."}');
  }
  const presented = body && typeof body.key === 'string' ? body.key.trim() : '';
  if (!presented) throw new HttpError(400, 'body must be JSON {"key": "..."}');

  // Any correctly signed key of any age is accepted; Stripe status decides.
  const payload = await verifyLicense(presented, await getPublicKeys(env));

  if (revokedSet(env).has(payload.cus)) throw new HttpError(403, 'license revoked');

  // Lifetime / non-subscription keys never change: hand back the same key.
  if (payload.sub === null) {
    if (payload.exp === null) return json(200, licenseResponse(presented, payload));
    throw new HttpError(403, 'this key has no subscription to refresh');
  }

  const subscription = await getSubscription(env, payload.sub);
  if (objectId(subscription.customer) !== payload.cus) throw new HttpError(403, 'subscription does not match key');
  if (!PAYABLE_STATUSES.includes(subscription.status)) throw new HttpError(403, 'subscription inactive');

  const end = itemPeriodEnd(subscription);
  if (end === null) throw new HttpError(502, 'subscription details unavailable');

  // Plan may have changed in the portal (e.g. Pro -> Team); keep the old one
  // if the new price is not tagged.
  const pricePlan = planFromPrice(subscription.items.data[0].price);
  const plan = pricePlan && pricePlan !== 'lifetime' ? pricePlan : payload.plan;

  // Org: customer metadata first (owner-editable), then the key's own org.
  const org = normalizeGithubOwner(customerMetadataOwner(subscription.customer)) || payload.org;

  const { kid } = await getSigningKey(env);
  const fresh = buildPayload({
    kid,
    plan,
    cus: payload.cus,
    sub: payload.sub,
    org,
    iat: Math.floor(Date.now() / 1000),
    exp: end + GRACE_SECONDS,
  });
  return json(200, licenseResponse(await signPayload(env, fresh), fresh));
}

async function handleWebhook(request, env) {
  const rawBody = await readBody(request);
  const verdict = await verifyStripeSignature(rawBody, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!verdict.ok) {
    if (verdict.reason === 'not_configured') throw new HttpError(500, 'webhook is not configured');
    throw new HttpError(400, 'invalid signature');
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
  const object = event && event.data && event.data.object;
  if (!object || typeof event.type !== 'string') throw new HttpError(400, 'invalid event');

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return onCheckoutCompleted(env, object);
    case 'charge.dispute.created':
      return onDisputeCreated(env, object);
    default:
      // customer.subscription.updated / .deleted etc: nothing to store.
      return json(200, { received: true, handled: false });
  }
}

async function onCheckoutCompleted(env, eventSession) {
  // Delayed payment methods fire `completed` while still unpaid; the key is
  // then issued on `checkout.session.async_payment_succeeded`.
  if (eventSession.payment_status === 'unpaid') {
    return json(200, { received: true, handled: false, reason: 'awaiting payment' });
  }

  let result;
  try {
    // Re-fetch with expansions: webhook objects are never expanded.
    result = await payloadForSession(env, eventSession.id);
  } catch (err) {
    if (err instanceof HttpError && err.notMarmo) {
      // Another product on this Stripe account (e.g. a services invoice): not ours, ack it.
      return json(200, { received: true, handled: false, reason: 'not a Marmo checkout' });
    }
    if (err instanceof HttpError && err.status === 403) {
      // Revoked customer or inactive subscription: retrying cannot change the answer.
      return json(200, { received: true, handled: false, reason: err.message });
    }
    if (err instanceof HttpError && err.status === 422) {
      // Bad github_owner: retrying will not help. Tell the owner, ack Stripe.
      await notifyOwner(env, {
        subject: `[Marmo] Key not issued for ${eventSession.id}`,
        text:
          `Checkout ${eventSession.id} completed but the github_owner value is not a valid GitHub login.\n` +
          'Set metadata.github_owner on the customer in the Stripe Dashboard, then ask the buyer to reload the claim page.',
      });
      return json(200, { received: true, handled: false, reason: 'invalid github_owner' });
    }
    throw err;
  }
  const { session, payload, customerId, customField, customerOwner } = result;

  // Copy the checkout field to customer metadata once. Never overwrite an
  // existing value: the owner may have corrected it by hand.
  const fieldOwner = normalizeGithubOwner(customField);
  if (customerId && !customerOwner && fieldOwner) {
    await setCustomerGithubOwner(env, customerId, fieldOwner);
  }

  const key = await signPayload(env, payload);
  const to =
    (session.customer_details && session.customer_details.email) ||
    (session.customer && typeof session.customer === 'object' && session.customer.email) ||
    session.customer_email;
  // Without a mail provider the buyer still gets the key on /claim, so ack
  // Stripe instead of failing (a 5xx makes Stripe retry for days).
  if (!env.RESEND_API_KEY) {
    console.warn('license email skipped: RESEND_API_KEY is not set');
    return json(200, { received: true, handled: true, emailed: false, reason: 'email not configured' });
  }
  if (to) {
    const msg = buildLicenseEmail(licenseResponse(key, payload), { actionRef: env.ACTION_REF || undefined });
    await sendEmail(env, { to, ...msg, idempotencyKey: `marmo-license/${session.id}` });
  }
  return json(200, { received: true, handled: true, emailed: Boolean(to) });
}

async function onDisputeCreated(env, dispute) {
  if (!env.OWNER_EMAIL) return json(200, { received: true, handled: false, reason: 'no owner email' });

  const chargeId = objectId(dispute.charge);
  let customerId = null;
  if (chargeId) {
    try {
      customerId = objectId((await getCharge(env, chargeId)).customer);
    } catch (err) {
      // Best effort: the notice is still useful without the customer id.
      console.error('dispute: charge lookup failed', err && err.message);
    }
  }
  const msg = buildDisputeEmail({
    disputeId: String(dispute.id),
    chargeId,
    customerId,
    amount: Number.isFinite(dispute.amount) ? dispute.amount : null,
    currency: dispute.currency || null,
    reason: dispute.reason || null,
  });
  await sendEmail(env, { to: env.OWNER_EMAIL, ...msg, idempotencyKey: `marmo-dispute/${dispute.id}` });
  return json(200, { received: true, handled: true });
}

/** Best-effort owner email; never throws. */
async function notifyOwner(env, { subject, text }) {
  if (!env.OWNER_EMAIL) return;
  try {
    await sendEmail(env, { to: env.OWNER_EMAIL, subject, text, html: `<pre>${escapeHtml(text)}</pre>` });
  } catch (err) {
    console.error('owner notice failed', err && err.message);
  }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

/** Map any thrown error to a safe JSON response (no stack traces, no secrets). */
function errorResponse(err) {
  if (err instanceof HttpError) return json(err.status, { error: err.message });
  if (err instanceof LicenseError) return json(401, { error: 'invalid license key' });
  if (err instanceof StripeError) {
    if (err.status === 404 || err.code === 'resource_missing') return json(404, { error: 'not found' });
    if (err.code === 'invalid_id') return json(400, { error: 'invalid id' });
    console.error('stripe error', err.status, err.code);
    return json(502, { error: 'upstream error' });
  }
  if (err instanceof EmailError) {
    console.error('email error', err.message);
    return json(502, { error: 'email delivery failed' });
  }
  console.error('unhandled error', err && err.name, err && err.message);
  return json(500, { error: 'internal error' });
}

async function route(request, env) {
  const { pathname } = new URL(request.url);
  const method = request.method;

  if (method === 'OPTIONS') {
    const cors = corsHeaders(request, pathname);
    if (!cors['Access-Control-Allow-Origin']) return new Response(null, { status: 204 });
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const routes = {
    '/v1/health': { GET: async () => json(200, { ok: true, service: SERVICE }) },
    '/v1/claim': { GET: handleClaim },
    '/v1/refresh': { POST: handleRefresh },
    '/v1/webhook': { POST: handleWebhook },
  };
  const handlers = routes[pathname];
  if (!handlers) return json(404, { error: 'not found' });
  const handler = handlers[method];
  if (!handler) return json(405, { error: 'method not allowed' }, { Allow: Object.keys(handlers).join(', ') });
  return handler(request, env);
}

export default {
  /**
   * @param {Request} request
   * @param {Record<string, string>} env
   */
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    let response;
    try {
      response = await route(request, env || {});
    } catch (err) {
      response = errorResponse(err);
    }
    return withHeaders(response, corsHeaders(request, pathname));
  },
};
