import { afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/index.js';
import { importPublicKey, verifyLicense } from '../src/license.js';
import { verifyStripeSignature } from '../src/stripe.js';
import { WEBHOOK_SECRET, checkoutSession, generateKeypair, makeEnv, mockFetch, signWebhook } from './helpers.mjs';

let keys;
let env;
let mock;
before(async () => {
  keys = await generateKeypair();
  env = makeEnv(keys);
});
afterEach(() => mock && mock.restore());

const SESSION_RE = /^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions\/(cs_[A-Za-z0-9_]+)\?/;
const CUSTOMER_RE = /^https:\/\/api\.stripe\.com\/v1\/customers\/(cus_[A-Za-z0-9_]+)$/;
const CHARGE_RE = /^https:\/\/api\.stripe\.com\/v1\/charges\/(ch_[A-Za-z0-9_]+)$/;
const RESEND_RE = /^https:\/\/api\.resend\.com\/emails$/;

function event(type, object) {
  return JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
}

function post(body, signature) {
  const headers = { 'Content-Type': 'application/json' };
  if (signature !== undefined) headers['Stripe-Signature'] = signature;
  return worker.fetch(new Request('https://api.marmoui.com/v1/webhook', { method: 'POST', headers, body }), env);
}

function stripeAndResend(session) {
  const sent = [];
  const metadataWrites = [];
  mock = mockFetch([
    ['GET', SESSION_RE, () => ({ body: session })],
    ['POST', CUSTOMER_RE, (url, init, m) => {
      metadataWrites.push({ id: m[1], body: new URLSearchParams(init.body) });
      return { body: { id: m[1], object: 'customer' } };
    }],
    ['GET', CHARGE_RE, (url, init, m) => ({ body: { id: m[1], customer: 'cus_disputer' } })],
    ['POST', RESEND_RE, (url, init) => {
      sent.push({ headers: init.headers, body: JSON.parse(init.body) });
      return { body: { id: 'email_1' } };
    }],
  ]);
  return { sent, metadataWrites };
}

test('webhook: checkout.session.completed copies github_owner and emails the key', async () => {
  const session = checkoutSession();
  const { sent, metadataWrites } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, object: 'checkout.session', payment_status: 'paid' });

  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { received: true, handled: true, emailed: true });

  assert.equal(metadataWrites.length, 1);
  assert.equal(metadataWrites[0].id, 'cus_123');
  assert.equal(metadataWrites[0].body.get('metadata[github_owner]'), 'acme-inc');

  assert.equal(sent.length, 1);
  const mail = sent[0];
  assert.equal(mail.headers.Authorization, 'Bearer re_test_dummy');
  assert.equal(mail.headers['Idempotency-Key'], `marmo-license/${session.id}`);
  assert.deepEqual(mail.body.to, ['buyer@example.com']);
  assert.equal(mail.body.from, 'Marmo <license@marmoui.com>');

  const key = mail.body.text.match(/MARMO-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/)[0];
  const payload = await verifyLicense(key, { k1: await importPublicKey(keys.publicPem) });
  assert.equal(payload.org, 'acme-inc');
  assert.ok(mail.body.text.includes(`npx marmoui license activate ${key}`));
  assert.ok(mail.body.text.includes('MARMO_LICENSE'));
  assert.ok(mail.body.text.includes('npx marmoui hook install'));
  assert.ok(mail.body.html.includes(key));

  // Same key as /v1/claim would return for this session.
  const claim = await (await worker.fetch(new Request(`https://api.marmoui.com/v1/claim?session_id=${session.id}`), env)).json();
  assert.equal(claim.key, key);
});

test('webhook: lifetime email carries the exact lifetime sentence', async () => {
  const session = checkoutSession({ mode: 'payment', plan: 'lifetime' });
  const { sent } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, payment_status: 'paid' });
  assert.equal((await post(body, signWebhook(body))).status, 200);
  assert.ok(
    sent[0].body.text.includes(
      'Pro features for one GitHub owner, no expiry, all CLI and Action releases. Does not include Team features or any future hosted service.',
    ),
  );
});

test('webhook: existing customer metadata is not overwritten', async () => {
  const session = checkoutSession({ customerOwner: 'fixed-by-owner' });
  const { metadataWrites, sent } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, payment_status: 'paid' });
  assert.equal((await post(body, signWebhook(body))).status, 200);
  assert.equal(metadataWrites.length, 0);
  assert.ok(sent[0].body.text.includes('Licensed GitHub owner: fixed-by-owner'));
});

test('webhook: invalid signature -> 400, nothing called', async () => {
  stripeAndResend(checkoutSession());
  const body = event('checkout.session.completed', { id: 'cs_test_abc123', payment_status: 'paid' });
  let res = await post(body, signWebhook(body, { secret: 'whsec_wrong' }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'invalid signature' });
  res = await post(body); // no header
  assert.equal(res.status, 400);
  res = await post(body + ' ', signWebhook(body)); // body altered after signing
  assert.equal(res.status, 400);
  assert.equal(mock.calls.length, 0);
});

test('webhook: expired / future timestamp -> 400', async () => {
  stripeAndResend(checkoutSession());
  const body = event('checkout.session.completed', { id: 'cs_test_abc123', payment_status: 'paid' });
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await post(body, signWebhook(body, { timestamp: now - 301 }))).status, 400);
  assert.equal((await post(body, signWebhook(body, { timestamp: now + 301 }))).status, 400);
  assert.equal(mock.calls.length, 0);
});

test('verifyStripeSignature: tolerance edges and multiple v1 entries', async () => {
  const body = '{"a":1}';
  const t = 1_800_000_000;
  const good = signWebhook(body, { timestamp: t }).split(',')[1];
  const header = `t=${t},v1=${'0'.repeat(64)},${good},v0=deadbeef`;
  assert.deepEqual(await verifyStripeSignature(body, header, WEBHOOK_SECRET, t + 300), { ok: true });
  assert.equal((await verifyStripeSignature(body, header, WEBHOOK_SECRET, t + 301)).reason, 'timestamp_out_of_tolerance');
  assert.equal((await verifyStripeSignature(body, `t=${t}`, WEBHOOK_SECRET, t)).reason, 'malformed_header');
  assert.equal((await verifyStripeSignature(body, `t=${t},v1=zz`, WEBHOOK_SECRET, t)).reason, 'signature_mismatch');
});

test('webhook: unhandled events -> 200 no-op', async () => {
  mock = mockFetch([]);
  for (const type of ['customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid']) {
    const body = event(type, { id: 'sub_1' });
    const res = await post(body, signWebhook(body));
    assert.equal(res.status, 200);
    assert.equal((await res.json()).handled, false);
  }
  assert.equal(mock.calls.length, 0);
});

test('webhook: async payment pending -> 200 without issuing', async () => {
  mock = mockFetch([]);
  const body = event('checkout.session.completed', { id: 'cs_test_abc123', payment_status: 'unpaid' });
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 200);
  assert.equal(mock.calls.length, 0);
});

test('webhook: invalid github_owner -> owner notified, 200 so Stripe stops retrying', async () => {
  const session = checkoutSession({ field: 'not a login!' });
  const { sent, metadataWrites } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, payment_status: 'paid' });
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 200);
  assert.equal(metadataWrites.length, 0);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.to, ['owner@example.com']);
});

test('webhook: email failure -> 502 so Stripe retries', async () => {
  const session = checkoutSession();
  mock = mockFetch([
    ['GET', SESSION_RE, () => ({ body: session })],
    ['POST', CUSTOMER_RE, () => ({ body: {} })],
    ['POST', RESEND_RE, () => ({ status: 500, body: { message: 'boom' } })],
  ]);
  const body = event('checkout.session.completed', { id: session.id, payment_status: 'paid' });
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'email delivery failed' });
});

test('webhook: charge.dispute.created emails OWNER_EMAIL with the customer id', async () => {
  const { sent } = stripeAndResend(checkoutSession());
  const dispute = { id: 'dp_1', object: 'dispute', charge: 'ch_1', amount: 24900, currency: 'usd', reason: 'fraudulent' };
  const body = event('charge.dispute.created', dispute);
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.to, ['owner@example.com']);
  assert.ok(sent[0].body.text.includes('cus_disputer'));
  assert.ok(sent[0].body.text.includes('REVOKED'));
  assert.ok(sent[0].body.text.includes('249.00 USD'));
});

test('webhook: dispute without OWNER_EMAIL -> 200, no email', async () => {
  mock = mockFetch([]);
  const body = event('charge.dispute.created', { id: 'dp_1', charge: 'ch_1' });
  const saved = env.OWNER_EMAIL;
  delete env.OWNER_EMAIL;
  try {
    const res = await post(body, signWebhook(body));
    assert.equal(res.status, 200);
    assert.equal(mock.calls.length, 0);
  } finally {
    env.OWNER_EMAIL = saved;
  }
});

test('webhook: a non-Marmo checkout on the shared Stripe account -> 200 handled:false, nothing sent', async () => {
  const session = checkoutSession({ mode: 'payment', field: null });
  session.line_items.data[0].price = { id: 'price_services', metadata: {}, product: { id: 'prod_services', metadata: {} } };
  const { sent, metadataWrites } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, object: 'checkout.session', payment_status: 'paid' });
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { received: true, handled: false, reason: 'not a Marmo checkout' });
  assert.equal(sent.length, 0);
  assert.equal(metadataWrites.length, 0);
});

test('webhook: a Marmo product with an unknown plan tag still fails loudly (500)', async () => {
  const session = checkoutSession();
  session.line_items.data[0].price = { id: 'price_x', metadata: { plan: 'enterprise' }, product: { id: 'prod_x', metadata: {} } };
  stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, object: 'checkout.session', payment_status: 'paid' });
  const res = await post(body, signWebhook(body));
  assert.equal(res.status, 500);
});

test('webhook: revoked customer -> 200 handled:false, no key emailed', async () => {
  const session = checkoutSession();
  const { sent } = stripeAndResend(session);
  const body = event('checkout.session.completed', { id: session.id, object: 'checkout.session', payment_status: 'paid' });
  const res = await worker.fetch(
    new Request('https://api.marmoui.com/v1/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signWebhook(body) },
      body,
    }),
    { ...env, REVOKED: 'cus_123' },
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { received: true, handled: false, reason: 'license revoked' });
  assert.equal(sent.length, 0);
});

test('license email: default Action snippet uses the same slug as the site and docs', async () => {
  const { buildLicenseEmail, DEFAULT_ACTION_REF } = await import('../src/email.js');
  assert.equal(DEFAULT_ACTION_REF, 'mahmoudilyan/marmo-drift-action@v1');
  const msg = buildLicenseEmail({ key: 'MARMO-x.y', plan: 'pro', org: 'acme', exp: null });
  assert.ok(`${msg.text}${msg.html}`.includes('uses: mahmoudilyan/marmo-drift-action@v1'));
});

test('webhook: without RESEND_API_KEY it still copies metadata and acks Stripe with 200', async () => {
  const session = checkoutSession({});
  const { metadataWrites, sent } = stripeAndResend(session);
  const saved = env.RESEND_API_KEY;
  delete env.RESEND_API_KEY;
  try {
    const body = event('checkout.session.completed', { id: session.id, payment_status: 'paid' });
    const res = await post(body, signWebhook(body));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { received: true, handled: true, emailed: false, reason: 'email not configured' });
    assert.equal(metadataWrites.length, 1);
    assert.equal(sent.length, 0);
  } finally {
    env.RESEND_API_KEY = saved;
  }
});
