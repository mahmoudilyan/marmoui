'use strict';
/** License keys: verification, owner detection, storage, refresh, CLI command. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const lic = require('../src/license.js');
const { makeKeypair, signKey, payload, NOW, TEST_KEYPAIR } = require('./helpers/license-keys.js');

const kp = TEST_KEYPAIR;
const other = makeKeypair();
// Trust the throwaway key (and reset the once-per-run refresh flag) before every test.
test.beforeEach(() => lic._setKeysForTest({ k1: kp.publicPem }));

const sign = (over, key = kp.privateKey) => signKey(payload(over), key);

function sink() {
	let text = '';
	const s = new Writable({
		write(c, _e, cb) {
			text += c;
			cb();
		},
	});
	s.text = () => text;
	return s;
}

function tmp(prefix = 'marmo-lic-') {
	return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/* ---------------- verification ---------------- */

test('a valid key for the right owner verifies (owner is case-insensitive)', () => {
	const v = lic.verifyLicenseKey(sign(), { owner: 'ACME' });
	assert.equal(v.valid, true, v.reason);
	assert.equal(v.plan, 'pro');
	assert.equal(v.org, 'acme');
	assert.ok(v.daysLeft >= 29 && v.daysLeft <= 30);
	assert.deepEqual(v.warnings, []);
});

test('expired key is rejected with the expiry date', () => {
	const v = lic.verifyLicenseKey(sign({ exp: NOW - 60 }), { owner: 'acme' });
	assert.equal(v.valid, false);
	assert.equal(v.code, 'expired');
	assert.equal(v.signatureValid, true);
	assert.match(v.reason, /expired on \d{4}-\d{2}-\d{2}/);
});

test('wrong org is rejected; unknown owner is valid with a warning', () => {
	const v = lic.verifyLicenseKey(sign(), { owner: 'someone-else' });
	assert.equal(v.valid, false);
	assert.equal(v.code, 'wrong_org');
	assert.match(v.reason, /"acme".*"someone-else"/);
	const u = lic.verifyLicenseKey(sign(), { owner: null });
	assert.equal(u.valid, true);
	assert.match(u.warnings[0], /could not determine/);
});

test('org "*" matches any owner', () => {
	assert.equal(lic.verifyLicenseKey(sign({ org: '*' }), { owner: 'anyone' }).valid, true);
	assert.deepEqual(lic.verifyLicenseKey(sign({ org: '*' }), { owner: null }).warnings, []);
});

test('lifetime key (exp null) never expires', () => {
	const v = lic.verifyLicenseKey(sign({ plan: 'lifetime', exp: null, sub: null }), { owner: 'acme', now: Date.now() + 50 * 365 * 86400e3 });
	assert.equal(v.valid, true);
	assert.equal(v.exp, null);
	assert.equal(v.daysLeft, null);
});

test('unknown kid is rejected', () => {
	const v = lic.verifyLicenseKey(sign({ kid: 'k9' }), { owner: 'acme' });
	assert.equal(v.code, 'unknown_kid');
	assert.equal(v.valid, false);
});

test('a key signed by another keypair fails the signature check', () => {
	const v = lic.verifyLicenseKey(sign({}, other.privateKey), { owner: 'acme' });
	assert.equal(v.code, 'bad_signature');
});

test('a tampered payload fails the signature check', () => {
	const key = sign();
	const [seg, sig] = key.slice('MARMO-'.length).split('.');
	const p = JSON.parse(Buffer.from(seg, 'base64url').toString('utf8'));
	p.plan = 'team';
	p.exp = NOW + 10 * 365 * 86400;
	const forged = `MARMO-${Buffer.from(JSON.stringify(p)).toString('base64url')}.${sig}`;
	assert.equal(lic.verifyLicenseKey(forged, { owner: 'acme' }).code, 'bad_signature');
	// A flipped signature bit fails too.
	const bytes = Buffer.from(sig, 'base64url');
	bytes[0] ^= 1;
	assert.equal(lic.verifyLicenseKey(`MARMO-${seg}.${bytes.toString('base64url')}`, { owner: 'acme' }).code, 'bad_signature');
});

test('malformed keys and wrong versions are rejected', () => {
	for (const bad of ['', 'nope', 'MARMO-', 'MARMO-abc', 'MARMO-a.b.c', 'MARMO-!!!.???', `MARMO-${Buffer.from('[]').toString('base64url')}.${'A'.repeat(86)}`]) {
		const v = lic.verifyLicenseKey(bad);
		assert.equal(v.valid, false, bad);
		assert.equal(v.code, 'malformed', bad);
	}
	assert.equal(lic.verifyLicenseKey(sign({ v: 2 }), { owner: 'acme' }).code, 'bad_version');
	assert.equal(lic.verifyLicenseKey(sign({ plan: 'enterprise' }), { owner: 'acme' }).code, 'bad_plan');
});

test('the production k1 key is embedded and verifies nothing signed by a test key', () => {
	lic._setKeysForTest(null);
	try {
		assert.match(lic.PRODUCTION_KEYS.k1, /MCowBQYDK2VwAyEAdWU0Ir9ruXheog\+BqlV3dRIxYrUvd0AS6Vtw3xJW2og=/);
		assert.equal(lic.verifyLicenseKey(sign(), { owner: 'acme' }).code, 'bad_signature');
	} finally {
		lic._setKeysForTest({ k1: kp.publicPem });
	}
});

/* ---------------- owner detection ---------------- */

test('owner from git remote URLs', () => {
	assert.equal(lic.ownerFromRemoteUrl('git@github.com:Acme-Inc/web.git'), 'acme-inc');
	assert.equal(lic.ownerFromRemoteUrl('https://github.com/acme/web'), 'acme');
	assert.equal(lic.ownerFromRemoteUrl('ssh://git@github.com/acme/web.git'), 'acme');
	assert.equal(lic.ownerFromRemoteUrl('https://token@github.com/acme/web.git'), 'acme');
	assert.equal(lic.ownerFromRemoteUrl('https://gitlab.com/acme/web.git'), null);
});

test('owner from .git/config origin; GITHUB_REPOSITORY_OWNER wins', () => {
	const dir = tmp();
	try {
		fs.mkdirSync(path.join(dir, '.git'));
		fs.writeFileSync(path.join(dir, '.git', 'config'), '[core]\n\tbare = false\n[remote "upstream"]\n\turl = git@github.com:upstream/x.git\n[remote "origin"]\n\turl = git@github.com:Acme/web.git\n');
		fs.mkdirSync(path.join(dir, 'src'));
		assert.equal(lic.ownerFromGit(path.join(dir, 'src')), 'acme');
		assert.equal(lic.resolveOwner({ root: dir, env: {} }), 'acme');
		assert.equal(lic.resolveOwner({ root: dir, env: { GITHUB_REPOSITORY_OWNER: 'Other' } }), 'other');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/* ---------------- lookup order + requireLicense ---------------- */

test('lookup order: flag, MARMO_LICENSE, .marmo/license, ~/.config/marmoui/license (XDG)', () => {
	const root = tmp();
	const xdg = tmp();
	try {
		const env = { XDG_CONFIG_HOME: xdg };
		assert.equal(lic.findLicense({ env, root }), null);
		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), 'MARMO-user.x');
		assert.equal(lic.findLicense({ env, root }).source, 'user');
		lic.writeKeyFile(path.join(root, '.marmo', 'license'), 'MARMO-proj.x');
		assert.equal(lic.findLicense({ env, root }).source, 'project');
		assert.equal(lic.findLicense({ env: { ...env, MARMO_LICENSE: 'MARMO-env.x' }, root }).source, 'env');
		assert.deepEqual(lic.findLicense({ flagValue: 'MARMO-flag.x', env: { ...env, MARMO_LICENSE: 'MARMO-env.x' }, root }), { key: 'MARMO-flag.x', source: 'flag', file: null });
		if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(xdg, 'marmoui', 'license')).mode & 0o777, 0o600);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(xdg, { recursive: true, force: true });
	}
});

test('requireLicense: no key => no network call at all', async () => {
	const root = tmp();
	try {
		let calls = 0;
		const r = await lic.requireLicense({ root, env: { XDG_CONFIG_HOME: tmp() }, fetchImpl: async () => (calls++, null) });
		assert.equal(r.status, 'none');
		assert.equal(calls, 0);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('requireLicense auto-refreshes once near expiry and stores the renewed key', async () => {
	lic._setKeysForTest({ k1: kp.publicPem }); // also resets the once-per-run flag
	const root = tmp();
	const xdg = tmp();
	try {
		const env = { XDG_CONFIG_HOME: xdg, GITHUB_REPOSITORY_OWNER: 'acme' };
		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), sign({ exp: NOW + 3 * 86400 }));
		const renewed = sign({ exp: NOW + 40 * 86400 });
		const seen = [];
		const fetchImpl = async (url, init) => {
			seen.push({ url, body: JSON.parse(init.body) });
			return { status: 200, json: async () => ({ key: renewed, plan: 'pro', org: 'acme', exp: NOW + 40 * 86400 }) };
		};
		const r = await lic.requireLicense({ root, env, fetchImpl });
		assert.equal(r.status, 'valid');
		assert.equal(seen.length, 1);
		assert.equal(seen[0].url, 'https://api.marmoui.com/v1/refresh');
		assert.match(seen[0].body.key, /^MARMO-/);
		assert.equal(r.key, renewed);
		assert.equal(fs.readFileSync(path.join(xdg, 'marmoui', 'license'), 'utf8').trim(), renewed);
		// Once per run: a second call does not hit the network again.
		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), sign({ exp: NOW + 2 * 86400 }));
		await lic.requireLicense({ root, env, fetchImpl });
		assert.equal(seen.length, 1);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
		fs.rmSync(xdg, { recursive: true, force: true });
	}
});

test('auto-refresh: MARMO_OFFLINE=1 skips it; network errors only warn', async () => {
	const root = tmp();
	try {
		const key = sign({ exp: NOW + 2 * 86400 + 3600 }); // 2 days and 1 hour: stable even on a slow run
		lic._setKeysForTest({ k1: kp.publicPem });
		let calls = 0;
		const off = await lic.requireLicense({ root, env: { MARMO_LICENSE: key, MARMO_OFFLINE: '1', GITHUB_REPOSITORY_OWNER: 'acme' }, fetchImpl: async () => (calls++, null) });
		assert.equal(off.status, 'valid');
		assert.equal(calls, 0);
		assert.ok(off.notices.some(n => /expires in 2 day/.test(n)));

		lic._setKeysForTest({ k1: kp.publicPem });
		const down = await lic.requireLicense({
			root,
			env: { MARMO_LICENSE: key, GITHUB_REPOSITORY_OWNER: 'acme' },
			fetchImpl: async () => {
				throw new Error('getaddrinfo ENOTFOUND api.marmoui.com');
			},
		});
		assert.equal(down.status, 'valid');
		assert.ok(down.notices.some(n => /Could not reach/.test(n)));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('an expired key from MARMO_LICENSE is renewed for the run when the subscription is active', async () => {
	lic._setKeysForTest({ k1: kp.publicPem });
	const root = tmp();
	try {
		const renewed = sign({ exp: NOW + 40 * 86400 });
		const r = await lic.requireLicense({
			root,
			env: { MARMO_LICENSE: sign({ exp: NOW - 200 * 86400 }), GITHUB_REPOSITORY_OWNER: 'acme' },
			fetchImpl: async () => ({ status: 200, json: async () => ({ key: renewed }) }),
		});
		assert.equal(r.status, 'valid');
		assert.ok(r.notices.some(n => /Renewed Marmo key available: update your MARMO_LICENSE secret/.test(n)));
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('refreshLicense maps 403/404 and timeouts', async () => {
	const r403 = await lic.refreshLicense('MARMO-x.y', { env: {}, fetchImpl: async () => ({ status: 403, json: async () => ({ error: 'subscription canceled' }) }) });
	assert.deepEqual(r403, { ok: false, status: 403, error: 'subscription canceled', network: false });
	const slow = await lic.refreshLicense('MARMO-x.y', {
		env: {},
		timeoutMs: 20,
		fetchImpl: (_u, init) =>
			new Promise((_res, rej) => {
				init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
			}),
	});
	assert.equal(slow.ok, false);
	assert.equal(slow.network, true);
	assert.match(slow.error, /timed out/);
});

/* ---------------- CLI command ---------------- */

test('license activate / status / deactivate', async () => {
	const cwd = tmp();
	const xdg = tmp();
	try {
		const env = { XDG_CONFIG_HOME: xdg, GITHUB_REPOSITORY_OWNER: 'acme' };
		const run = async argv => {
			const stdout = sink();
			const stderr = sink();
			const code = await lic.runLicenseCommand(argv, { cwd, env, stdout, stderr });
			return { code, out: stdout.text(), err: stderr.text() };
		};
		let r = await run(['status']);
		assert.equal(r.code, 0);
		assert.match(r.out, /No Marmo license found/);

		r = await run(['activate', 'MARMO-garbage']);
		assert.equal(r.code, 1);
		assert.match(r.err, /invalid license key/);

		const key = sign({ plan: 'team' });
		r = await run(['activate', key, '--project']);
		assert.equal(r.code, 0, r.err);
		assert.match(r.out, /Marmo team license activated/);
		assert.match(r.out, /add "\.marmo\/license" to \.gitignore/);
		assert.equal(fs.readFileSync(path.join(xdg, 'marmoui', 'license'), 'utf8').trim(), key);
		assert.equal(fs.readFileSync(path.join(cwd, '.marmo', 'license'), 'utf8').trim(), key);

		r = await run(['status']);
		assert.equal(r.code, 0);
		assert.match(r.out, /valid/);
		assert.match(r.out, /Plan:\s+team/);
		assert.match(r.out, /day\(s\) left/);
		assert.match(r.out, /Source:\s+\.marmo\/license/);

		r = await run(['deactivate', '--project']);
		assert.equal(r.code, 0);
		assert.equal(fs.existsSync(path.join(xdg, 'marmoui', 'license')), false);
		assert.equal(fs.existsSync(path.join(cwd, '.marmo', 'license')), false);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
		fs.rmSync(xdg, { recursive: true, force: true });
	}
});

test('license refresh stores the renewed key; lifetime needs no refresh', async () => {
	const cwd = tmp();
	const xdg = tmp();
	try {
		const env = { XDG_CONFIG_HOME: xdg };
		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), sign({ exp: NOW - 86400 }));
		const renewed = sign({ exp: NOW + 44 * 86400 });
		const stdout = sink();
		const code = await lic.runLicenseCommand(['refresh'], { cwd, env, stdout, stderr: sink(), fetchImpl: async () => ({ status: 200, json: async () => ({ key: renewed }) }) });
		assert.equal(code, 0);
		assert.match(stdout.text(), /renewed/);
		assert.equal(fs.readFileSync(path.join(xdg, 'marmoui', 'license'), 'utf8').trim(), renewed);

		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), sign({ plan: 'lifetime', exp: null, sub: null }));
		const out2 = sink();
		let called = false;
		assert.equal(await lic.runLicenseCommand(['refresh'], { cwd, env, stdout: out2, stderr: sink(), fetchImpl: async () => ((called = true), null) }), 0);
		assert.equal(called, false);
		assert.match(out2.text(), /never expire/);

		// A server answer that does not verify is not stored.
		lic.writeKeyFile(path.join(xdg, 'marmoui', 'license'), sign({ exp: NOW + 86400 }));
		const err = sink();
		const bad = await lic.runLicenseCommand(['refresh'], { cwd, env, stdout: sink(), stderr: err, fetchImpl: async () => ({ status: 200, json: async () => ({ key: sign({}, other.privateKey) }) }) });
		assert.equal(bad, 1);
		assert.match(err.text(), /does not verify/);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
		fs.rmSync(xdg, { recursive: true, force: true });
	}
});
