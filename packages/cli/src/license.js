'use strict';
/**
 * Marmo license keys: local verification, storage, refresh, and the
 * `marmoui license activate|status|refresh|deactivate` command.
 *
 * Key format (shared contract with the license Worker and the GitHub Action):
 *
 *   "MARMO-" + base64url(payloadJsonUtf8) + "." + base64url(ed25519Signature)
 *
 * The Ed25519 signature covers the ASCII bytes of the base64url payload
 * segment (the text between "MARMO-" and "."), so verification never
 * re-serializes JSON. base64url is RFC 4648 §5 without padding.
 *
 * Payload:
 *   {"v":1, "kid":"k1", "plan":"pro"|"team"|"lifetime", "cus":"cus_…",
 *    "sub":"sub_…"|null, "org":"<github owner login>"|"*",
 *    "iat":<unix s>, "exp":<unix s>|null}
 *
 * Verification is fully offline: signature (public keys embedded below, keyed
 * by `kid` for rotation), payload version, expiry (null = lifetime) and the
 * GitHub owner. Network is used only when a key is present AND either the user
 * runs `marmoui license refresh` or the key is within 10 days of expiry (one
 * silent attempt per run, skipped with MARMO_OFFLINE=1). With no key, nothing
 * here ever touches the network.
 *
 * Zero dependencies, CommonJS, Node >= 18 (crypto.verify supports Ed25519).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const KEY_PREFIX = 'MARMO-';
const PAYLOAD_VERSION = 1;
const PLANS = ['pro', 'team', 'lifetime'];
const PRICING_URL = 'https://www.marmoui.com/pricing';
const DEFAULT_API_BASE = 'https://api.marmoui.com';
const REFRESH_TIMEOUT_MS = 10_000;
/** Auto-refresh window: try to renew when fewer than this many days remain. */
const REFRESH_WINDOW_DAYS = 10;
const DAY = 86_400;

/**
 * Production public keys, by `kid`. Ed25519, SPKI PEM.
 * k1 raw JWK x: dWU0Ir9ruXheog-BqlV3dRIxYrUvd0AS6Vtw3xJW2og
 */
const PRODUCTION_KEYS = Object.freeze({
	k1: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAdWU0Ir9ruXheog+BqlV3dRIxYrUvd0AS6Vtw3xJW2og=\n-----END PUBLIC KEY-----\n',
});

/**
 * Active key map. Replaced only by `_setKeysForTest` (unit tests and the test
 * preload in test/helpers). There is deliberately no environment variable that
 * swaps the production keys.
 */
let activeKeys = PRODUCTION_KEYS;
const keyObjectCache = new Map();

/**
 * Test hook: replace the trusted public keys ({kid: SPKI PEM}). Pass null to
 * restore the production keys. Not part of the public API.
 */
function _setKeysForTest(map) {
	activeKeys = map ? Object.freeze({ ...map }) : PRODUCTION_KEYS;
	keyObjectCache.clear();
	autoRefreshAttempted = false;
}

function publicKeyFor(kid) {
	if (!Object.prototype.hasOwnProperty.call(activeKeys, kid)) return null;
	const pem = activeKeys[kid];
	if (!keyObjectCache.has(pem)) keyObjectCache.set(pem, crypto.createPublicKey(pem));
	return keyObjectCache.get(pem);
}

/* ------------------------------------------------------------------ */
/* Parsing and verification                                            */
/* ------------------------------------------------------------------ */

class LicenseError extends Error {
	/** @param {string} message @param {string} code */
	constructor(message, code) {
		super(message);
		this.name = 'LicenseError';
		this.code = code;
	}
}

/** Strict base64url decode (no padding, URL alphabet only, canonical). */
function base64urlDecode(str) {
	if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) {
		throw new LicenseError('the key is not valid base64url', 'malformed');
	}
	const buf = Buffer.from(str, 'base64url');
	if (buf.toString('base64url') !== str) throw new LicenseError('the key is not canonical base64url', 'malformed');
	return buf;
}

function base64urlEncode(buf) {
	return Buffer.from(buf).toString('base64url');
}

/**
 * Split a key into its parts without checking the signature.
 * @param {string} key
 * @returns {{segment: string, payload: object, signature: Buffer}}
 */
function parseLicenseKey(key) {
	if (typeof key !== 'string') throw new LicenseError('no key given', 'malformed');
	const trimmed = key.trim();
	if (trimmed.length > 4096 || !trimmed.startsWith(KEY_PREFIX)) {
		throw new LicenseError('a Marmo key starts with "MARMO-"', 'malformed');
	}
	const parts = trimmed.slice(KEY_PREFIX.length).split('.');
	if (parts.length !== 2 || !parts[0] || !parts[1]) throw new LicenseError('the key is truncated or has extra parts', 'malformed');
	const [segment, sigPart] = parts;
	let payload;
	try {
		payload = JSON.parse(base64urlDecode(segment).toString('utf8'));
	} catch {
		throw new LicenseError('the key payload is unreadable', 'malformed');
	}
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new LicenseError('the key payload is unreadable', 'malformed');
	const signature = base64urlDecode(sigPart);
	if (signature.length !== 64) throw new LicenseError('the key signature has the wrong length', 'malformed');
	return { segment, payload, signature };
}

/** Lowercased GitHub owner, or null. */
function normalizeOwner(owner) {
	if (typeof owner !== 'string') return null;
	const o = owner.trim().toLowerCase();
	return o || null;
}

/**
 * Verify a key completely and offline.
 *
 * @param {string} key
 * @param {object} [opts]
 * @param {string|null} [opts.owner]  GitHub owner of the repo being scanned (null = unknown)
 * @param {number} [opts.now]         ms since epoch (default Date.now())
 * @param {boolean} [opts.ignoreExpiry]  verify signature/org only (used before a refresh)
 * @returns {{valid: boolean, code: string, reason: string|null, warnings: string[],
 *            payload: object|null, plan: string|null, org: string|null, exp: number|null,
 *            daysLeft: number|null, signatureValid: boolean}}
 */
function verifyLicenseKey(key, opts = {}) {
	const now = Math.floor((opts.now == null ? Date.now() : opts.now) / 1000);
	const res = { valid: false, code: 'malformed', reason: null, warnings: [], payload: null, plan: null, org: null, exp: null, daysLeft: null, signatureValid: false };
	let parsed;
	try {
		parsed = parseLicenseKey(key);
	} catch (e) {
		res.reason = `invalid license key: ${e.message}`;
		return res;
	}
	const { segment, payload, signature } = parsed;
	res.payload = payload;

	const pub = typeof payload.kid === 'string' ? publicKeyFor(payload.kid) : null;
	if (!pub) {
		res.code = 'unknown_kid';
		res.reason = `invalid license key: unknown signing key "${String(payload.kid)}" (update marmoui: npx marmoui@latest)`;
		return res;
	}
	let ok = false;
	try {
		ok = crypto.verify(null, Buffer.from(segment, 'ascii'), pub, signature);
	} catch {
		ok = false;
	}
	if (!ok) {
		res.code = 'bad_signature';
		res.reason = 'invalid license key: signature check failed (the key was altered or mistyped)';
		return res;
	}
	res.signatureValid = true;

	if (payload.v !== PAYLOAD_VERSION) {
		res.code = 'bad_version';
		res.reason = `invalid license key: unsupported key version ${JSON.stringify(payload.v)} (update marmoui: npx marmoui@latest)`;
		return res;
	}
	if (!PLANS.includes(payload.plan)) {
		res.code = 'bad_plan';
		res.reason = `invalid license key: unknown plan ${JSON.stringify(payload.plan)}`;
		return res;
	}
	const exp = payload.exp === null ? null : Number.isFinite(payload.exp) ? payload.exp : undefined;
	if (exp === undefined || typeof payload.org !== 'string' || !payload.org) {
		res.code = 'bad_payload';
		res.reason = 'invalid license key: missing expiry or org';
		return res;
	}
	res.plan = payload.plan;
	res.org = payload.org;
	res.exp = exp;
	res.daysLeft = exp === null ? null : Math.floor((exp - now) / DAY);

	if (!opts.ignoreExpiry && exp !== null && exp <= now) {
		res.code = 'expired';
		res.reason = `license expired on ${isoDate(exp)}`;
		return res;
	}

	const keyOrg = normalizeOwner(payload.org);
	if (keyOrg !== '*') {
		const owner = normalizeOwner(opts.owner);
		if (!owner) {
			res.warnings.push(`could not determine this repo's GitHub owner; the license is for "${payload.org}"`);
		} else if (owner !== keyOrg) {
			res.code = 'wrong_org';
			res.reason = `license is for GitHub owner "${payload.org}", but this repo belongs to "${owner}"`;
			return res;
		}
	}
	res.valid = true;
	res.code = 'ok';
	return res;
}

function isoDate(unixSeconds) {
	return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* GitHub owner detection                                              */
/* ------------------------------------------------------------------ */

/**
 * Owner from a git remote URL on github.com:
 *   git@github.com:owner/repo.git · https://github.com/owner/repo ·
 *   ssh://git@github.com/owner/repo · https://user@github.com/owner/repo
 * @returns {string|null} lowercased owner
 */
function ownerFromRemoteUrl(url) {
	if (typeof url !== 'string') return null;
	const m = /github\.com[:/]+([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/[^/\s]+/i.exec(url.trim());
	return m ? m[1].toLowerCase() : null;
}

/** Locate the git directory for `start` (walks up; supports `.git` files of worktrees). */
function findGitDir(start) {
	let dir = path.resolve(start);
	for (;;) {
		const dotGit = path.join(dir, '.git');
		try {
			const st = fs.statSync(dotGit);
			if (st.isDirectory()) return dotGit;
			if (st.isFile()) {
				const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'));
				if (m) {
					const gitdir = path.resolve(dir, m[1].trim());
					// Worktrees keep `config` in the common dir.
					try {
						const common = fs.readFileSync(path.join(gitdir, 'commondir'), 'utf8').trim();
						return path.resolve(gitdir, common);
					} catch {
						return gitdir;
					}
				}
			}
		} catch {
			/* keep walking */
		}
		const parent = path.dirname(dir);
		if (parent === dir) return null;
		dir = parent;
	}
}

/**
 * GitHub owner of the repo at `root`, from `remote "origin"` in .git/config.
 * Reads the file directly (no git binary, no child process).
 * @returns {string|null}
 */
function ownerFromGit(root) {
	const gitDir = findGitDir(root);
	if (!gitDir) return null;
	let text;
	try {
		text = fs.readFileSync(path.join(gitDir, 'config'), 'utf8');
	} catch {
		return null;
	}
	let inOrigin = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		const section = /^\[\s*([^\]\s]+)(?:\s+"([^"]*)")?\s*\]$/.exec(line);
		if (section) {
			inOrigin = section[1].toLowerCase() === 'remote' && section[2] === 'origin';
			continue;
		}
		if (!inOrigin) continue;
		const kv = /^url\s*=\s*(.+)$/i.exec(line);
		if (kv) return ownerFromRemoteUrl(kv[1]);
	}
	return null;
}

/**
 * The owner to check a key against: GITHUB_REPOSITORY_OWNER in GitHub
 * Actions, otherwise the origin remote of the repo at `root`.
 */
function resolveOwner({ root, env = process.env } = {}) {
	if (env.GITHUB_REPOSITORY_OWNER) return normalizeOwner(env.GITHUB_REPOSITORY_OWNER);
	return ownerFromGit(root || process.cwd());
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

/** ~/.config/marmoui (respects XDG_CONFIG_HOME). */
function configDir(env = process.env) {
	const base = env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : path.join(env.HOME || os.homedir(), '.config');
	return path.join(base, 'marmoui');
}

function userLicensePath(env = process.env) {
	return path.join(configDir(env), 'license');
}

function projectLicensePath(root) {
	return path.join(path.resolve(root || process.cwd()), '.marmo', 'license');
}

function readKeyFile(file) {
	try {
		const text = fs.readFileSync(file, 'utf8').trim();
		return text || null;
	} catch {
		return null;
	}
}

/** Write a key file readable only by the current user (mode 600). */
function writeKeyFile(file, key) {
	fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
	fs.writeFileSync(file, `${key.trim()}\n`, { mode: 0o600 });
	try {
		fs.chmodSync(file, 0o600); // the mode option is ignored when the file already exists
	} catch {
		/* best effort (e.g. Windows) */
	}
}

/**
 * Find a key. Order: --license flag, MARMO_LICENSE, <root>/.marmo/license,
 * ~/.config/marmoui/license.
 * @returns {{key: string, source: "flag"|"env"|"project"|"user", file: string|null} | null}
 */
function findLicense({ flagValue, env = process.env, root } = {}) {
	if (typeof flagValue === 'string' && flagValue.trim()) return { key: flagValue.trim(), source: 'flag', file: null };
	if (env.MARMO_LICENSE && env.MARMO_LICENSE.trim()) return { key: env.MARMO_LICENSE.trim(), source: 'env', file: null };
	const proj = projectLicensePath(root);
	const pk = readKeyFile(proj);
	if (pk) return { key: pk, source: 'project', file: proj };
	const user = userLicensePath(env);
	const uk = readKeyFile(user);
	if (uk) return { key: uk, source: 'user', file: user };
	return null;
}

const SOURCE_LABEL = {
	flag: '--license flag',
	env: 'MARMO_LICENSE environment variable',
	project: '.marmo/license',
	user: '~/.config/marmoui/license',
};

/* ------------------------------------------------------------------ */
/* Refresh                                                             */
/* ------------------------------------------------------------------ */

function apiBase(env = process.env) {
	// Overridable for staging. A different endpoint cannot forge keys: every
	// returned key is verified against the embedded public keys before use.
	const v = env.MARMO_API_URL;
	return v && /^https?:\/\//.test(v) ? v.replace(/\/+$/, '') : DEFAULT_API_BASE;
}

/**
 * POST /v1/refresh {key}. Never throws.
 * @returns {Promise<{ok: true, key: string, plan, org, exp} | {ok: false, status: number|null, error: string, network: boolean}>}
 */
async function refreshLicense(key, { env = process.env, fetchImpl, timeoutMs = REFRESH_TIMEOUT_MS } = {}) {
	const doFetch = fetchImpl || globalThis.fetch;
	if (typeof doFetch !== 'function') return { ok: false, status: null, error: 'fetch is not available in this Node version', network: true };
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), timeoutMs);
	try {
		const res = await doFetch(`${apiBase(env)}/v1/refresh`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json' },
			body: JSON.stringify({ key }),
			signal: ctrl.signal,
		});
		let body = null;
		try {
			body = await res.json();
		} catch {
			body = null;
		}
		if (res.status === 200 && body && typeof body.key === 'string') {
			return { ok: true, key: body.key, plan: body.plan, org: body.org, exp: body.exp ?? null };
		}
		const error = body && typeof body.error === 'string' ? body.error : `HTTP ${res.status}`;
		return { ok: false, status: res.status, error, network: false };
	} catch (e) {
		const error = e && e.name === 'AbortError' ? `timed out after ${Math.round(timeoutMs / 1000)}s` : (e && e.message) || String(e);
		return { ok: false, status: null, error, network: true };
	} finally {
		clearTimeout(timer);
	}
}

/* ------------------------------------------------------------------ */
/* requireLicense: what the pro module calls                           */
/* ------------------------------------------------------------------ */

let autoRefreshAttempted = false;

/**
 * Find and verify the license for a run, auto-refreshing once when it is
 * close to (or past) expiry.
 *
 * @param {object} [opts]
 * @param {string} [opts.root]          project root (owner + .marmo/license)
 * @param {string} [opts.flagValue]     --license / --license-key value
 * @param {object} [opts.env]
 * @param {number} [opts.now]
 * @param {boolean} [opts.autoRefresh=true]
 * @param {Function} [opts.fetchImpl]
 * @returns {Promise<{status: "none"|"invalid"|"valid", source: string|null, verification: object|null,
 *   key: string|null, notices: string[], reason: string|null}>}
 */
async function requireLicense(opts = {}) {
	const env = opts.env || process.env;
	const root = opts.root || process.cwd();
	const found = findLicense({ flagValue: opts.flagValue, env, root });
	if (!found) return { status: 'none', source: null, verification: null, key: null, notices: [], reason: 'no Marmo license found' };

	const owner = resolveOwner({ root, env });
	let key = found.key;
	let v = verifyLicenseKey(key, { owner, now: opts.now });
	const notices = [];

	// Auto-refresh: only for a correctly signed key, close to or past expiry,
	// at most once per process, never with MARMO_OFFLINE=1.
	const nearExpiry = v.signatureValid && v.exp !== null && v.daysLeft !== null && v.daysLeft < REFRESH_WINDOW_DAYS && (v.valid || v.code === 'expired');
	if (nearExpiry && opts.autoRefresh !== false && env.MARMO_OFFLINE !== '1' && !autoRefreshAttempted) {
		autoRefreshAttempted = true;
		const r = await refreshLicense(key, { env, fetchImpl: opts.fetchImpl });
		if (r.ok) {
			const nv = verifyLicenseKey(r.key, { owner, now: opts.now });
			if (nv.valid) {
				key = r.key;
				v = nv;
				if (found.source === 'project' || found.source === 'user') {
					persistRefreshedKey(r.key, { env, root });
					notices.push(`Marmo license renewed (valid until ${v.exp === null ? 'no expiry' : isoDate(v.exp)}).`);
				} else {
					notices.push(`Renewed Marmo key available: update your ${found.source === 'env' ? 'MARMO_LICENSE secret' : 'license value'} (run "npx marmoui license refresh" locally to get it). Using the renewed key for this run.`);
				}
			}
		} else if (r.network) {
			notices.push(`Could not reach ${apiBase(env)} to renew the license (${r.error}); continuing with the current key.`);
		} else if (v.valid) {
			notices.push(`License renewal declined (${r.error}). The key stops working on ${isoDate(v.exp)}.`);
		}
	}

	if (!v.valid) return { status: 'invalid', source: found.source, verification: v, key, notices, reason: v.reason };
	for (const w of v.warnings) notices.push(`Marmo license: ${w}.`);
	if (v.daysLeft !== null && v.daysLeft < REFRESH_WINDOW_DAYS) notices.push(`Marmo license expires in ${Math.max(v.daysLeft, 0)} day(s); run "npx marmoui license refresh".`);
	return { status: 'valid', source: found.source, verification: v, key, notices, reason: null };
}

/** Store a refreshed key in ~/.config/marmoui/license and in .marmo/license if that exists. */
function persistRefreshedKey(key, { env = process.env, root } = {}) {
	const written = [];
	try {
		writeKeyFile(userLicensePath(env), key);
		written.push(userLicensePath(env));
	} catch {
		/* read-only home: the key still works for this run */
	}
	const proj = projectLicensePath(root);
	if (fs.existsSync(proj)) {
		try {
			writeKeyFile(proj, key);
			written.push(proj);
		} catch {
			/* ignore */
		}
	}
	return written;
}

/* ------------------------------------------------------------------ */
/* `marmoui license …` command                                         */
/* ------------------------------------------------------------------ */

const HELP = `
marmoui license — manage your Marmo Pro / Team license key

Usage:
  npx marmoui license activate <key> [--project]
        verify the key and store it in ~/.config/marmoui/license (mode 600);
        --project also writes .marmo/license (add it to .gitignore)
  npx marmoui license status       plan, GitHub owner, expiry and where the key came from
  npx marmoui license refresh      fetch a renewed key from api.marmoui.com and store it
  npx marmoui license deactivate [--project]
        delete the stored key (--project also deletes .marmo/license)

Key lookup order: --license <key> flag, MARMO_LICENSE, .marmo/license,
~/.config/marmoui/license. Verification is offline. Without a key nothing is
sent anywhere.
Buy or manage a plan: ${PRICING_URL}
`;

function describe(v) {
	const exp = v.exp === null ? 'never (lifetime)' : `${isoDate(v.exp)} (${v.daysLeft >= 0 ? `${v.daysLeft} day(s) left` : `${-v.daysLeft} day(s) ago`})`;
	return [`  Plan:     ${v.plan}`, `  Owner:    ${v.org}`, `  Expires:  ${exp}`];
}

/**
 * Run `marmoui license <sub> …`.
 * @param {string[]} argv arguments after "license"
 * @param {{cwd?: string, env?: object, stdout?, stderr?, fetchImpl?: Function, now?: number}} [io]
 * @returns {Promise<number>} exit code
 */
async function runLicenseCommand(argv, io = {}) {
	const cwd = io.cwd || process.cwd();
	const env = io.env || process.env;
	const out = s => (io.stdout || process.stdout).write(`${s}\n`);
	const err = s => (io.stderr || process.stderr).write(`${s}\n`);
	const positional = argv.filter(a => !a.startsWith('-'));
	const has = f => argv.includes(f);
	const sub = positional[0];
	const owner = resolveOwner({ root: cwd, env });

	if (!sub || has('--help') || has('-h')) {
		out(HELP);
		return 0;
	}

	if (sub === 'activate') {
		const key = positional[1];
		if (!key) {
			err('marmoui license activate: pass the key, e.g. npx marmoui license activate MARMO-…');
			return 1;
		}
		// Activation stores the key for every repo, so a different owner here is a warning, not a refusal.
		const v = verifyLicenseKey(key, { owner: null, now: io.now });
		if (!v.valid) {
			err(`marmoui license: ${v.reason}`);
			return 1;
		}
		const userFile = userLicensePath(env);
		writeKeyFile(userFile, key);
		out(`Marmo ${v.plan} license activated.`);
		for (const l of describe(v)) out(l);
		out(`  Stored:   ${userFile}`);
		if (has('--project')) {
			const pf = projectLicensePath(cwd);
			writeKeyFile(pf, key);
			out(`  Stored:   ${pf}`);
			if (!isGitIgnored(cwd, '.marmo/license')) out('  Reminder: add ".marmo/license" to .gitignore. Do not commit license keys.');
		}
		const keyOrg = normalizeOwner(v.org);
		if (keyOrg !== '*' && owner && owner !== keyOrg) out(`  Note:     this repo belongs to "${owner}"; Pro features apply only to repos owned by "${v.org}".`);
		return 0;
	}

	if (sub === 'status') {
		const found = findLicense({ flagValue: flagValue(argv), env, root: cwd });
		if (!found) {
			out('No Marmo license found: drift runs the free rules (no account, no network).');
			out(`Pro adds the baseline ratchet, your own rules and component map, and the PR comment: ${PRICING_URL}`);
			return 0;
		}
		const v = verifyLicenseKey(found.key, { owner, now: io.now });
		out(v.valid ? `Marmo ${v.plan} license: valid` : `Marmo license: not active (${v.reason})`);
		if (v.plan) for (const l of describe(v)) out(l);
		out(`  Source:   ${SOURCE_LABEL[found.source]}${found.file ? ` (${found.file})` : ''}`);
		out(`  Repo:     ${owner ? `GitHub owner "${owner}"` : 'GitHub owner unknown (no github.com origin remote)'}`);
		for (const w of v.warnings) out(`  Warning:  ${w}`);
		if (v.valid && v.daysLeft !== null && v.daysLeft < REFRESH_WINDOW_DAYS) out('  Run "npx marmoui license refresh" to renew.');
		return v.valid ? 0 : 1;
	}

	if (sub === 'refresh') {
		const found = findLicense({ flagValue: flagValue(argv), env, root: cwd });
		if (!found) {
			err('marmoui license refresh: no license found. Activate one first: npx marmoui license activate <key>');
			return 1;
		}
		const cur = verifyLicenseKey(found.key, { owner: null, now: io.now, ignoreExpiry: true });
		if (!cur.signatureValid) {
			err(`marmoui license: ${cur.reason}`);
			return 1;
		}
		if (cur.plan === 'lifetime' && cur.exp === null) {
			out('Lifetime keys never expire; nothing to refresh.');
			return 0;
		}
		const r = await refreshLicense(found.key, { env, fetchImpl: io.fetchImpl });
		if (!r.ok) {
			err(`marmoui license refresh: ${r.error}${r.status === 403 ? ` (subscription not active: ${PRICING_URL})` : ''}`);
			return 1;
		}
		const nv = verifyLicenseKey(r.key, { owner: null, now: io.now });
		if (!nv.valid) {
			err(`marmoui license refresh: the server returned a key that does not verify (${nv.reason})`);
			return 1;
		}
		const written = persistRefreshedKey(r.key, { env, root: cwd });
		out(`Marmo ${nv.plan} license renewed.`);
		for (const l of describe(nv)) out(l);
		for (const f of written) out(`  Stored:   ${f}`);
		if (found.source === 'env' || found.source === 'flag') out('  Update your MARMO_LICENSE secret (CI) with the new key from the stored file.');
		return 0;
	}

	if (sub === 'deactivate') {
		const removed = [];
		const targets = [userLicensePath(env)];
		if (has('--project')) targets.push(projectLicensePath(cwd));
		for (const f of targets) {
			try {
				fs.unlinkSync(f);
				removed.push(f);
			} catch {
				/* not present */
			}
		}
		if (removed.length) for (const f of removed) out(`Removed ${f}`);
		else out('No stored license to remove.');
		if (!has('--project') && fs.existsSync(projectLicensePath(cwd))) out('Note: .marmo/license still exists here; use --project to remove it.');
		if (env.MARMO_LICENSE) out('Note: MARMO_LICENSE is still set in this environment.');
		return 0;
	}

	err(`marmoui license: unknown subcommand "${sub}"\n${HELP}`);
	return 1;
}

/** --license <key> / --license=<key> / --license-key … */
function flagValue(argv) {
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const m = /^--license(?:-key)?=(.+)$/.exec(a);
		if (m) return m[1];
		if ((a === '--license' || a === '--license-key') && argv[i + 1] && !argv[i + 1].startsWith('-')) return argv[i + 1];
	}
	return undefined;
}

/** Cheap check of the root .gitignore for a path (exact / directory / glob prefix). */
function isGitIgnored(root, rel) {
	let text;
	try {
		text = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
	} catch {
		return false;
	}
	const lines = text.split(/\r?\n/).map(l => l.trim().replace(/^\//, '').replace(/\/$/, ''));
	return lines.some(l => l && !l.startsWith('#') && (rel === l || rel.startsWith(`${l}/`) || l === '.marmo/*' || l === '**/.marmo'));
}

module.exports = {
	KEY_PREFIX,
	PLANS,
	PRICING_URL,
	PRODUCTION_KEYS,
	REFRESH_WINDOW_DAYS,
	LicenseError,
	parseLicenseKey,
	verifyLicenseKey,
	base64urlEncode,
	base64urlDecode,
	ownerFromRemoteUrl,
	ownerFromGit,
	resolveOwner,
	configDir,
	userLicensePath,
	projectLicensePath,
	findLicense,
	writeKeyFile,
	refreshLicense,
	requireLicense,
	runLicenseCommand,
	HELP,
	_setKeysForTest,
};
