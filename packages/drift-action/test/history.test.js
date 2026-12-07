'use strict';
/**
 * Drift history (Pro) and report-unused-ignores in the Action.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lib = require('../src/lib.js');
const history = require('../src/history.js');
const { run } = require('../src/main.js');
const { createFetchMock } = require('./helpers/fetch-mock.js');
const { makeRepo, runnerEnv, readOutputs, git } = require('./helpers/runner.js');
const { PUBLIC_PEM, key } = require('./helpers/keys.js');

const license = lib.license();
const realFetch = globalThis.fetch;

test.beforeEach(() => license._setKeysForTest({ k1: PUBLIC_PEM }));
test.afterEach(() => {
	globalThis.fetch = realFetch;
	license._setKeysForTest(null);
});

const CLEAN = 'export function Clean() {\n  return <div className="bg-primary p-4">ok</div>;\n}\n';
const NEW_HEX =
	'export function Fresh() {\n  return <div className="bg-[#abcdef] p-[13px]">new</div>;\n}\n';
const STALE_IGNORE = `// marmo-drift-ignore-next-line\n${CLEAN}`;

async function act(env, routes = []) {
	const mock = createFetchMock(routes);
	globalThis.fetch = mock.fetch;
	let stdout = '';
	const code = await run({ env, write: s => (stdout += s) });
	return {
		code,
		stdout,
		outputs: readOutputs(env.GITHUB_OUTPUT),
		summary: fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
		calls: mock.calls,
	};
}

/** Routes for the sticky comment (no existing comment). */
const COMMENT_ROUTES = [
	{ match: /^GET .*\/issues\/7\/comments/, status: 200, body: [] },
	{ match: /^POST .*\/issues\/7\/comments$/, status: 201, body: { id: 1 } },
];

/* ---------------- history ---------------- */

test('history: resolveHistoryPath defaults to RUNNER_TEMP, resolves relative paths, "none" disables', () => {
	const env = { RUNNER_TEMP: '/runner/tmp' };
	assert.equal(history.resolveHistoryPath('', env, '/ws'), path.join('/runner/tmp', 'marmo-drift-history.json'));
	assert.equal(history.resolveHistoryPath('out/h.json', env, '/ws'), path.resolve('/ws', 'out/h.json'));
	assert.equal(history.resolveHistoryPath('none', env, '/ws'), null);
	assert.equal(history.resolveHistoryPath('OFF', env, '/ws'), null);
});

test('history: Pro PR run writes an entry with head sha, commit date, score and counts', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN }, head: { 'src/fresh.tsx': NEW_HEX } });
	const { env } = runnerEnv(repo, {
		inputs: { 'license-key': key(), 'fail-on': 'none' },
		extraEnv: { GITHUB_HEAD_REF: 'feature' },
	});
	const r = await act(env, COMMENT_ROUTES);
	assert.equal(r.code, 0);
	const file = path.join(repo.tmp, 'marmo-drift-history.json');
	assert.equal(r.outputs['history-file'], file);
	const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
	assert.equal(doc.version, 1);
	assert.equal(doc.entries.length, 1);
	const e = doc.entries[0];
	assert.equal(e.sha, repo.headSha);
	assert.equal(e.ref, 'refs/heads/feature');
	assert.equal(e.pr, 7);
	assert.equal(e.event, 'pull_request');
	assert.equal(e.runId, '1001');
	const committed = git(repo.dir, 'show', '-s', '--format=%cI', repo.headSha);
	assert.equal(e.date, new Date(committed).toISOString(), 'date comes from the head commit');
	assert.equal(e.score, Number(r.outputs.score));
	assert.deepEqual(e.counts, { error: 1, warn: 1, info: 0, total: 2, baselined: 0 });
	assert.equal(e.newFindings, 2);
	assert.deepEqual(e.byRule, { 'color/hex': 1, 'spacing/arbitrary-px': 1 });
	assert.equal(e.filesScanned, 1);
	assert.match(r.stdout, /history entry written/);
});

test('history: an existing file is appended to; a re-run of the same sha replaces its entry', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN } });
	const file = path.join(repo.tmp, 'out', 'history.json');
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const old = { sha: 'a'.repeat(40), ref: 'refs/heads/main', date: '2026-01-01T00:00:00.000Z', score: 80 };
	fs.writeFileSync(file, JSON.stringify({ version: 1, entries: [old] }));
	const { env } = runnerEnv(repo, {
		eventName: 'push',
		inputs: { 'license-key': key(), 'history-file': file },
	});
	const first = await act(env);
	assert.equal(first.code, 0);
	assert.equal(first.outputs['history-file'], file);
	let doc = JSON.parse(fs.readFileSync(file, 'utf8'));
	assert.deepEqual(
		doc.entries.map(e => [e.sha, e.ref]),
		[
			[old.sha, 'refs/heads/main'],
			[repo.headSha, 'refs/heads/main'],
		]
	);
	assert.equal(doc.entries[1].score, 100);
	assert.equal(doc.entries[1].pr, null);

	fs.writeFileSync(env.GITHUB_OUTPUT, '');
	await act(env);
	doc = JSON.parse(fs.readFileSync(file, 'utf8'));
	assert.equal(doc.entries.length, 2, 're-run replaces the entry for the same sha and ref');
});

test('history: unreadable existing file is replaced; history-file none writes nothing', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN } });
	const file = path.join(repo.tmp, 'marmo-drift-history.json');
	fs.writeFileSync(file, 'not json');
	const { env } = runnerEnv(repo, { eventName: 'push', inputs: { 'license-key': key() } });
	await act(env);
	assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).entries.length, 1);

	fs.rmSync(file);
	const off = runnerEnv(repo, { eventName: 'push', inputs: { 'license-key': key(), 'history-file': 'none' } });
	const r = await act(off.env);
	assert.equal(r.outputs['history-file'], '');
	assert.ok(!fs.existsSync(file));
});

test('history: free runs write no history; an explicit history-file gets the Pro notice', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN } });
	const { env } = runnerEnv(repo, { eventName: 'push' });
	const r = await act(env);
	assert.equal(r.outputs['history-file'], '');
	assert.ok(!fs.existsSync(path.join(repo.tmp, 'marmo-drift-history.json')));
	assert.doesNotMatch(r.stdout, /history-file\) needs Marmo Pro/);

	const asked = runnerEnv(repo, { eventName: 'push', inputs: { 'history-file': 'h.json' } });
	const r2 = await act(asked.env);
	assert.match(r2.stdout, /::notice::Drift history \(history-file\) needs Marmo Pro/);
	assert.ok(!fs.existsSync(path.join(repo.dir, 'h.json')));
});

test('history: entry date falls back to the event head commit, then to now', () => {
	const result = { score: 90, filesScanned: 1, findings: [{ rule: 'color/hex', severity: 'error', baseline: true }] };
	const env = { GITHUB_SHA: 'f'.repeat(40), GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'push' };
	const fromEvent = history.historyEntry({
		result,
		pr: null,
		env,
		event: { head_commit: { timestamp: '2026-11-30T10:00:00+01:00' } },
		workspace: '/nonexistent',
		scope: 'repository',
	});
	assert.equal(fromEvent.date, '2026-11-30T09:00:00.000Z');
	assert.deepEqual(fromEvent.counts, { error: 1, warn: 0, info: 0, total: 1, baselined: 1 });
	assert.equal(fromEvent.newFindings, 0);
	const fromNow = history.historyEntry({ result, pr: null, env, event: {}, workspace: '/nonexistent', scope: 'repository', now: Date.UTC(2026, 11, 7) });
	assert.equal(fromNow.date, '2026-12-07T00:00:00.000Z');
});

/* ---------------- report-unused-ignores ---------------- */

test('report-unused-ignores: Pro input reports stale ignore comments as warnings', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN }, head: { 'src/clean.tsx': STALE_IGNORE } });
	const { env } = runnerEnv(repo, {
		inputs: { 'license-key': key(), 'report-unused-ignores': 'true', comment: 'false' },
	});
	const r = await act(env);
	assert.equal(r.code, 0, 'fail-on error is not triggered by a warning');
	assert.equal(r.outputs.findings, '1');
	assert.match(
		r.stdout,
		/^::warning file=src\/clean\.tsx,line=1,col=4,title=Marmo drift%3A meta\/unused-ignore::Unused `marmo-drift-ignore-next-line`/m
	);
	// Without the input (and no config key) nothing is reported.
	const plain = runnerEnv(repo, { inputs: { 'license-key': key(), comment: 'false' } });
	const r2 = await act(plain.env);
	assert.equal(r2.outputs.findings, '0');
});

test('report-unused-ignores: config key works in Pro; free runs get the Pro notice', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'marmo.drift.json': JSON.stringify({ reportUnusedIgnores: true }) },
		head: { 'src/clean.tsx': STALE_IGNORE },
	});
	const proRun = await act(runnerEnv(repo, { inputs: { 'license-key': key(), comment: 'false', 'fail-on': 'warn' } }).env);
	assert.equal(proRun.code, 1, 'fail-on warn gates on unused ignores');
	assert.equal(proRun.outputs.findings, '1');

	const free = await act(runnerEnv(repo, { inputs: { 'fail-on': 'warn' } }).env);
	assert.equal(free.code, 0);
	assert.equal(free.outputs.findings, '0');
	assert.match(free.stdout, /::notice::Reporting unused ignore comments \(report-unused-ignores\) needs Marmo Pro/);
});
