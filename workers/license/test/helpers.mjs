/**
 * Shared test fixtures: throwaway Ed25519 keypairs, a fetch mock, Stripe
 * object builders and webhook signing. Never uses the production key.
 */

import { createHmac } from 'node:crypto';

const toPem = (label, buf) => {
  const b64 = Buffer.from(buf).toString('base64').match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
};

/** Generate a throwaway Ed25519 keypair as PEM strings. */
export async function generateKeypair() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  return {
    privatePem: toPem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey)),
    publicPem: toPem('PUBLIC KEY', await crypto.subtle.exportKey('spki', pair.publicKey)),
  };
}

export const WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests';
export const NOW = Math.floor(Date.now() / 1000);
export const PERIOD_END = NOW + 30 * 86400;
export const GRACE = 14 * 86400;

/** Worker env for tests: throwaway k1 injected via PUBLIC_KEYS. */
export function makeEnv(keys, overrides = {}) {
  return {
    STRIPE_SECRET_KEY: 'sk_test_dummy',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ED25519_PRIVATE_KEY_K1: keys.privatePem,
    PUBLIC_KEYS: JSON.stringify({ k1: keys.publicPem }),
    RESEND_API_KEY: 're_test_dummy',
    MAIL_FROM: 'Marmo <license@marmoui.com>',
    OWNER_EMAIL: 'owner@example.com',
    REVOKED: '',
    ...overrides,
  };
}

/**
 * Replace globalThis.fetch with a router. `routes` is a list of
 * [method, urlRegex, (url, init, match) => {status, body}] tuples.
 * Returns {calls, restore}. Unmatched requests fail the test loudly.
 */
export function mockFetch(routes) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ url, method, headers: init.headers || {}, body: init.body });
    for (const [m, re, handler] of routes) {
      const match = url.match(re);
      if (m === method && match) {
        const { status = 200, body = {} } = await handler(url, init, match);
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      }
    }
    throw new Error(`unexpected fetch ${method} ${url}`);
  };
  return { calls, restore: () => (globalThis.fetch = original) };
}

export function price(plan, { onProduct = false } = {}) {
  return {
    id: `price_${plan}`,
    object: 'price',
    metadata: onProduct ? {} : { plan },
    product: { id: `prod_${plan}`, object: 'product', metadata: onProduct ? { plan } : {} },
  };
}

export function subscription({ id = 'sub_123', customer = 'cus_123', status = 'active', plan = 'pro', periodEnd = PERIOD_END, owner } = {}) {
  return {
    id,
    object: 'subscription',
    status,
    customer:
      typeof customer === 'string'
        ? { id: customer, object: 'customer', metadata: owner ? { github_owner: owner } : {} }
        : customer,
    items: { data: [{ id: 'si_1', current_period_end: periodEnd, price: price(plan) }] },
  };
}

/** Checkout Session as returned with the Worker's expansions. */
export function checkoutSession({
  id = 'cs_test_abc123',
  mode = 'subscription',
  plan = 'pro',
  status = 'complete',
  paymentStatus = 'paid',
  field = 'Acme-Inc',
  fieldKey = 'github_owner',
  customerOwner,
  customer = 'cus_123',
  created = 1765000000,
  onProduct = false,
  email = 'buyer@example.com',
} = {}) {
  return {
    id,
    object: 'checkout.session',
    created,
    mode,
    status,
    payment_status: paymentStatus,
    customer: customer
      ? { id: customer, object: 'customer', email, metadata: customerOwner ? { github_owner: customerOwner } : {} }
      : null,
    customer_details: { email },
    custom_fields: field == null ? [] : [{ key: fieldKey, type: 'text', text: { value: field } }],
    subscription: mode === 'subscription' ? subscription({ customer, plan }) : null,
    line_items: { object: 'list', data: [{ id: 'li_1', price: price(plan, { onProduct }) }] },
  };
}

/** Build a Stripe-Signature header for `body`. */
export function signWebhook(body, { secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const sig = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

export function decodePayload(key) {
  const seg = key.slice('MARMO-'.length).split('.')[0];
  return JSON.parse(Buffer.from(seg, 'base64url').toString('utf8'));
}
