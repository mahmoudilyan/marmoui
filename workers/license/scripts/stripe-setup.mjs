#!/usr/bin/env node
/**
 * Owner tool: create or update every Stripe object Marmo Drift Gate needs, in
 * one idempotent run. Safe to re-run: objects are found by lookup_key,
 * metadata or fixed ids and updated in place; nothing is duplicated.
 *
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs \
 *     --secret-out ~/.marmoui-secrets/stripe-webhook-secret
 *
 * Creates / updates:
 *   - products  Marmo Pro, Marmo Pro Annual, Marmo Team, Marmo Team Annual,
 *               Marmo Founding Lifetime (found by metadata.marmo_key)
 *   - prices    $19/mo, $190/yr, $49/mo, $490/yr, $249 one-time, each with
 *               metadata.plan and a lookup_key (marmo_pro_monthly, ...)
 *   - coupon    FOUNDER40 (40% off, duration once, applies_to the 2 annual products)
 *   - promotion code FOUNDER40
 *   - 5 Payment Links (found by metadata.marmo_link)
 *   - webhook endpoint https://api.marmoui.com/v1/webhook (API version pinned)
 *   - customer portal configuration with a login page (found by metadata.marmo_key)
 *
 * stdout: one JSON document {mode, links, portalLoginUrl, env}. `env` holds the
 * NEXT_PUBLIC_* lines for the site. Progress goes to stderr.
 *
 * Safety:
 *   - The API key is read from STRIPE_SECRET_KEY and never printed.
 *   - A live key (sk_live_ / rk_live_) is refused unless --live is passed.
 *   - The webhook signing secret is only written to the --secret-out file
 *     (mode 600), never to stdout or stderr. Stripe returns it only when the
 *     endpoint is created, so an existing endpoint keeps its secret unless
 *     --recreate-webhook is passed.
 *
 * Options:
 *   --live               allow a live-mode key
 *   --secret-out <file>  where to write the webhook signing secret (mode 600)
 *   --recreate-webhook   delete and recreate the endpoint to get a new secret
 *   --env-out <file>     also write the NEXT_PUBLIC_* lines to this file
 *   --dry-run            read only: print what would change, send no writes
 *
 * Zero dependencies (Node >= 20, global fetch).
 */

import { chmodSync, closeSync, openSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const STRIPE_API_BASE = 'https://api.stripe.com';
/** Same version the Worker pins (src/stripe.js); webhook events use it too. */
export const STRIPE_API_VERSION = '2025-03-31.basil';

export const SITE = 'https://www.marmoui.com';
export const CLAIM_URL = `${SITE}/claim#session_id={CHECKOUT_SESSION_ID}`;
export const WEBHOOK_URL = 'https://api.marmoui.com/v1/webhook';
/**
 * Events the Worker reads (src/index.js handleWebhook). The two subscription
 * events are acknowledged without action; they are subscribed so delivery
 * failures show up in the Dashboard if the Worker is down.
 */
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'charge.dispute.created',
];

/** Stripe custom field keys must be alphanumeric; the Worker matches "githubowner". */
export const GITHUB_OWNER_FIELD = {
  key: 'githubowner',
  label: { type: 'custom', custom: 'GitHub user or org that will run Marmo' },
  type: 'text',
  optional: false,
  text: { minimum_length: 1, maximum_length: 39 },
};

export const COUPON_ID = 'FOUNDER40';
export const PROMO_CODE = 'FOUNDER40';
export const LIFETIME_LIMIT = 30;
export const PORTAL_KEY = 'marmo_portal';

/** Products. `key` is stored in metadata.marmo_key and is how re-runs find them. */
export const PRODUCTS = [
  { key: 'marmo_pro', name: 'Marmo Pro', plan: 'pro' },
  { key: 'marmo_pro_annual', name: 'Marmo Pro Annual', plan: 'pro' },
  { key: 'marmo_team', name: 'Marmo Team', plan: 'team' },
  { key: 'marmo_team_annual', name: 'Marmo Team Annual', plan: 'team' },
  { key: 'marmo_lifetime', name: 'Marmo Founding Lifetime', plan: 'lifetime' },
];

/**
 * Prices, one per Payment Link. `id` is the site's CheckoutPlan name
 * (apps/design-system-docs/.../pricing/checkout-links.ts).
 */
export const PRICES = [
  { id: 'proMonthly', lookupKey: 'marmo_pro_monthly', product: 'marmo_pro', plan: 'pro', amount: 1900, interval: 'month', env: 'NEXT_PUBLIC_CHECKOUT_PRO_MONTHLY' },
  { id: 'proAnnual', lookupKey: 'marmo_pro_annual', product: 'marmo_pro_annual', plan: 'pro', amount: 19000, interval: 'year', env: 'NEXT_PUBLIC_CHECKOUT_PRO_ANNUAL' },
  { id: 'teamMonthly', lookupKey: 'marmo_team_monthly', product: 'marmo_team', plan: 'team', amount: 4900, interval: 'month', env: 'NEXT_PUBLIC_CHECKOUT_TEAM_MONTHLY' },
  { id: 'teamAnnual', lookupKey: 'marmo_team_annual', product: 'marmo_team_annual', plan: 'team', amount: 49000, interval: 'year', env: 'NEXT_PUBLIC_CHECKOUT_TEAM_ANNUAL' },
  { id: 'lifetime', lookupKey: 'marmo_lifetime', product: 'marmo_lifetime', plan: 'lifetime', amount: 24900, interval: null, env: 'NEXT_PUBLIC_CHECKOUT_LIFETIME' },
];

export const PORTAL_ENV = 'NEXT_PUBLIC_STRIPE_PORTAL_URL';

// ---------------------------------------------------------------------------
// Stripe client
// ---------------------------------------------------------------------------

/**
 * Form-encode params the way Stripe expects. Arrays are indexed
 * (`custom_fields[0][key]=...`), which Stripe accepts for every array param,
 * including arrays of objects.
 */
export function encodeForm(params) {
  const out = new URLSearchParams();
  const add = (prefix, value) => {
    if (value === undefined) return;
    if (value === null) out.append(prefix, '');
    else if (Array.isArray(value)) value.forEach((v, i) => add(`${prefix}[${i}]`, v));
    else if (typeof value === 'object') for (const [k, v] of Object.entries(value)) add(`${prefix}[${k}]`, v);
    else out.append(prefix, String(value));
  };
  for (const [k, v] of Object.entries(params || {})) add(k, v);
  return out;
}

export class StripeSetupError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'StripeSetupError';
    this.status = status;
    this.code = code;
  }
}

/** Build a tiny Stripe client. The key only ever goes into the Authorization header. */
export function makeClient({ apiKey, fetchImpl = globalThis.fetch, dryRun = false, log = () => {} }) {
  let fakeSeq = 0;
  async function request(method, path, params) {
    if (dryRun && method !== 'GET') {
      log(`  [dry-run] ${method} ${path}`);
      fakeSeq += 1;
      return { id: `dryrun_${fakeSeq}`, url: `https://dry-run.invalid/${fakeSeq}`, dry_run: true, ...(params || {}) };
    }
    const form = encodeForm(params);
    let url = STRIPE_API_BASE + path;
    const init = {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, 'Stripe-Version': STRIPE_API_VERSION },
    };
    if (method === 'GET' || method === 'DELETE') {
      const qs = form.toString();
      if (qs) url += `?${qs}`;
    } else {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      init.body = form.toString();
    }
    let res;
    try {
      res = await fetchImpl(url, init);
    } catch (err) {
      throw new StripeSetupError(`network error on ${method} ${path}: ${err && err.code ? err.code : 'fetch failed'}`, 0, 'network');
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      // handled below
    }
    if (!res.ok) {
      const e = (body && body.error) || {};
      // Stripe error messages name params, never the key. Keep them: the owner needs them.
      throw new StripeSetupError(`${method} ${path} -> ${res.status} ${e.code || ''} ${e.message || ''}`.trim(), res.status, e.code || 'stripe_error');
    }
    return body;
  }

  async function listAll(path, params = {}) {
    const items = [];
    let startingAfter;
    for (let page = 0; page < 50; page++) {
      const body = await request('GET', path, { limit: 100, ...params, starting_after: startingAfter });
      const data = (body && body.data) || [];
      items.push(...data);
      if (!body || !body.has_more || data.length === 0) break;
      startingAfter = data[data.length - 1].id;
    }
    return items;
  }

  async function getOrNull(path, params) {
    try {
      return await request('GET', path, params);
    } catch (err) {
      if (err instanceof StripeSetupError && err.status === 404) return null;
      throw err;
    }
  }

  return { request, listAll, getOrNull };
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

const sameMeta = (current, wanted) => Object.entries(wanted).every(([k, v]) => (current || {})[k] === v);

async function ensureProducts(stripe, log) {
  const existing = await stripe.listAll('/v1/products', { active: true });
  const byKey = {};
  for (const spec of PRODUCTS) {
    const meta = { marmo_key: spec.key, plan: spec.plan };
    let product = existing.find((p) => p.metadata && p.metadata.marmo_key === spec.key);
    if (!product) {
      product = await stripe.request('POST', '/v1/products', { name: spec.name, metadata: meta });
      log(`product ${spec.name}: created ${product.id}`);
    } else if (product.name !== spec.name || !sameMeta(product.metadata, meta)) {
      product = await stripe.request('POST', `/v1/products/${product.id}`, { name: spec.name, metadata: meta });
      log(`product ${spec.name}: updated ${product.id}`);
    } else {
      log(`product ${spec.name}: ok ${product.id}`);
    }
    byKey[spec.key] = product;
  }
  return byKey;
}

function priceMatches(price, spec, productId) {
  const recurring = price.recurring || null;
  return (
    price.active !== false &&
    price.currency === 'usd' &&
    price.unit_amount === spec.amount &&
    (typeof price.product === 'string' ? price.product : price.product && price.product.id) === productId &&
    (spec.interval ? recurring && recurring.interval === spec.interval && (recurring.interval_count || 1) === 1 : !recurring)
  );
}

async function ensurePrices(stripe, products, log) {
  const found = await stripe.listAll('/v1/prices', { lookup_keys: PRICES.map((p) => p.lookupKey), active: true });
  const byId = {};
  for (const spec of PRICES) {
    const productId = products[spec.product].id;
    const meta = { plan: spec.plan, marmo_key: spec.lookupKey };
    let price = found.find((p) => p.lookup_key === spec.lookupKey);
    if (price && priceMatches(price, spec, productId)) {
      if (!sameMeta(price.metadata, meta)) {
        price = await stripe.request('POST', `/v1/prices/${price.id}`, { metadata: meta });
        log(`price ${spec.lookupKey}: metadata updated ${price.id}`);
      } else {
        log(`price ${spec.lookupKey}: ok ${price.id}`);
      }
    } else {
      // Amounts are immutable: create a new price and move the lookup_key to it.
      const params = {
        product: productId,
        currency: 'usd',
        unit_amount: spec.amount,
        lookup_key: spec.lookupKey,
        transfer_lookup_key: price ? true : undefined,
        nickname: PRODUCTS.find((p) => p.key === spec.product).name,
        metadata: meta,
      };
      if (spec.interval) params.recurring = { interval: spec.interval };
      const old = price;
      price = await stripe.request('POST', '/v1/prices', params);
      log(`price ${spec.lookupKey}: created ${price.id}${old ? ` (replaces ${old.id}; old price archived)` : ''}`);
      if (old) await stripe.request('POST', `/v1/prices/${old.id}`, { active: false });
    }
    byId[spec.id] = price;
  }
  return byId;
}

async function ensureCoupon(stripe, products, log) {
  const wantedProducts = [products.marmo_pro_annual.id, products.marmo_team_annual.id].sort();
  const coupon = await stripe.getOrNull(`/v1/coupons/${COUPON_ID}`, { expand: ['applies_to'] });
  if (!coupon) {
    const created = await stripe.request('POST', '/v1/coupons', {
      id: COUPON_ID,
      name: 'Founder 40% off first year',
      percent_off: 40,
      duration: 'once',
      applies_to: { products: wantedProducts },
      metadata: { marmo_key: 'founder40' },
    });
    log(`coupon ${COUPON_ID}: created`);
    return created;
  }
  const current = ((coupon.applies_to && coupon.applies_to.products) || []).slice().sort();
  const ok =
    coupon.percent_off === 40 &&
    coupon.duration === 'once' &&
    current.length === wantedProducts.length &&
    current.every((p, i) => p === wantedProducts[i]);
  if (!ok) {
    // Coupons cannot change their discount or applies_to after creation.
    throw new StripeSetupError(
      `coupon ${COUPON_ID} exists but is not 40% / once / limited to the two annual products. ` +
        'Coupons cannot be edited: delete it in the Dashboard (Product catalog > Coupons) and re-run.',
      409,
      'coupon_mismatch',
    );
  }
  log(`coupon ${COUPON_ID}: ok`);
  return coupon;
}

function promoCouponId(promo) {
  // basil: promo.coupon is an object; clover+: promo.promotion.coupon is an id.
  if (promo.coupon) return typeof promo.coupon === 'string' ? promo.coupon : promo.coupon.id;
  if (promo.promotion && promo.promotion.coupon) {
    return typeof promo.promotion.coupon === 'string' ? promo.promotion.coupon : promo.promotion.coupon.id;
  }
  return null;
}

async function ensurePromotionCode(stripe, log) {
  const codes = await stripe.listAll('/v1/promotion_codes', { code: PROMO_CODE });
  const live = codes.find((p) => p.active && promoCouponId(p) === COUPON_ID);
  if (live) {
    log(`promotion code ${PROMO_CODE}: ok ${live.id}`);
    return live;
  }
  const retired = codes.find((p) => !p.active && promoCouponId(p) === COUPON_ID);
  if (retired) {
    // The owner closes the launch window by deactivating the code: never revive it.
    log(`promotion code ${PROMO_CODE}: ${retired.id} is inactive; left as is`);
    return retired;
  }
  if (codes.some((p) => p.active)) {
    throw new StripeSetupError(
      `an active promotion code ${PROMO_CODE} points at another coupon; deactivate it in the Dashboard and re-run.`,
      409,
      'promo_mismatch',
    );
  }
  // API version 2025-03-31.basil takes the coupon id at the top level
  // (2025-09-30.clover moved it to promotion[coupon]; the version is pinned).
  const promo = await stripe.request('POST', '/v1/promotion_codes', {
    coupon: COUPON_ID,
    code: PROMO_CODE,
    metadata: { marmo_key: 'founder40' },
  });
  log(`promotion code ${PROMO_CODE}: created ${promo.id}`);
  return promo;
}

/** Payment Link settings shared by create and update (no line_items). */
export function linkSettings(spec) {
  const params = {
    allow_promotion_codes: true,
    custom_fields: [GITHUB_OWNER_FIELD],
    after_completion: { type: 'redirect', redirect: { url: CLAIM_URL } },
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    metadata: { marmo_link: spec.lookupKey, plan: spec.plan },
  };
  if (!spec.interval) {
    // One-time payment: without this, a lifetime purchase has no Customer.
    params.customer_creation = 'always';
    params.restrictions = { completed_sessions: { limit: LIFETIME_LIMIT } };
  }
  return params;
}

async function linkPriceId(stripe, link) {
  if (link.line_items && Array.isArray(link.line_items.data) && link.line_items.data[0]) {
    return link.line_items.data[0].price && link.line_items.data[0].price.id;
  }
  const items = await stripe.request('GET', `/v1/payment_links/${link.id}/line_items`, { limit: 1 });
  const first = items && items.data && items.data[0];
  return first && first.price ? first.price.id : null;
}

async function ensurePaymentLinks(stripe, prices, log) {
  // Active and inactive: a link the owner switched off (e.g. closing the
  // founding window, or the lifetime cap of 30 being reached) must stay off.
  const existing = await stripe.listAll('/v1/payment_links');
  const links = {};
  for (const spec of PRICES) {
    const price = prices[spec.id];
    const settings = linkSettings(spec);
    const mine = existing.filter((l) => l.metadata && l.metadata.marmo_link === spec.lookupKey);
    let link = mine.find((l) => l.active) || null;
    if (!link && mine.length > 0) {
      links[spec.id] = mine[0];
      log(`payment link ${spec.id}: ${mine[0].id} is deactivated; left as is (reactivate it in the Dashboard if intended)`);
      continue;
    }
    if (link && (await linkPriceId(stripe, link)) !== price.id) {
      // A link's price cannot be swapped: retire it (and release its
      // marmo_link tag so re-runs ignore it) and make a new one.
      await stripe.request('POST', `/v1/payment_links/${link.id}`, {
        active: false,
        metadata: { marmo_link: `retired_${spec.lookupKey}` },
      });
      log(`payment link ${spec.id}: deactivated ${link.id} (price changed)`);
      link = null;
    }
    if (link) {
      link = await stripe.request('POST', `/v1/payment_links/${link.id}`, settings);
      log(`payment link ${spec.id}: updated ${link.id}`);
    } else {
      link = await stripe.request('POST', '/v1/payment_links', {
        line_items: [{ price: price.id, quantity: 1 }],
        ...settings,
      });
      log(`payment link ${spec.id}: created ${link.id}`);
    }
    links[spec.id] = link;
  }
  return links;
}

function writeSecretFile(path, secret) {
  const fd = openSync(path, 'w', 0o600);
  try {
    writeSync(fd, `${secret}\n`);
  } finally {
    closeSync(fd);
  }
  chmodSync(path, 0o600); // openSync's mode only applies to new files
}

async function ensureWebhook(stripe, { secretOut, recreate, dryRun }, log) {
  const all = await stripe.listAll('/v1/webhook_endpoints');
  let endpoint = all.find((e) => e.url === WEBHOOK_URL);
  if (endpoint && recreate) {
    if (!secretOut) throw new StripeSetupError('--recreate-webhook needs --secret-out', 400, 'usage');
    await stripe.request('DELETE', `/v1/webhook_endpoints/${endpoint.id}`);
    log(`webhook: deleted ${endpoint.id} (recreating for a new secret)`);
    endpoint = null;
  }
  if (endpoint) {
    const sameEvents =
      endpoint.enabled_events.length === WEBHOOK_EVENTS.length && WEBHOOK_EVENTS.every((e) => endpoint.enabled_events.includes(e));
    if (endpoint.api_version && endpoint.api_version !== STRIPE_API_VERSION) {
      log(
        `webhook: WARNING endpoint ${endpoint.id} uses API version ${endpoint.api_version}, the Worker expects ${STRIPE_API_VERSION}. ` +
          'The version cannot be changed in place: re-run with --recreate-webhook --secret-out <file>.',
      );
    }
    if (!sameEvents || endpoint.status !== 'enabled') {
      endpoint = await stripe.request('POST', `/v1/webhook_endpoints/${endpoint.id}`, {
        enabled_events: WEBHOOK_EVENTS,
        disabled: false,
      });
      log(`webhook: updated events on ${endpoint.id}`);
    } else {
      log(`webhook: ok ${endpoint.id}`);
    }
    if (secretOut) log('webhook: secret unchanged (Stripe only returns it at creation); --secret-out not written');
    return { endpoint, secretWritten: false };
  }
  if (!secretOut) {
    log('webhook: NOT created. Its signing secret is shown only once, so pass --secret-out <file> and re-run.');
    return { endpoint: null, secretWritten: false };
  }
  endpoint = await stripe.request('POST', '/v1/webhook_endpoints', {
    url: WEBHOOK_URL,
    enabled_events: WEBHOOK_EVENTS,
    api_version: STRIPE_API_VERSION,
    description: 'Marmo license Worker',
    metadata: { marmo_key: 'license_webhook' },
  });
  log(`webhook: created ${endpoint.id}`);
  if (dryRun) return { endpoint, secretWritten: false };
  if (typeof endpoint.secret !== 'string' || !endpoint.secret) {
    throw new StripeSetupError('Stripe did not return a webhook secret', 502, 'no_secret');
  }
  writeSecretFile(secretOut, endpoint.secret);
  log(`webhook: signing secret written to ${secretOut} (mode 600)`);
  return { endpoint, secretWritten: true };
}

export function portalParams(products, prices) {
  const sub = (productKey, priceId) => ({ product: products[productKey].id, prices: [prices[priceId].id] });
  return {
    business_profile: { headline: 'Marmo: manage your Drift Gate plan' },
    default_return_url: `${SITE}/manage`,
    login_page: { enabled: true },
    metadata: { marmo_key: PORTAL_KEY },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id', 'name'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'],
        proration_behavior: 'create_prorations',
        products: [
          sub('marmo_pro', 'proMonthly'),
          sub('marmo_pro_annual', 'proAnnual'),
          sub('marmo_team', 'teamMonthly'),
          sub('marmo_team_annual', 'teamAnnual'),
        ],
      },
    },
  };
}

async function ensurePortal(stripe, products, prices, log) {
  const configs = await stripe.listAll('/v1/billing_portal/configurations', { active: true });
  const existing = configs.find((c) => c.metadata && c.metadata.marmo_key === PORTAL_KEY);
  const params = portalParams(products, prices);
  let config;
  if (existing) {
    config = await stripe.request('POST', `/v1/billing_portal/configurations/${existing.id}`, params);
    log(`portal: updated ${config.id}`);
  } else {
    config = await stripe.request('POST', '/v1/billing_portal/configurations', params);
    log(`portal: created ${config.id}`);
  }
  return config;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const USAGE =
  'usage: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs ' +
  '[--secret-out <file>] [--recreate-webhook] [--env-out <file>] [--live] [--dry-run]';

export function keyMode(key) {
  if (/^(sk|rk)_live_/.test(key)) return 'live';
  if (/^(sk|rk)_test_/.test(key)) return 'test';
  return null;
}

const expandHome = (p) => (p ? resolve(p.replace(/^~(?=\/|$)/, homedir())) : p);

/**
 * Run the setup. Returns the result object (also what main prints).
 * @param {{argv?: string[], env?: Record<string,string|undefined>, fetchImpl?: typeof fetch, log?: (s: string) => void}} [opts]
 */
export async function run({ argv = [], env = process.env, fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const { values: args } = parseArgs({
    args: argv,
    options: {
      live: { type: 'boolean', default: false },
      'secret-out': { type: 'string' },
      'recreate-webhook': { type: 'boolean', default: false },
      'env-out': { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  });
  if (args.help) return { help: USAGE };

  const apiKey = (env.STRIPE_SECRET_KEY || '').trim();
  if (!apiKey) throw new StripeSetupError('STRIPE_SECRET_KEY is not set', 400, 'usage');
  const mode = keyMode(apiKey);
  if (!mode) throw new StripeSetupError('STRIPE_SECRET_KEY must start with sk_test_/rk_test_ (or sk_live_/rk_live_ with --live)', 400, 'usage');
  if (mode === 'live' && !args.live) {
    throw new StripeSetupError('refusing to run with a live-mode key; pass --live once test mode works end to end', 400, 'live_refused');
  }

  const dryRun = args['dry-run'];
  const secretOut = expandHome(args['secret-out']);
  const stripe = makeClient({ apiKey, fetchImpl, dryRun, log });
  log(`stripe-setup: ${mode} mode${dryRun ? ' (dry run, no writes)' : ''}, API ${STRIPE_API_VERSION}`);

  const products = await ensureProducts(stripe, log);
  const prices = await ensurePrices(stripe, products, log);
  await ensureCoupon(stripe, products, log);
  await ensurePromotionCode(stripe, log);
  const links = await ensurePaymentLinks(stripe, prices, log);
  const webhook = await ensureWebhook(stripe, { secretOut, recreate: args['recreate-webhook'], dryRun }, log);
  const portal = await ensurePortal(stripe, products, prices, log);

  const linkUrls = Object.fromEntries(PRICES.map((p) => [p.id, links[p.id].url]));
  const portalLoginUrl = (portal.login_page && portal.login_page.url) || null;
  const envLines = PRICES.map((p) => `${p.env}=${linkUrls[p.id]}`);
  envLines.push(`${PORTAL_ENV}=${portalLoginUrl || ''}`);

  if (args['env-out'] && !dryRun) {
    const fd = openSync(expandHome(args['env-out']), 'w', 0o644);
    try {
      writeSync(fd, `${envLines.join('\n')}\n`);
    } finally {
      closeSync(fd);
    }
    log(`env lines written to ${args['env-out']}`);
  }

  return {
    mode,
    dryRun,
    apiVersion: STRIPE_API_VERSION,
    links: linkUrls,
    portalLoginUrl,
    webhook: webhook.endpoint
      ? { id: webhook.endpoint.id, url: WEBHOOK_URL, secretWritten: webhook.secretWritten }
      : { id: null, url: WEBHOOK_URL, secretWritten: false },
    env: envLines,
  };
}

async function main() {
  const log = (s) => process.stderr.write(`${s}\n`);
  let result;
  try {
    result = await run({ argv: process.argv.slice(2), log });
  } catch (err) {
    process.stderr.write(`stripe-setup: ${err && err.message ? err.message : err}\n`);
    if (err && err.code === 'usage') process.stderr.write(`${USAGE}\n`);
    process.exit(1);
  }
  if (result.help) {
    process.stdout.write(`${result.help}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  log('\nNext: set these as GitHub repository variables (Settings > Secrets and variables > Actions > Variables),');
  log('e.g. `gh variable set NAME --body "URL"`, then re-run the "Docs Site Deploy" workflow.');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await main();
}
