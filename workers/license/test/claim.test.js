import { afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/index.js';
import { STRIPE_API_VERSION } from '../src/stripe.js';
import { GRACE, PERIOD_END, checkoutSession, decodePayload, generateKeypair, makeEnv, mockFetch } from './helpers.mjs';

let keys;
let env;
let mock;
before(async () => {
  keys = await generateKeypair();
  env = makeEnv(keys);
});
afterEach(() => mock && mock.restore());

const SESSION_RE = /^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)\?/;

function stripeSession(session, status = 200) {
  mock = mockFetch([['GET', SESSION_RE, () => ({ status, body: session })]]);
  return mock;
}

const claim = (id = 'cs_test_abc123', headers = {}) =>
  worker.fetch(new Request(`https://api.marmoui.com/v1/claim?session_id=${id}`, { headers }), env);

test('claim: subscription happy path', async () => {
  const { calls } = stripeSession(checkoutSession());
  const res = await claim();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.plan, 'pro');
  assert.equal(body.org, 'acme-inc');
  assert.equal(body.exp, PERIOD_END + GRACE);

  const p = decodePayload(body.key);
  assert.deepEqual(p, {
    v: 1, kid: 'k1', plan: 'pro', cus: 'cus_123', sub: 'sub_123', org: 'acme-inc', iat: 1765000000, exp: PERIOD_END + GRACE,
  });

  // Stripe call: pinned version, all expansions, no write.
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers['Stripe-Version'], STRIPE_API_VERSION);
  const url = new URL(calls[0].url);
  assert.deepEqual(url.searchParams.getAll('expand[]').sort(), ['customer', 'line_items.data.price.product', 'subscription']);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});

test('claim: idempotent (same session -> identical key)', async () => {
  stripeSession(checkoutSession());
  const a = await (await claim()).json();
  const b = await (await claim()).json();
  assert.equal(a.key, b.key);
});

test('claim: lifetime one-time payment -> exp null, sub null; plan from product metadata', async () => {
  stripeSession(checkoutSession({ mode: 'payment', plan: 'lifetime', onProduct: true }));
  const body = await (await claim()).json();
  assert.equal(body.plan, 'lifetime');
  assert.equal(body.exp, null);
  const p = decodePayload(body.key);
  assert.equal(p.sub, null);
  assert.equal(p.exp, null);
});

test('claim: unpaid / incomplete sessions are rejected', async () => {
  stripeSession(checkoutSession({ paymentStatus: 'unpaid' }));
  let res = await claim();
  assert.equal(res.status, 402);
  assert.deepEqual(Object.keys(await res.json()), ['error']);
  mock.restore();

  stripeSession(checkoutSession({ status: 'open' }));
  res = await claim();
  assert.equal(res.status, 402);
});

test('claim: no_payment_required (trial / 100% coupon) is accepted', async () => {
  stripeSession(checkoutSession({ paymentStatus: 'no_payment_required' }));
  assert.equal((await claim()).status, 200);
});

test('claim: invalid github_owner is rejected and "*" is never issued', async () => {
  for (const field of ['not a login', '*', '-bad', 'x'.repeat(45), null]) {
    stripeSession(checkoutSession({ field }));
    const res = await claim();
    assert.equal(res.status, 422, String(field));
    mock.restore();
  }
});

test('claim: customer metadata github_owner wins over the custom field', async () => {
  stripeSession(checkoutSession({ field: 'typo-org', customerOwner: 'Fixed-Org' }));
  const body = await (await claim()).json();
  assert.equal(body.org, 'fixed-org');
});

test('claim: Dashboard-style alphanumeric custom field key is accepted', async () => {
  stripeSession(checkoutSession({ fieldKey: 'githubowner' }));
  assert.equal((await claim()).status, 200);
});

test('claim: bad or missing session_id -> 400 without calling Stripe', async () => {
  mock = mockFetch([]);
  assert.equal((await claim('nope')).status, 400);
  assert.equal((await worker.fetch(new Request('https://api.marmoui.com/v1/claim'), env)).status, 400);
  assert.equal(mock.calls.length, 0);
});

test('claim: unknown session -> 404, Stripe outage -> 502, no details leaked', async () => {
  stripeSession({ error: { code: 'resource_missing', message: 'No such checkout.session: cs_test_x' } }, 404);
  let res = await claim();
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not found' });
  mock.restore();

  stripeSession({ error: { message: 'Invalid API Key provided: sk_test_****' } }, 401);
  res = await claim();
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes('sk_'), text);
});

test('claim: untagged price (not a Marmo product) -> 404', async () => {
  const s = checkoutSession();
  s.line_items.data[0].price = { id: 'price_x', metadata: {}, product: { id: 'prod_x', metadata: {} } };
  stripeSession(s);
  const res = await claim();
  assert.equal(res.status, 404);
  assert.match((await res.json()).error, /not a Marmo/);
});

test('claim: tagged with an unknown plan -> 500 generic error', async () => {
  const s = checkoutSession();
  s.line_items.data[0].price = { id: 'price_x', metadata: { plan: 'enterprise' }, product: { id: 'prod_x', metadata: {} } };
  stripeSession(s);
  const res = await claim();
  assert.equal(res.status, 500);
  assert.ok((await res.json()).error);
});

for (const status of ['unpaid', 'canceled', 'incomplete_expired']) {
  test(`claim: replaying a session whose subscription is now ${status} -> 403, no key`, async () => {
    const s = checkoutSession();
    s.subscription.status = status;
    // Stripe keeps moving the period forward for unpaid subscriptions.
    s.subscription.items.data[0].current_period_end = PERIOD_END + 365 * 86400;
    stripeSession(s);
    const res = await claim();
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.key, undefined);
    assert.match(body.error, /inactive/);
  });
}

test('claim: revoked customer -> 403 (subscription and lifetime)', async () => {
  const revokedEnv = { ...env, REVOKED: 'cus_other, cus_123' };
  stripeSession(checkoutSession());
  let res = await worker.fetch(new Request('https://api.marmoui.com/v1/claim?session_id=cs_test_abc123'), revokedEnv);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /revoked/);
  mock.restore();
  stripeSession(checkoutSession({ mode: 'payment', plan: 'lifetime' }));
  res = await worker.fetch(new Request('https://api.marmoui.com/v1/claim?session_id=cs_test_abc123'), revokedEnv);
  assert.equal(res.status, 403);
});

test('CORS: allowed origins only, preflight handled', async () => {
  stripeSession(checkoutSession());
  let res = await claim(undefined, { Origin: 'https://www.marmoui.com' });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://www.marmoui.com');
  res = await claim(undefined, { Origin: 'https://evil.example' });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);

  res = await worker.fetch(
    new Request('https://api.marmoui.com/v1/refresh', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST' },
    }),
    env,
  );
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'http://localhost:3000');
  assert.match(res.headers.get('Access-Control-Allow-Methods'), /POST/);

  // Webhook never gets CORS headers.
  res = await worker.fetch(
    new Request('https://api.marmoui.com/v1/webhook', { method: 'OPTIONS', headers: { Origin: 'https://www.marmoui.com' } }),
    env,
  );
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

test('health, 404 and 405', async () => {
  mock = mockFetch([]);
  let res = await worker.fetch(new Request('https://api.marmoui.com/v1/health'), env);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
  res = await worker.fetch(new Request('https://api.marmoui.com/v1/nope'), env);
  assert.equal(res.status, 404);
  res = await worker.fetch(new Request('https://api.marmoui.com/v1/claim', { method: 'POST' }), env);
  assert.equal(res.status, 405);
});
