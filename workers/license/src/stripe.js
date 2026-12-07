/**
 * Minimal Stripe REST client and webhook signature verification.
 *
 * No SDK: the Worker needs four endpoints, and plain `fetch` with
 * form-encoded bodies keeps the bundle dependency-free. The API version is
 * pinned so response shapes cannot change under us. From `2025-03-31.basil`
 * onwards `current_period_end` lives on subscription items
 * (`subscription.items.data[]`), not on the Subscription object.
 */

export const STRIPE_API_BASE = 'https://api.stripe.com';
export const STRIPE_API_VERSION = '2025-03-31.basil';

/** Max age (and future skew) allowed for a webhook signature timestamp. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/** Upstream failure. `status` is Stripe's HTTP status; `code` its error code. */
export class StripeError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'StripeError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Encode nested params the way Stripe expects:
 *   {expand: ['a', 'b'], metadata: {k: 'v'}} -> expand[]=a&expand[]=b&metadata[k]=v
 * @param {Record<string, unknown>} params
 * @returns {URLSearchParams}
 */
export function encodeForm(params) {
  const out = new URLSearchParams();
  const add = (prefix, value) => {
    if (value === undefined) return;
    if (value === null) {
      out.append(prefix, '');
    } else if (Array.isArray(value)) {
      for (const v of value) add(`${prefix}[]`, v);
    } else if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) add(`${prefix}[${k}]`, v);
    } else {
      out.append(prefix, String(value));
    }
  };
  for (const [k, v] of Object.entries(params || {})) add(k, v);
  return out;
}

/**
 * Call the Stripe API.
 * @param {{STRIPE_SECRET_KEY?: string}} env
 * @param {'GET'|'POST'} method
 * @param {string} path e.g. "/v1/checkout/sessions/cs_123"
 * @param {Record<string, unknown>} [params] query (GET) or form body (POST)
 * @returns {Promise<any>} parsed JSON
 */
export async function stripeRequest(env, method, path, params) {
  if (!env.STRIPE_SECRET_KEY) throw new StripeError('Stripe is not configured', 500, 'not_configured');
  const form = encodeForm(params);
  let url = STRIPE_API_BASE + path;
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Stripe-Version': STRIPE_API_VERSION,
    },
  };
  if (method === 'GET') {
    const qs = form.toString();
    if (qs) url += `?${qs}`;
  } else {
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = form.toString();
  }

  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new StripeError('Stripe request failed', 502, 'network');
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    // fall through; handled below
  }
  if (!res.ok) {
    // Never forward Stripe's message verbatim to clients: it can name ids or
    // config details. Keep only status + code for the caller to map.
    const code = body && body.error && body.error.code ? body.error.code : 'stripe_error';
    throw new StripeError(`Stripe ${method} ${path.split('?')[0]} failed`, res.status, code);
  }
  if (!body || typeof body !== 'object') throw new StripeError('Stripe returned no JSON', 502, 'bad_json');
  return body;
}

/** Path-segment guard: Stripe ids are [A-Za-z0-9_]. */
function id(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_]{3,255}$/.test(value)) {
    throw new StripeError('invalid id', 400, 'invalid_id');
  }
  return value;
}

/**
 * Retrieve a Checkout Session with everything needed to issue a key: the
 * subscription (for the item period end), line items with price and product
 * (for `metadata.plan`) and the customer (for `metadata.github_owner`).
 */
export function getCheckoutSession(env, sessionId) {
  return stripeRequest(env, 'GET', `/v1/checkout/sessions/${id(sessionId)}`, {
    expand: ['subscription', 'line_items.data.price.product', 'customer'],
  });
}

/** Retrieve a subscription with the customer and item price/product expanded. */
export function getSubscription(env, subscriptionId) {
  return stripeRequest(env, 'GET', `/v1/subscriptions/${id(subscriptionId)}`, {
    expand: ['customer', 'items.data.price.product'],
  });
}

/** Set `metadata[github_owner]` on a customer. */
export function setCustomerGithubOwner(env, customerId, owner) {
  return stripeRequest(env, 'POST', `/v1/customers/${id(customerId)}`, {
    metadata: { github_owner: owner },
  });
}

/** Retrieve a charge (used for dispute notices). */
export function getCharge(env, chargeId) {
  return stripeRequest(env, 'GET', `/v1/charges/${id(chargeId)}`);
}

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Constant-time byte comparison. Length is not secret (always 32 for
 * HMAC-SHA256), so an early length check leaks nothing useful.
 */
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Verify a `Stripe-Signature` header against the raw request body.
 *
 * Header format: `t=<unix>,v1=<hex>[,v1=<hex>...][,v0=...]`. The signed
 * string is `${t}.${rawBody}`, HMAC-SHA256 keyed with the endpoint secret.
 * Any matching `v1` entry passes (Stripe sends several during secret roll).
 *
 * @param {string} rawBody exact bytes received, as text
 * @param {string|null} header Stripe-Signature header
 * @param {string} secret endpoint signing secret (whsec_...)
 * @param {number} [nowSeconds]
 * @returns {Promise<{ok: true} | {ok: false, reason: string}>}
 */
export async function verifyStripeSignature(rawBody, header, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret) return { ok: false, reason: 'not_configured' };
  if (typeof header !== 'string' || header.length > 4096) return { ok: false, reason: 'missing_header' };

  let timestamp = null;
  const signatures = [];
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 't' && /^\d{1,12}$/.test(v)) timestamp = Number(v);
    else if (k === 'v1') signatures.push(v);
  }
  if (timestamp === null || signatures.length === 0) return { ok: false, reason: 'malformed_header' };
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, reason: 'timestamp_out_of_tolerance' };
  }

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${rawBody}`)),
  );

  let match = false;
  for (const sig of signatures) {
    const bytes = hexToBytes(sig);
    // Do not short-circuit: compare every candidate.
    if (bytes && timingSafeEqual(bytes, expected)) match = true;
  }
  return match ? { ok: true } : { ok: false, reason: 'signature_mismatch' };
}
