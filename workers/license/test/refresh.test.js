import { afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';

import worker from '../src/index.js';
import { buildPayload, importPrivateKeyPem, signLicense } from '../src/license.js';
import { GRACE, decodePayload, generateKeypair, makeEnv, mockFetch, subscription } from './helpers.mjs';

let keys;
let other;
let env;
let mock;
before(async () => {
  keys = await generateKeypair();
  other = await generateKeypair();
  env = makeEnv(keys);
});
afterEach(() => mock && mock.restore());

const SUB_RE = /^https:\/\/api\.stripe\.com\/v1\/subscriptions\/(sub_[A-Za-z0-9_]+)\?/;

async function makeKey(overrides = {}, privatePem = keys.privatePem) {
  const payload = buildPayload({
    kid: 'k1',
    plan: 'pro',
    cus: 'cus_123',
    sub: 'sub_123',
    org: 'acme',
    iat: 1700000000,
    // A six-month-old, long-expired key: refresh must still accept it.
    exp: 1700000000 + 30 * 86400,
    ...overrides,
  });
  return signLicense(payload, await importPrivateKeyPem(privatePem));
}

const refresh = (key, e = env) =>
  worker.fetch(
    new Request('https://api.marmoui.com/v1/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    }),
    e,
  );

function stripeSub(sub, status = 200) {
  mock = mockFetch([['GET', SUB_RE, () => ({ status, body: sub })]]);
  return mock;
}

test('refresh: active subscription -> fresh key with new exp, org from customer metadata', async () => {
  const periodEnd = Math.floor(Date.now() / 1000) + 20 * 86400;
  const { calls } = stripeSub(subscription({ periodEnd, owner: 'Renamed-Org', plan: 'team' }));
  const res = await refresh(await makeKey());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.exp, periodEnd + GRACE);
  assert.equal(body.org, 'renamed-org');
  assert.equal(body.plan, 'team');
  const p = decodePayload(body.key);
  assert.equal(p.sub, 'sub_123');
  assert.equal(p.cus, 'cus_123');
  assert.ok(p.iat > 1700000000);
  assert.deepEqual(new URL(calls[0].url).searchParams.getAll('expand[]').sort(), ['customer', 'items.data.price.product']);
});

test('refresh: trialing and past_due are still payable; org falls back to key', async () => {
  for (const status of ['trialing', 'past_due']) {
    stripeSub(subscription({ status }));
    const res = await refresh(await makeKey());
    assert.equal(res.status, 200, status);
    assert.equal((await res.json()).org, 'acme');
    mock.restore();
  }
});

test('refresh: inactive subscription -> 403 subscription inactive', async () => {
  for (const status of ['canceled', 'unpaid', 'incomplete_expired', 'paused']) {
    stripeSub(subscription({ status }));
    const res = await refresh(await makeKey());
    assert.equal(res.status, 403, status);
    assert.deepEqual(await res.json(), { error: 'subscription inactive' });
    mock.restore();
  }
});

test('refresh: revoked customer -> 403 before any Stripe call', async () => {
  mock = mockFetch([]);
  const res = await refresh(await makeKey(), { ...env, REVOKED: 'cus_other, cus_123 ,cus_x' });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'license revoked' });
  assert.equal(mock.calls.length, 0);
});

test('refresh: lifetime key -> same key back, no Stripe call', async () => {
  mock = mockFetch([]);
  const key = await makeKey({ plan: 'lifetime', sub: null, exp: null });
  const res = await refresh(key);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { key, plan: 'lifetime', org: 'acme', exp: null });
  assert.equal(mock.calls.length, 0);
});

test('refresh: revoked lifetime key -> 403', async () => {
  mock = mockFetch([]);
  const key = await makeKey({ plan: 'lifetime', sub: null, exp: null });
  assert.equal((await refresh(key, { ...env, REVOKED: 'cus_123' })).status, 403);
});

test('refresh: bad signature (other keypair) -> 401', async () => {
  mock = mockFetch([]);
  const res = await refresh(await makeKey({}, other.privatePem));
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'invalid license key' });
  assert.equal(mock.calls.length, 0);
});

test('refresh: unknown kid -> 401', async () => {
  mock = mockFetch([]);
  const res = await refresh(await makeKey({ kid: 'k9' }));
  assert.equal(res.status, 401);
});

test('refresh: production built-in k1 is used when PUBLIC_KEYS is unset (test key rejected)', async () => {
  mock = mockFetch([]);
  const { PUBLIC_KEYS, ...noOverride } = env;
  assert.ok(PUBLIC_KEYS);
  const res = await refresh(await makeKey(), noOverride);
  assert.equal(res.status, 401);
});

test('refresh: subscription belonging to another customer -> 403', async () => {
  stripeSub(subscription({ customer: 'cus_someone_else' }));
  assert.equal((await refresh(await makeKey())).status, 403);
});

test('refresh: subscription deleted in Stripe -> 404', async () => {
  stripeSub({ error: { code: 'resource_missing' } }, 404);
  assert.equal((await refresh(await makeKey())).status, 404);
});

test('refresh: malformed bodies -> 400 / 401', async () => {
  mock = mockFetch([]);
  const post = (body) =>
    worker.fetch(new Request('https://api.marmoui.com/v1/refresh', { method: 'POST', body }), env);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post('{}')).status, 400);
  assert.equal((await post(JSON.stringify({ key: 'MARMO-garbage' }))).status, 401);
});
