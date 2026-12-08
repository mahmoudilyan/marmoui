'use strict';
/**
 * Test-only license helpers: a throwaway Ed25519 keypair and a signer that
 * produces keys in the production format. The production private key is never
 * used (or available) in tests; tests trust this throwaway public key through
 * license._setKeysForTest() or the inject-keys.js preload.
 */
const crypto = require('node:crypto');

function makeKeypair() {
	const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
	return { publicPem: publicKey.export({ type: 'spki', format: 'pem' }), privateKey };
}

/** Sign a payload into "MARMO-<b64url payload>.<b64url sig>". */
function signKey(payload, privateKey) {
	const segment = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
	const sig = crypto.sign(null, Buffer.from(segment, 'ascii'), privateKey);
	return `MARMO-${segment}.${sig.toString('base64url')}`;
}

const NOW = Math.floor(Date.now() / 1000);

function payload(overrides = {}) {
	return { v: 1, kid: 'k1', plan: 'pro', cus: 'cus_test', sub: 'sub_test', org: 'acme', iat: NOW - 86400, exp: NOW + 30 * 86400, ...overrides };
}

/**
 * One throwaway keypair shared by every test file, so files can run in one
 * process (`node --test test/` on Node >= 21) without fighting over the
 * trusted-key map.
 */
const TEST_KEYPAIR = makeKeypair();

module.exports = { makeKeypair, signKey, payload, NOW, TEST_KEYPAIR };
