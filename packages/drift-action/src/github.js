'use strict';
/**
 * Minimal GitHub Actions toolkit (no @actions/* dependency).
 *
 *   - inputs:      INPUT_<NAME> environment variables (name upper-cased, spaces → "_")
 *   - outputs:     appended to the $GITHUB_OUTPUT file (heredoc syntax)
 *   - summary:     appended to the $GITHUB_STEP_SUMMARY file
 *   - commands:    "::error file=…,line=…::message" workflow commands on stdout
 *   - REST API:    fetch() against $GITHUB_API_URL with the job token
 *   - PR files:    `git diff base...head`, falling back to the pulls/files API
 *
 * Workflow command reference:
 * https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/workflow-commands-for-github-actions
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const USER_AGENT = 'marmo-drift-action';
const API_VERSION = '2022-11-28';

/* ------------------------------------------------------------------ */
/* Inputs                                                              */
/* ------------------------------------------------------------------ */

/** Raw input value as the runner exposes it ("" when unset). */
function getInput(name, env = process.env) {
	const key = `INPUT_${name.replace(/ /g, '_').toUpperCase()}`;
	const v = env[key];
	return typeof v === 'string' ? v.trim() : '';
}

/**
 * YAML 1.2 core-schema booleans, like @actions/core. Empty → `fallback`.
 * Anything else → `fallback` plus a warning from the caller (returns null).
 */
function parseBoolean(value, fallback) {
	if (value === '') return fallback;
	if (['true', 'True', 'TRUE'].includes(value)) return true;
	if (['false', 'False', 'FALSE'].includes(value)) return false;
	return null;
}

/** Split a multi-line or comma-separated input into trimmed, non-empty items. */
function parseList(value) {
	return String(value || '')
		.split(/[\n,]/)
		.map(s => s.trim())
		.filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Workflow commands                                                   */
/* ------------------------------------------------------------------ */

/** Escape a command message (the part after "::"). */
function escapeData(s) {
	return String(s ?? '')
		.replace(/%/g, '%25')
		.replace(/\r/g, '%0D')
		.replace(/\n/g, '%0A');
}

/** Escape a command property value (file=, title=, …). */
function escapeProperty(s) {
	return escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/**
 * Format a workflow command.
 * @param {string} command  error | warning | notice | add-mask | group | endgroup | debug
 * @param {object} [props]  e.g. {file, line, col, title}
 * @param {string} [message]
 */
function formatCommand(command, props = {}, message = '') {
	const parts = Object.entries(props)
		.filter(([, v]) => v !== undefined && v !== null && v !== '')
		.map(([k, v]) => `${k}=${escapeProperty(v)}`);
	return `::${command}${parts.length ? ` ${parts.join(',')}` : ''}::${escapeData(message)}`;
}

/**
 * Logger bound to an output function (process.stdout by default). Every
 * method writes one line.
 */
function createLogger(write = s => process.stdout.write(s)) {
	const line = s => write(`${s}\n`);
	return {
		info: s => line(String(s)),
		debug: s => line(formatCommand('debug', {}, s)),
		notice: (s, props) => line(formatCommand('notice', props, s)),
		warning: (s, props) => line(formatCommand('warning', props, s)),
		error: (s, props) => line(formatCommand('error', props, s)),
		/** Register a secret with the runner so it is redacted from all later log output. */
		mask: secret => {
			if (typeof secret === 'string' && secret.trim()) line(`::add-mask::${secret.trim()}`);
		},
		group: title => line(`::group::${escapeData(title)}`),
		endGroup: () => line('::endgroup::'),
	};
}

/* ------------------------------------------------------------------ */
/* Outputs and job summary                                             */
/* ------------------------------------------------------------------ */

/**
 * Set a step output by appending to $GITHUB_OUTPUT. Uses the multi-line
 * heredoc form with a random delimiter so any value is safe.
 * @returns {boolean} false when GITHUB_OUTPUT is not set (local runs)
 */
function setOutput(name, value, env = process.env) {
	const file = env.GITHUB_OUTPUT;
	if (!file) return false;
	const str = String(value ?? '');
	let delim;
	do delim = `ghadelimiter_${crypto.randomUUID()}`;
	while (str.includes(delim));
	fs.appendFileSync(file, `${name}<<${delim}\n${str}\n${delim}\n`, 'utf8');
	return true;
}

/** Append Markdown to the job summary. @returns {boolean} false when unavailable */
function appendSummary(markdown, env = process.env) {
	const file = env.GITHUB_STEP_SUMMARY;
	if (!file) return false;
	fs.appendFileSync(file, markdown.endsWith('\n') ? markdown : `${markdown}\n`, 'utf8');
	return true;
}

/* ------------------------------------------------------------------ */
/* Event payload                                                       */
/* ------------------------------------------------------------------ */

/** Parsed $GITHUB_EVENT_PATH payload, or {} when missing/unreadable. */
function readEvent(env = process.env) {
	const file = env.GITHUB_EVENT_PATH;
	if (!file) return {};
	try {
		const data = JSON.parse(fs.readFileSync(file, 'utf8'));
		return data && typeof data === 'object' ? data : {};
	} catch {
		return {};
	}
}

const PR_EVENTS = new Set(['pull_request', 'pull_request_target']);

/**
 * Pull-request context of this run, or null when the event is not a PR.
 * @returns {null | {number, baseSha, headSha, baseRepo, headRepo, fork}}
 */
function pullRequestContext(env, event) {
	const pr = event && event.pull_request;
	if (!PR_EVENTS.has(env.GITHUB_EVENT_NAME) || !pr || typeof pr !== 'object') return null;
	const baseRepo =
		(pr.base && pr.base.repo && pr.base.repo.full_name) || env.GITHUB_REPOSITORY || null;
	// head.repo is null when the fork was deleted: treat it as a fork.
	const headRepo = (pr.head && pr.head.repo && pr.head.repo.full_name) || null;
	return {
		number: Number(pr.number || event.number) || null,
		baseSha: (pr.base && pr.base.sha) || null,
		headSha: (pr.head && pr.head.sha) || null,
		baseRepo,
		headRepo,
		fork: !headRepo || !baseRepo || headRepo.toLowerCase() !== baseRepo.toLowerCase(),
	};
}

/* ------------------------------------------------------------------ */
/* REST API                                                            */
/* ------------------------------------------------------------------ */

class ApiError extends Error {
	constructor(message, status) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
	}
}

/**
 * Create a tiny REST client.
 * @param {{token: string, env?: object, fetchImpl?: Function}} opts
 */
function createApi({ token, env = process.env, fetchImpl } = {}) {
	const base = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
	async function request(method, route, body) {
		const doFetch = fetchImpl || globalThis.fetch;
		if (typeof doFetch !== 'function')
			throw new ApiError('fetch is not available in this Node version', null);
		const headers = {
			accept: 'application/vnd.github+json',
			'user-agent': USER_AGENT,
			'x-github-api-version': API_VERSION,
		};
		if (token) headers.authorization = `Bearer ${token}`;
		if (body !== undefined) headers['content-type'] = 'application/json';
		const res = await doFetch(`${base}${route}`, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		let data = null;
		try {
			data = await res.json();
		} catch {
			data = null;
		}
		if (res.status < 200 || res.status >= 300) {
			const msg = data && typeof data.message === 'string' ? data.message : `HTTP ${res.status}`;
			throw new ApiError(`${method} ${route}: ${msg}`, res.status);
		}
		return data;
	}

	/** GET every page of a list endpoint (per_page=100), up to `maxPages`. */
	async function paginate(route, maxPages = 30) {
		const items = [];
		for (let page = 1; page <= maxPages; page++) {
			const sep = route.includes('?') ? '&' : '?';
			const data = await request('GET', `${route}${sep}per_page=100&page=${page}`);
			if (!Array.isArray(data)) break;
			items.push(...data);
			if (data.length < 100) break;
		}
		return items;
	}

	return { request, paginate, base };
}

/* ------------------------------------------------------------------ */
/* Changed files                                                       */
/* ------------------------------------------------------------------ */

/**
 * Files added, copied, modified or renamed between the PR base and head,
 * from local git history. Throws when either commit is missing (shallow clone).
 * @returns {string[]} repo-relative posix paths
 */
function changedFilesFromGit(cwd, baseSha, headSha) {
	// Validate the SHAs so nothing from the payload can be read as a git option.
	for (const sha of [baseSha, headSha])
		if (!/^[0-9a-f]{7,64}$/i.test(String(sha || ''))) throw new Error(`not a commit SHA: ${sha}`);
	// -M: report renames under the new name (the R in ACMR) regardless of user config.
	const out = execFileSync(
		'git',
		[
			'-c',
			'core.quotepath=off',
			'diff',
			'--name-only',
			'-z',
			'-M',
			'--diff-filter=ACMR',
			`${baseSha}...${headSha}`,
			'--',
		],
		{
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			maxBuffer: 64 * 1024 * 1024,
		}
	);
	return out.split('\0').filter(Boolean);
}

/** True when `sha` is a commit in the local repository. */
function hasCommit(cwd, sha) {
	if (!/^[0-9a-f]{7,64}$/i.test(String(sha || ''))) return false;
	try {
		execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd, stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

/**
 * Best-effort shallow fetch of one commit (`git fetch --depth=1 origin <sha>`),
 * for the default actions/checkout clone (fetch-depth 1) where the PR base
 * commit is missing. Uses the credentials actions/checkout persisted. Returns
 * true when the commit is available afterwards. Never throws.
 */
function fetchCommit(cwd, sha) {
	if (!/^[0-9a-f]{40,64}$/i.test(String(sha || ''))) return false;
	try {
		execFileSync('git', ['fetch', '--no-tags', '--quiet', '--depth=1', 'origin', sha], {
			cwd,
			stdio: 'ignore',
			timeout: 60_000,
		});
	} catch {
		return false;
	}
	return hasCommit(cwd, sha);
}

/**
 * A file's contents at a commit (`git show <sha>:<path>`), or null when the
 * path does not exist there (added in the PR) or is not a regular file.
 * Never follows symlinks: a link's blob is only its target text, and links
 * (mode 120000) are skipped.
 */
function fileAtCommit(cwd, sha, rel) {
	try {
		const tree = execFileSync('git', ['ls-tree', '-z', sha, '--', rel], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
		if (!/^100(?:644|755) blob /.test(tree)) return null;
		return execFileSync('git', ['show', `${sha}:${rel}`], {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			maxBuffer: 8 * 1024 * 1024,
		});
	} catch {
		return null;
	}
}

/**
 * Same list through GET /repos/{owner}/{repo}/pulls/{n}/files (max 3000 files).
 * @returns {Promise<string[]>}
 */
async function changedFilesFromApi(api, repo, number) {
	const files = await api.paginate(`/repos/${repo}/pulls/${number}/files`, 30);
	const keep = new Set(['added', 'modified', 'renamed', 'copied', 'changed']);
	return files
		.filter(f => f && typeof f.filename === 'string' && keep.has(f.status))
		.map(f => f.filename);
}

/* ------------------------------------------------------------------ */
/* Sticky comment                                                      */
/* ------------------------------------------------------------------ */

/** Bot identity of the default GITHUB_TOKEN. */
const ACTIONS_BOT_LOGIN = 'github-actions[bot]';

/**
 * Login of the token's identity, used to recognise our own comments.
 * GITHUB_TOKEN (an installation token) cannot call GET /user, so on failure
 * this falls back to github-actions[bot]. A PAT resolves to its user.
 */
async function tokenLogin(api) {
	try {
		const me = await api.request('GET', '/user');
		if (me && typeof me.login === 'string' && me.login) return me.login;
	} catch {
		/* installation token: no /user */
	}
	return ACTIONS_BOT_LOGIN;
}

/**
 * Create or update the single PR comment that contains `marker`.
 *
 * Only a comment written by the token's own identity is reused. Anyone who can
 * comment on the PR can post the hidden marker; patching their comment would
 * put the report under their name (or overwrite a human's text), so such
 * comments are ignored and a new one is created.
 * @returns {Promise<{action: "created"|"updated", id: number}>}
 */
async function upsertStickyComment(api, repo, number, body, marker) {
	const comments = await api.paginate(`/repos/${repo}/issues/${number}/comments`, 50);
	const withMarker = comments.filter(c => c && typeof c.body === 'string' && c.body.includes(marker));
	let existing = null;
	if (withMarker.length) {
		const login = await tokenLogin(api);
		existing = withMarker.find(c => c.user && c.user.login === login && (login !== ACTIONS_BOT_LOGIN || c.user.type === 'Bot')) || null;
	}
	if (existing) {
		await api.request('PATCH', `/repos/${repo}/issues/comments/${existing.id}`, { body });
		return { action: 'updated', id: existing.id };
	}
	const created = await api.request('POST', `/repos/${repo}/issues/${number}/comments`, { body });
	return { action: 'created', id: created && created.id };
}

module.exports = {
	getInput,
	parseBoolean,
	parseList,
	escapeData,
	escapeProperty,
	formatCommand,
	createLogger,
	setOutput,
	appendSummary,
	readEvent,
	pullRequestContext,
	createApi,
	ApiError,
	changedFilesFromGit,
	changedFilesFromApi,
	hasCommit,
	fetchCommit,
	fileAtCommit,
	upsertStickyComment,
	PR_EVENTS,
};
