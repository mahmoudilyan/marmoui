'use strict';
/**
 * Test-only license helpers: a throwaway Ed25519 keypair and a signer for keys
 * in the production format ("MARMO-" + b64url(payload) + "." + b64url(sig over
 * the payload segment)). The production private key is never used. Tests trust
 * the throwaway public key through license._setKeysForTest() (in process) or
 * the preload.js helper (subprocess), the same mechanism as the CLI tests.
 */
const crypto = require('node:crypto');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PUBLIC_PEM = publicKey.export({ type: 'spki', format: 'pem' });
const NOW = Math.floor(Date.now() / 1000);

function signKey(payload) {
	const segment = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
	const sig = crypto.sign(null, Buffer.from(segment, 'ascii'), privateKey);
	return `MARMO-${segment}.${sig.toString('base64url')}`;
}

function payload(overrides = {}) {
	return {
		v: 1,
		kid: 'k1',
		plan: 'pro',
		cus: 'cus_test',
		sub: 'sub_test',
		org: 'acme',
		iat: NOW - 86400,
		exp: NOW + 30 * 86400,
		...overrides,
	};
}

const key = (overrides = {}) => signKey(payload(overrides));

module.exports = { PUBLIC_PEM, NOW, signKey, payload, key };
