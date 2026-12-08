'use strict';
/**
 * Marmo Drift Gate action, run in process against a simulated runner:
 * temp git repo (base/head commits), event payload, INPUT_* env,
 * GITHUB_OUTPUT / GITHUB_STEP_SUMMARY files and a mocked global fetch.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lib = require('../src/lib.js');
const gh = require('../src/github.js');
const { run, pathsMatcher } = require('../src/main.js');
const { createFetchMock } = require('./helpers/fetch-mock.js');
const { makeRepo, runnerEnv, readOutputs } = require('./helpers/runner.js');
const { PUBLIC_PEM, NOW, key } = require('./helpers/keys.js');

const license = lib.license();
const realFetch = globalThis.fetch;

test.beforeEach(() => license._setKeysForTest({ k1: PUBLIC_PEM }));
test.afterEach(() => {
	globalThis.fetch = realFetch;
	license._setKeysForTest(null);
});

const CLEAN = 'export function Clean() {\n  return <div className="bg-primary p-4">ok</div>;\n}\n';
const LEGACY =
	'export function Legacy() {\n  return <div className="bg-[#123456]">legacy</div>;\n}\n';
const NEW_HEX =
	'export function Fresh() {\n  return <div className="bg-[#abcdef] p-[13px]">new</div>;\n}\n';

/** Run the action in process; returns {code, stdout, outputs, summary, calls}. */
async function act(env, routes = []) {
	const mock = createFetchMock(routes);
	globalThis.fetch = mock.fetch; // the action uses the global fetch by default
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

/** Write a baseline for the current tree with the real pro module (licensed). */
async function writeBaseline(dir) {
	const { run: cli } = require(path.join(lib.libRoot(), 'src', 'drift', 'cli.js'));
	const pro = lib.pro();
	const env = {
		MARMO_LICENSE: key(),
		GITHUB_REPOSITORY_OWNER: 'acme',
		MARMO_OFFLINE: '1',
		XDG_CONFIG_HOME: '/nonexistent-marmo',
	};
	const sink = { write() {} };
	const code = await cli(['--update-baseline', '--no-md', '--quiet'], {
		cwd: dir,
		env: {},
		stdout: sink,
		stderr: sink,
		proModule: { prepare: a => pro.prepare({ ...a, env }) },
	});
	assert.equal(code, 0);
	assert.ok(fs.existsSync(path.join(dir, '.marmo', 'drift-baseline.json')));
}

/* ---------------- toolkit ---------------- */

test('workflow commands escape data and properties', () => {
	assert.equal(
		gh.formatCommand(
			'error',
			{ file: 'a,b:c.tsx', line: 3, col: 1, title: 'x: y' },
			'50% done\nnext\r'
		),
		'::error file=a%2Cb%3Ac.tsx,line=3,col=1,title=x%3A y::50%25 done%0Anext%0D'
	);
	assert.equal(gh.formatCommand('notice', {}, 'plain'), '::notice::plain');
});

test('setOutput uses the heredoc form and inputs read INPUT_* with hyphens', async () => {
	const repo = await makeRepo({ base: { 'src/a.tsx': CLEAN } });
	const { env, outputFile } = runnerEnv(repo, { inputs: { 'max-files': ' 12 ' } });
	assert.equal(gh.getInput('max-files', env), '12');
	gh.setOutput('score', 'line1\nline2', env);
	assert.deepEqual(readOutputs(outputFile), { score: 'line1\nline2' });
	assert.deepEqual(gh.parseList('src, app\n packages/ui/**\n'), ['src', 'app', 'packages/ui/**']);
});

test('paths matcher handles directories, files and globs', () => {
	const m = pathsMatcher(['src/', './app/page.tsx', 'packages/*/src/**']);
	assert.ok(m('src/a.tsx'));
	assert.ok(m('app/page.tsx'));
	assert.ok(m('packages/ui/src/button.tsx'));
	assert.ok(!m('srcx/a.tsx'));
	assert.ok(!m('lib/a.tsx'));
});

/* ---------------- free mode ---------------- */

test('free PR: scans only changed files, annotates, writes outputs and summary, fails on errors', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo);
	const r = await act(env);
	assert.equal(r.code, 1);
	assert.match(
		r.stdout,
		/^::error file=src\/fresh\.tsx,line=2,col=\d+,title=Marmo drift%3A color\/hex::Hex color literal/m
	);
	assert.match(
		r.stdout,
		/^::warning file=src\/fresh\.tsx,line=2,col=\d+,title=Marmo drift%3A spacing\/arbitrary-px::Arbitrary spacing value `p-\[13px\]`: use `p-3`\.$/m
	);
	assert.doesNotMatch(r.stdout, /legacy\.tsx/, 'unchanged files are not scanned on a PR');
	assert.match(r.stdout, /::error::Marmo drift gate failed: 1 finding\(s\) at level "error"/);
	assert.equal(r.outputs.findings, '2');
	assert.equal(r.outputs['new-findings'], '2');
	assert.equal(r.outputs['sarif-file'], '');
	assert.ok(Number(r.outputs.score) < 100);
	assert.match(r.summary, /## Marmo drift gate/);
	assert.match(r.summary, /1 changed file\(s\) in PR #7/);
	assert.match(r.summary, /color\/hex/);
	assert.match(
		r.summary,
		/Enforce your own components and ratchet legacy drift → https:\/\/www\.marmoui\.com\/pricing/
	);
	assert.equal(r.calls.length, 0, 'free mode with git history makes no network calls');
});

test('fail-on none never fails; fail-on warn fails on warnings', async () => {
	const warnOnly = 'export function W() {\n  return <div className="p-[13px]">w</div>;\n}\n';
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/w.tsx': warnOnly },
	});
	assert.equal((await act(runnerEnv(repo, { inputs: { 'fail-on': 'none' } }).env)).code, 0);
	assert.equal((await act(runnerEnv(repo, { inputs: { 'fail-on': 'error' } }).env)).code, 0);
	const r = await act(runnerEnv(repo, { inputs: { 'fail-on': 'warn' } }).env);
	assert.equal(r.code, 1);
	assert.match(r.summary, /failed/);
});

test('a PR with no scannable changes passes with score 100', async () => {
	const repo = await makeRepo({
		base: { 'src/legacy.tsx': LEGACY },
		head: { 'README.md': '# hi\n' },
	});
	const r = await act(runnerEnv(repo).env);
	assert.equal(r.code, 0);
	assert.equal(r.outputs.score, '100');
	assert.equal(r.outputs.findings, '0');
	assert.match(r.summary, /0 changed file\(s\)/);
});

test('shallow history: changed files come from the paginated pulls/files API', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo, { baseSha: 'f'.repeat(40) }); // not in local history
	const page1 = Array.from({ length: 100 }, (_, i) => ({
		filename: `docs/f${i}.md`,
		status: 'added',
	}));
	const r = await act(env, [
		{
			match:
				/^GET https:\/\/api\.github\.test\/repos\/acme\/web\/pulls\/7\/files\?per_page=100&page=1$/,
			status: 200,
			body: page1,
		},
		{
			match: /^GET .*\/pulls\/7\/files\?per_page=100&page=2$/,
			status: 200,
			body: [
				{ filename: 'src/fresh.tsx', status: 'added' },
				{ filename: 'src/gone.tsx', status: 'removed' },
			],
		},
	]);
	assert.equal(r.calls.length, 2);
	assert.equal(r.calls[0].headers.authorization, 'Bearer ghs_testtoken');
	assert.match(r.stdout, /fetch-depth: 0/);
	assert.match(r.stdout, /::error file=src\/fresh\.tsx/);
	assert.match(r.summary, /1 changed file\(s\)/);
});

test('push events scan the repository and respect max-files and SARIF', async () => {
	const repo = await makeRepo({
		base: { 'src/a.tsx': LEGACY, 'src/b.tsx': NEW_HEX, 'src/c.tsx': CLEAN },
	});
	const { env } = runnerEnv(repo, {
		eventName: 'push',
		inputs: { 'max-files': '2', sarif: 'out/drift.sarif', 'fail-on': 'none' },
	});
	const r = await act(env);
	assert.equal(r.code, 0);
	assert.match(r.stdout, /3 files match; scanning the first 2 \(max-files\)/);
	const sarifPath = r.outputs['sarif-file'];
	assert.equal(sarifPath, path.join(repo.dir, 'out', 'drift.sarif'));
	const sarif = JSON.parse(fs.readFileSync(sarifPath, 'utf8'));
	assert.equal(sarif.version, '2.1.0');
	assert.equal(sarif.runs[0].results.length, Number(r.outputs.findings));
	assert.match(r.summary, /repository/);
});

test('annotations are capped at 50, errors first', async () => {
	const lines = ['export function Many() {', '  return (', '    <div>'];
	for (let i = 0; i < 40; i++) lines.push(`      <p className="p-[${i + 13}px]">w</p>`);
	for (let i = 0; i < 20; i++)
		lines.push(`      <p className="bg-[#${(0x100000 + i).toString(16)}]">e</p>`);
	lines.push('    </div>', '  );', '}', '');
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/many.tsx': lines.join('\n') },
	});
	const r = await act(runnerEnv(repo, { inputs: { 'fail-on': 'none' } }).env);
	const ann = r.stdout.split('\n').filter(l => /^::(error|warning|notice) file=/.test(l));
	assert.equal(ann.length, 50);
	assert.ok(ann.slice(0, 20).every(l => l.startsWith('::error ')));
	assert.ok(ann.slice(20).every(l => l.startsWith('::warning ')));
	assert.match(r.stdout, /10 more finding\(s\) are not annotated/);
});

test('fork PR without a key runs free with a notice', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo, { fork: true, inputs: { 'license-key': '', 'fail-on': 'none' } });
	const r = await act(env);
	assert.equal(r.code, 0);
	assert.match(r.stdout, /::notice::Pull requests from forks get no secrets/);
	assert.match(r.summary, /Free \(built-in rules\)/);
	assert.equal(r.calls.length, 0, 'no comment API calls in free mode');
});

/* ---------------- Pro ---------------- */

test('Pro + baseline: only new findings annotate and gate; sticky comment is created', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		beforeHead: dir => writeBaseline(dir),
		// The PR touches the legacy file: keeps its old hex (baselined), adds a new one.
		head: {
			'src/legacy.tsx': `// touched\n${LEGACY}export const extra = <span className="text-[#fedcba]">x</span>;\n`,
		},
	});
	assert.ok(fs.existsSync(path.join(repo.dir, '.marmo', 'drift-baseline.json')));
	const k = key();
	const { env } = runnerEnv(repo, { inputs: { 'license-key': k } });
	const r = await act(env, [
		{ match: /^GET .*\/issues\/7\/comments/, status: 200, body: [{ id: 5, body: 'unrelated' }] },
		{
			match: /^POST https:\/\/api\.github\.test\/repos\/acme\/web\/issues\/7\/comments$/,
			status: 201,
			body: { id: 99 },
		},
	]);
	assert.equal(r.code, 1);
	assert.equal(r.outputs.findings, '2');
	assert.equal(r.outputs['new-findings'], '1');
	const ann = r.stdout.split('\n').filter(l => /^::(error|warning|notice) file=/.test(l));
	assert.equal(ann.length, 1);
	assert.match(ann[0], /#fedcba/);
	assert.match(r.stdout, /gate failed: 1 new finding/);
	assert.ok(
		r.stdout.startsWith(`::add-mask::${k}\n`),
		'the key is masked before anything else is printed'
	);
	assert.equal(r.stdout.split(k).length - 1, 1, 'the key appears only in the add-mask command');
	const post = r.calls.find(c => c.method === 'POST');
	assert.ok(post.body.body.startsWith('<!-- marmo-drift -->'));
	assert.match(post.body.body, /1 new · 1 baselined/);
	assert.match(r.summary, /Marmo Pro/);
	assert.match(
		r.summary,
		/Baseline `\.marmo\/drift-baseline\.json`: 1 new · 1 baselined · 0 fixed/
	);
	assert.doesNotMatch(r.summary, /Enforce your own components/, 'no upsell in Pro mode');
});

test('Pro: existing sticky comment is updated; no new drift passes', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		beforeHead: dir => writeBaseline(dir),
		head: { 'src/legacy.tsx': `// only a comment changed\n${LEGACY}` },
	});
	const { env } = runnerEnv(repo, { inputs: { 'license-key': key() } });
	const r = await act(env, [
		{
			match: /^GET .*\/issues\/7\/comments\?per_page=100&page=1$/,
			status: 200,
			body: Array.from({ length: 100 }, (_, i) => ({ id: i + 1, body: 'x' })),
		},
		{
			match: /^GET .*\/issues\/7\/comments\?per_page=100&page=2$/,
			status: 200,
			body: [
				{ id: 321, body: '<!-- marmo-drift -->\nold', user: { login: 'github-actions[bot]', type: 'Bot' } },
			],
		},
		{
			match: /^PATCH https:\/\/api\.github\.test\/repos\/acme\/web\/issues\/comments\/321$/,
			status: 200,
			body: { id: 321 },
		},
	]);
	assert.equal(r.code, 0);
	assert.equal(r.outputs['new-findings'], '0');
	assert.equal(r.outputs.findings, '1');
	assert.ok(r.calls.some(c => c.method === 'PATCH'));
	assert.ok(!r.calls.some(c => c.method === 'POST'));
	assert.match(r.stdout, /PR comment updated/);
});

test('Pro: a marker comment written by someone else is never edited', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/clean.tsx': `// touched\n${CLEAN}` },
	});
	const { env } = runnerEnv(repo, { inputs: { 'license-key': key() } });
	const r = await act(env, [
		{
			match: /^GET .*\/issues\/7\/comments/,
			status: 200,
			body: [
				{ id: 11, body: '<!-- marmo-drift --> planted', user: { login: 'mallory', type: 'User' } },
				{ id: 12, body: '<!-- marmo-drift --> fake bot', user: { login: 'github-actions[bot]', type: 'User' } },
			],
		},
		{
			match: /^POST https:\/\/api\.github\.test\/repos\/acme\/web\/issues\/7\/comments$/,
			status: 201,
			body: { id: 99 },
		},
	]);
	assert.equal(r.code, 0);
	assert.ok(!r.calls.some(c => c.method === 'PATCH'), 'never PATCH a comment we did not write');
	assert.ok(r.calls.some(c => c.method === 'POST'));
	assert.match(r.stdout, /PR comment created/);
});

test('Pro: the comment and summary show the score delta vs the changed files at the base commit', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		// The PR fixes the legacy hex: the changed file scores higher than at base.
		head: { 'src/legacy.tsx': LEGACY.replace('bg-[#123456]', 'bg-primary') },
	});
	const { env } = runnerEnv(repo, { inputs: { 'license-key': key() } });
	const r = await act(env, [
		{ match: /^GET .*\/issues\/7\/comments/, status: 200, body: [] },
		{ match: /^POST .*\/issues\/7\/comments$/, status: 201, body: { id: 99 } },
	]);
	assert.equal(r.code, 0);
	const post = r.calls.find(c => c.method === 'POST');
	assert.match(post.body.body, /\*\*Drift score: 100\/100\*\* \(▲ \+\d+ vs base branch \d+\)/);
	assert.match(r.summary, /· \+\d+ vs base branch \d+/);
});

test('changed files: symlinks and paths leaving the workspace are never scanned', async () => {
	const repo = await makeRepo({ base: { 'src/clean.tsx': CLEAN }, head: {} });
	// A PR that adds symlinks to the git config (which holds the checkout token)
	// and to a file outside the workspace.
	fs.writeFileSync(path.join(repo.tmp, 'outside.css'), '.leak { color: #a1b2c3; }\n');
	fs.symlinkSync('../.git/config', path.join(repo.dir, 'src', 'x.css'));
	fs.symlinkSync('../../outside.css', path.join(repo.dir, 'src', 'y.css'));
	const { execFileSync } = require('node:child_process');
	execFileSync('git', ['add', '-A'], { cwd: repo.dir });
	execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'link'], { cwd: repo.dir });
	const headSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo.dir, encoding: 'utf8' }).trim();
	const { env } = runnerEnv({ ...repo, headSha });
	const r = await act(env);
	assert.equal(r.code, 0);
	assert.equal(r.outputs.findings, '0');
	assert.doesNotMatch(r.stdout, /[xy]\.css|a1b2c3/);
});

test('Pro: comment 403 prints a permissions notice and never fails the job', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo, { inputs: { 'license-key': key(), 'fail-on': 'none' } });
	const r = await act(env, [
		{
			match: /^GET .*\/comments/,
			status: 403,
			body: { message: 'Resource not accessible by integration' },
		},
	]);
	assert.equal(r.code, 0);
	assert.match(r.stdout, /pull-requests: write/);
	assert.match(r.stdout, /No baseline at \.marmo\/drift-baseline\.json/);
});

test('Pro: key for another owner falls back to free mode', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo, {
		inputs: { 'license-key': key({ org: 'someone-else' }), 'fail-on': 'none' },
	});
	const r = await act(env);
	assert.match(r.stdout, /::warning::Marmo Pro: license is for GitHub owner "someone-else"/);
	assert.match(r.summary, /Free \(built-in rules\)/);
	assert.equal(r.calls.length, 0);
});

test('Pro: a free run ignores a committed baseline and says so', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		beforeHead: dir => writeBaseline(dir),
		head: { 'src/legacy.tsx': `// touched\n${LEGACY}` },
	});
	const r = await act(runnerEnv(repo).env);
	assert.equal(r.code, 1, 'without a license every finding in changed files counts');
	assert.match(r.stdout, /is ignored without a valid Marmo Pro license/);
});

test('Pro: a key expiring soon is refreshed, masked first, and the secret update is requested', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const oldKey = key({ exp: NOW + 3 * 86400 });
	const newKey = key({ exp: NOW + 40 * 86400, iat: NOW });
	const { env } = runnerEnv(repo, {
		inputs: { 'license-key': oldKey, 'fail-on': 'none', comment: 'false' },
	});
	const r = await act(env, [
		{
			match: /^POST https:\/\/api\.marmo\.test\/v1\/refresh$/,
			status: 200,
			body: { key: newKey, plan: 'pro', org: 'acme', exp: NOW + 40 * 86400 },
		},
	]);
	assert.equal(r.code, 0);
	assert.equal(r.calls.length, 1);
	assert.deepEqual(r.calls[0].body, { key: oldKey });
	const lines = r.stdout.split('\n');
	assert.equal(lines[0], `::add-mask::${oldKey}`);
	assert.equal(lines[1], `::add-mask::${newKey}`);
	assert.equal(
		r.stdout.split(newKey).length - 1,
		1,
		'the renewed key is never printed outside add-mask'
	);
	assert.match(r.stdout, /Renewed key available: update your MARMO_LICENSE secret/);
	assert.match(r.summary, /Marmo Pro/);
});

test('Pro: refresh failure keeps the current key and never fails the run', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN },
		head: { 'src/clean.tsx': `${CLEAN}\n` },
	});
	const { env } = runnerEnv(repo, {
		inputs: { 'license-key': key({ exp: NOW + 2 * 86400 }), comment: 'false' },
	});
	const r = await act(env); // unmocked refresh → 599
	assert.equal(r.code, 0);
	assert.match(r.summary, /Marmo Pro/);
	assert.match(r.stdout, /License renewal declined|expires in/);
});
