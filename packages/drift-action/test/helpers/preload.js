'use strict';
/**
 * Test-only preload for running the built action as a subprocess:
 *
 *   node --require test/helpers/preload.js dist/index.js
 *
 * - MARMO_TEST_LICENSE_MODULE + MARMO_TEST_PUBKEYS: trust a throwaway public
 *   key ({kid: SPKI PEM} JSON) in that copy of license.js.
 * - MARMO_TEST_FETCH_ROUTES ([{match, status, body}] JSON) + MARMO_TEST_FETCH_LOG:
 *   replace globalThis.fetch with the scripted mock and append each call
 *   (JSON line) to the log file.
 * Production code has no switch for any of this.
 */
const fs = require('node:fs');
const { createFetchMock } = require('./fetch-mock.js');

if (process.env.MARMO_TEST_LICENSE_MODULE && process.env.MARMO_TEST_PUBKEYS) {
	require(process.env.MARMO_TEST_LICENSE_MODULE)._setKeysForTest(
		JSON.parse(process.env.MARMO_TEST_PUBKEYS)
	);
}
if (process.env.MARMO_TEST_FETCH_ROUTES) {
	const mock = createFetchMock(JSON.parse(process.env.MARMO_TEST_FETCH_ROUTES));
	const log = process.env.MARMO_TEST_FETCH_LOG;
	globalThis.fetch = async (url, init) => {
		const res = await mock.fetch(url, init);
		if (log) fs.appendFileSync(log, `${JSON.stringify(mock.calls[mock.calls.length - 1])}\n`);
		return res;
	};
}
