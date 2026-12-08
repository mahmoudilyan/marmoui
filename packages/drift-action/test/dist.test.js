'use strict';
/**
 * The built action (dist/) end to end, as the runner starts it:
 * `node dist/index.js` in a subprocess with a simulated runner environment.
 * Also checks that the committed dist/ matches a fresh build of src/ + ../cli.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const lib = require('../src/lib.js');
const { makeRepo, runnerEnv, readOutputs } = require('./helpers/runner.js');
const { PUBLIC_PEM, key } = require('./helpers/keys.js');

const PKG = path.join(__dirname, '..');
const DIST = path.join(PKG, 'dist');
const PRELOAD = path.join(__dirname, 'helpers', 'preload.js');
const CLI_DIR = path.join(PKG, '..', 'cli');

test.beforeEach(() => lib.license()._setKeysForTest({ k1: PUBLIC_PEM })); // for writeBaseline (in process)
test.afterEach(() => lib.license()._setKeysForTest(null));

const CLEAN = 'export function Clean() {\n  return <div className="bg-primary p-4">ok</div>;\n}\n';
const LEGACY =
	'export function Legacy() {\n  return <div className="bg-[#123456]">legacy</div>;\n}\n';
const NEW_HEX = 'export function Fresh() {\n  return <div className="bg-[#abcdef]">new</div>;\n}\n';

function listFiles(dir, base = dir) {
	const out = [];
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const abs = path.join(dir, e.name);
		if (e.isDirectory()) out.push(...listFiles(abs, base));
		else out.push(path.relative(base, abs));
	}
	return out.sort();
}

/** Run dist/index.js like the runner does (node24 → whatever node runs the tests). */
function runDist(env, routes) {
	const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-fetchlog-')), 'calls.jsonl');
	const res = spawnSync(process.execPath, ['--require', PRELOAD, path.join(DIST, 'index.js')], {
		cwd: env.GITHUB_WORKSPACE,
		encoding: 'utf8',
		env: {
			...env,
			MARMO_TEST_LICENSE_MODULE: path.join(DIST, 'lib', 'src', 'license.js'),
			MARMO_TEST_PUBKEYS: JSON.stringify({ k1: PUBLIC_PEM }),
			MARMO_TEST_FETCH_ROUTES: JSON.stringify(routes.map(r => ({ ...r, match: r.match.source }))),
			MARMO_TEST_FETCH_LOG: log,
		},
	});
	const calls = fs.existsSync(log)
		? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
		: [];
	return {
		code: res.status,
		stdout: res.stdout,
		stderr: res.stderr,
		calls,
		outputs: readOutputs(env.GITHUB_OUTPUT),
		summary: fs.readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
	};
}

test(
	'committed dist/ matches a fresh build',
	{ skip: !fs.existsSync(CLI_DIR) && 'outside the monorepo' },
	() => {
		const out = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-dist-'));
		const b = spawnSync(process.execPath, [path.join(PKG, 'scripts', 'build.mjs'), '--out', out], {
			encoding: 'utf8',
		});
		assert.equal(b.status, 0, b.stderr);
		const fresh = listFiles(out);
		assert.deepEqual(listFiles(DIST), fresh, 'dist/ file list is stale: run npm run build');
		for (const f of fresh)
			assert.equal(
				fs.readFileSync(path.join(DIST, f), 'utf8'),
				fs.readFileSync(path.join(out, f), 'utf8'),
				`dist/${f} is stale: run npm run build`
			);
		assert.ok(
			fresh.includes(path.join('lib', 'pro', 'LICENSE')),
			'the Elastic License ships with pro/'
		);
		assert.ok(
			!fresh.some(f => /test|fixture|\.marmo|\.env/.test(f)),
			'no tests, fixtures or secrets in dist/'
		);
	}
);

test('dist: free PR run fails on a new hex and writes outputs', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		head: { 'src/fresh.tsx': NEW_HEX },
	});
	const { env } = runnerEnv(repo);
	const r = runDist(env, []);
	assert.equal(r.code, 1, r.stdout + r.stderr);
	assert.match(
		r.stdout,
		/^::error file=src\/fresh\.tsx,line=2,col=\d+,title=Marmo drift%3A color\/hex::/m
	);
	assert.deepEqual(Object.keys(r.outputs).sort(), [
		'findings',
		'history-file',
		'new-findings',
		'sarif-file',
		'score',
	]);
	assert.equal(r.outputs.findings, '1');
	assert.equal(r.outputs['history-file'], '', 'free runs write no history');
	assert.match(r.summary, /Enforce your own components and ratchet legacy drift/);
	assert.equal(r.calls.length, 0);
});

test('dist: Pro with baseline passes on old drift and posts the sticky comment', async () => {
	const repo = await makeRepo({
		base: { 'src/clean.tsx': CLEAN, 'src/legacy.tsx': LEGACY },
		beforeHead: dir => writeBaseline(dir),
		head: { 'src/legacy.tsx': `// touched\n${LEGACY}` },
	});
	const k = key();
	const { env } = runnerEnv(repo, { inputs: { 'license-key': k, sarif: 'drift.sarif' } });
	const r = runDist(env, [
		{ match: /^GET .*\/issues\/7\/comments/, status: 200, body: [] },
		{ match: /^POST .*\/issues\/7\/comments$/, status: 201, body: { id: 1 } },
	]);
	assert.equal(r.code, 0, r.stdout + r.stderr);
	assert.equal(r.outputs['new-findings'], '0');
	assert.equal(r.outputs.findings, '1');
	assert.equal(r.outputs['sarif-file'], path.join(repo.dir, 'drift.sarif'));
	assert.equal(r.outputs['history-file'], path.join(repo.tmp, 'marmo-drift-history.json'));
	assert.equal(JSON.parse(fs.readFileSync(r.outputs['history-file'], 'utf8')).entries[0].sha, repo.headSha);
	assert.equal(
		JSON.parse(fs.readFileSync(r.outputs['sarif-file'], 'utf8')).runs[0].results.length,
		0,
		'SARIF carries new findings only'
	);
	assert.equal(r.stdout.split(k).length - 1, 1, 'key only inside ::add-mask::');
	const post = r.calls.find(c => c.method === 'POST');
	assert.ok(post && post.body.body.startsWith('<!-- marmo-drift -->'));
	assert.match(r.summary, /Marmo Pro/);
});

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
}
