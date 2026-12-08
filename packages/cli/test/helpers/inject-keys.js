'use strict';
/**
 * Test-only preload: `node --require ./test/helpers/inject-keys.js bin/marmoui.js …`
 * trusts the public keys in MARMO_TEST_PUBKEYS ({kid: SPKI PEM} JSON) instead
 * of the production keys, so end-to-end tests can spawn the real CLI with a
 * throwaway keypair. Production code has no environment switch for this.
 */
if (process.env.MARMO_TEST_PUBKEYS) {
	require('../../src/license.js')._setKeysForTest(JSON.parse(process.env.MARMO_TEST_PUBKEYS));
}
