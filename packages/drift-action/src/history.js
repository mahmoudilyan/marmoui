'use strict';
/**
 * Drift history (Pro): one JSON entry per run, written to a file the workflow
 * uploads as an artifact (actions/upload-artifact). Nothing is committed to
 * the repository and nothing is sent anywhere.
 *
 * File format (`marmo-drift-history.json`):
 *   {
 *     "version": 1,
 *     "entries": [
 *       { "sha", "ref", "pr", "event", "date", "score", "scope", "filesScanned",
 *         "counts": {"error", "warn", "info", "total", "baselined"},
 *         "newFindings", "byRule", "runId" }
 *     ]
 *   }
 *
 * When the file already exists (e.g. the previous artifact was downloaded to
 * the same path), the entry is appended; an entry for the same sha and ref is
 * replaced (re-runs). At most MAX_ENTRIES entries are kept, newest last.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const HISTORY_FILE_NAME = 'marmo-drift-history.json';
const HISTORY_VERSION = 1;
const MAX_ENTRIES = 1000;
const OFF = ['none', 'false', 'off'];

/**
 * Absolute history path for the `history-file` input, or null when disabled.
 * Empty → ${RUNNER_TEMP}/marmo-drift-history.json; relative → workspace-relative.
 */
function resolveHistoryPath(input, env, workspace) {
	const v = String(input || '').trim();
	if (OFF.includes(v.toLowerCase())) return null;
	if (!v) return path.join(env.RUNNER_TEMP || os.tmpdir(), HISTORY_FILE_NAME);
	return path.resolve(workspace, v);
}

/** ISO committer date of `sha` from local git, or null. */
function commitDate(cwd, sha) {
	if (!/^[0-9a-f]{7,64}$/i.test(String(sha || ''))) return null;
	try {
		const out = execFileSync('git', ['show', '-s', '--format=%cI', sha, '--'], {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		}).trim();
		return out && !Number.isNaN(Date.parse(out)) ? new Date(out).toISOString() : null;
	} catch {
		return null;
	}
}

/**
 * Build one history entry.
 * @param {object} o
 * @param {object} o.result     ScanResult after pro post-processing
 * @param {object|null} o.pr    pullRequestContext()
 * @param {object} o.env
 * @param {object} o.event      event payload
 * @param {string} o.workspace
 * @param {string} o.scope      human scope label ("3 changed file(s) in PR #7", "repository")
 * @param {number} [o.now]      ms since epoch, last-resort date (tests)
 */
function historyEntry({ result, pr, env, event, workspace, scope, now }) {
	const sha = (pr && pr.headSha) || env.GITHUB_SHA || null;
	const counts = { error: 0, warn: 0, info: 0, total: 0, baselined: 0 };
	const byRule = {};
	let newFindings = 0;
	for (const f of result.findings || []) {
		counts.total++;
		if (f.severity === 'error' || f.severity === 'warn' || f.severity === 'info') counts[f.severity]++;
		if (f.baseline) counts.baselined++;
		else newFindings++;
		byRule[f.rule] = (byRule[f.rule] || 0) + 1;
	}
	const headCommit = event && event.head_commit && event.head_commit.timestamp;
	const date =
		commitDate(workspace, sha) ||
		(headCommit && !Number.isNaN(Date.parse(headCommit)) ? new Date(headCommit).toISOString() : null) ||
		new Date(now || Date.now()).toISOString();
	return {
		sha,
		ref: env.GITHUB_HEAD_REF ? `refs/heads/${env.GITHUB_HEAD_REF}` : env.GITHUB_REF || null,
		pr: (pr && pr.number) || null,
		event: env.GITHUB_EVENT_NAME || null,
		date,
		score: result.score,
		scope,
		filesScanned: result.filesScanned,
		counts,
		newFindings,
		byRule,
		runId: env.GITHUB_RUN_ID || null,
	};
}

/** Read an existing history file; returns its entries, or [] when missing or unreadable. */
function readHistory(file) {
	try {
		const data = JSON.parse(fs.readFileSync(file, 'utf8'));
		if (data && data.version === HISTORY_VERSION && Array.isArray(data.entries))
			return data.entries.filter(e => e && typeof e === 'object');
	} catch {
		/* missing or not ours */
	}
	return [];
}

/**
 * Append `entry` to the history file (creating it), replacing an entry for the
 * same sha and ref. Returns the document written.
 */
function writeHistory(file, entry) {
	const entries = readHistory(file).filter(e => !(e.sha === entry.sha && e.ref === entry.ref));
	entries.push(entry);
	const doc = { version: HISTORY_VERSION, entries: entries.slice(-MAX_ENTRIES) };
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
	return doc;
}

module.exports = {
	HISTORY_FILE_NAME,
	HISTORY_VERSION,
	MAX_ENTRIES,
	resolveHistoryPath,
	commitDate,
	historyEntry,
	readHistory,
	writeHistory,
};
