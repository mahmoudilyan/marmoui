import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BUILTIN_PUBLIC_KEYS,
  LicenseError,
  base64urlDecode,
  base64urlEncode,
  buildPayload,
  importPrivateKeyPem,
  importPublicKey,
  normalizeGithubOwner,
  parseLicense,
  signLicense,
  verifyLicense,
} from '../src/license.js';
import { generateKeypair } from './helpers.mjs';

const basePayload = () =>
  buildPayload({ kid: 'k1', plan: 'pro', cus: 'cus_1', sub: 'sub_1', org: 'acme', iat: 1765000000, exp: 1769000000 });

test('sign + verify round trip, key format matches the contract', async () => {
  const keys = await generateKeypair();
  const priv = await importPrivateKeyPem(keys.privatePem);
  const pub = await importPublicKey(keys.publicPem);
  const key = await signLicense(basePayload(), priv);

  assert.match(key, /^MARMO-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const { segment, signature } = parseLicense(key);
  assert.equal(signature.length, 64);
  // Signature is over the ASCII payload segment, verified with node:crypto too.
  const { verify, createPublicKey } = await import('node:crypto');
  assert.ok(verify(null, Buffer.from(segment, 'ascii'), createPublicKey(keys.publicPem), Buffer.from(signature)));

  assert.deepEqual(await verifyLicense(key, { k1: pub }), basePayload());
});

test('signing is deterministic (same payload -> same key)', async () => {
  const keys = await generateKeypair();
  const priv = await importPrivateKeyPem(keys.privatePem);
  assert.equal(await signLicense(basePayload(), priv), await signLicense(basePayload(), priv));
});

test('verify rejects tampered payload, wrong key and unknown kid', async () => {
  const a = await generateKeypair();
  const b = await generateKeypair();
  const key = await signLicense(basePayload(), await importPrivateKeyPem(a.privatePem));
  const pubB = await importPublicKey(b.publicPem);

  await assert.rejects(verifyLicense(key, { k1: pubB }), (e) => e instanceof LicenseError && e.code === 'bad_signature');
  await assert.rejects(verifyLicense(key, { k2: pubB }), (e) => e.code === 'unknown_kid');

  const [seg, sig] = key.slice(6).split('.');
  const p = JSON.parse(Buffer.from(seg, 'base64url'));
  p.org = 'evil';
  const forged = `MARMO-${Buffer.from(JSON.stringify(p)).toString('base64url')}.${sig}`;
  await assert.rejects(verifyLicense(forged, { k1: await importPublicKey(a.publicPem) }), (e) => e.code === 'bad_signature');
});

test('parseLicense rejects malformed keys', () => {
  for (const bad of ['', 'nope', 'MARMO-', 'MARMO-abc', 'MARMO-a.b.c', 'MARMO-!!.??', 42, null]) {
    assert.throws(() => parseLicense(bad), LicenseError, String(bad));
  }
});

test('built-in production key k1 imports as Ed25519 (JWK x)', async () => {
  const k = await importPublicKey(BUILTIN_PUBLIC_KEYS.k1);
  assert.equal(k.algorithm.name, 'Ed25519');
  // The SPKI PEM from the contract is the same key.
  const pem = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAdWU0Ir9ruXheog+BqlV3dRIxYrUvd0AS6Vtw3xJW2og=\n-----END PUBLIC KEY-----';
  const fromPem = await importPublicKey(pem);
  assert.equal(fromPem.algorithm.name, 'Ed25519');
});

test('base64url is unpadded and strict', () => {
  const bytes = new Uint8Array([251, 255, 0, 1]);
  const enc = base64urlEncode(bytes);
  assert.equal(enc, '-_8AAQ');
  assert.deepEqual(base64urlDecode(enc), bytes);
  assert.throws(() => base64urlDecode('-_8AAQ=='));
  assert.throws(() => base64urlDecode('+/8AAQ'));
});

test('normalizeGithubOwner lowercases and validates', () => {
  assert.equal(normalizeGithubOwner('Acme-Inc'), 'acme-inc');
  assert.equal(normalizeGithubOwner(' @octocat '), 'octocat');
  assert.equal(normalizeGithubOwner('https://github.com/Octo-Org/'), 'octo-org');
  assert.equal(normalizeGithubOwner('*'), null);
  assert.equal(normalizeGithubOwner('-leading'), null);
  assert.equal(normalizeGithubOwner('has space'), null);
  assert.equal(normalizeGithubOwner('a'.repeat(40)), null);
  assert.equal(normalizeGithubOwner(''), null);
  assert.equal(normalizeGithubOwner(undefined), null);
});

test('buildPayload enforces the contract shape', () => {
  assert.throws(() => buildPayload({ kid: 'k1', plan: 'gold', cus: 'c', org: 'a', iat: 1 }), LicenseError);
  assert.throws(() => buildPayload({ kid: 'k1', plan: 'pro', cus: 'c', org: 'Bad Org', iat: 1 }), LicenseError);
  const p = buildPayload({ kid: 'k1', plan: 'lifetime', cus: 'c', org: '*', iat: 5 });
  assert.deepEqual(Object.keys(p), ['v', 'kid', 'plan', 'cus', 'sub', 'org', 'iat', 'exp']);
  assert.equal(p.sub, null);
  assert.equal(p.exp, null);
});
