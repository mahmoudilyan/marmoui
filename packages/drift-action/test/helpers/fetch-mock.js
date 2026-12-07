'use strict';
/**
 * A scripted fetch() for tests. Routes are matched in order on
 * "METHOD URL" against a RegExp; the first match answers. Unmatched requests
 * get 599 so a test notices unexpected network use. Every call is recorded.
 *
 *   const mock = createFetchMock([
 *     { match: /^GET .*\/issues\/7\/comments/, status: 200, body: [] },
 *     { match: /^POST .*\/issues\/7\/comments/, status: 201, body: { id: 1 } },
 *   ]);
 *   globalThis.fetch = mock.fetch;
 */
function createFetchMock(routes = []) {
	const calls = [];
	async function fetch(url, init = {}) {
		const method = (init.method || 'GET').toUpperCase();
		const line = `${method} ${url}`;
		let body = init.body;
		try {
			body = body ? JSON.parse(body) : undefined;
		} catch {
			/* keep raw */
		}
		calls.push({ method, url: String(url), headers: init.headers || {}, body });
		const route = routes.find(r =>
			(r.match instanceof RegExp ? r.match : new RegExp(r.match)).test(line)
		);
		const status = route ? route.status : 599;
		const payload = route
			? typeof route.body === 'function'
				? route.body({ method, url, body })
				: route.body
			: { message: `unmocked ${line}` };
		return {
			status,
			ok: status >= 200 && status < 300,
			headers: new Map(),
			async json() {
				if (payload === undefined) throw new Error('no body');
				return payload;
			},
		};
	}
	return { fetch, calls };
}

module.exports = { createFetchMock };
