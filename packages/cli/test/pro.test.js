'use strict';
/**
 * Marmo Pro (pro/): license gating, custom rules, component map, allow-lists,
 * extends, baseline ratchet, PR comment, and the CLI end to end.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Writable } = require('node:stream');
const lic = require('../src/license.js');
const pro = require('../pro/index.js');
const baseline = require('../pro/baseline.js');
const { formatComment, COMMENT_MARKER } = require('../pro/comment.js');
const { buildAllowFilter, compileCustomRules } = require('../pro/config.js');
const { run } = require('../src/drift/cli.js');
const engine = require('../src/drift/index.js');
const { signKey, payload, TEST_KEYPAIR } = require('./helpers/license-keys.js');

const kp = TEST_KEYPAIR;
test.beforeEach(() => lic._setKeysForTest({ k1: kp.publicPem }));

const BIN = path.join(__dirname, '..', 'bin', 'marmoui.js');
const PRELOAD = path.join(__dirname, 'helpers', 'inject-keys.js');
const FIX = path.join(__dirname, 'fixtures');

const key = (over = {}) => signKey(payload(over), kp.privateKey);
/** Environment for a licensed run: key in MARMO_LICENSE, owner from GITHUB_REPOSITORY_OWNER, no network. */
const licensedEnv = (over = {}) => ({ MARMO_LICENSE: key(over), GITHUB_REPOSITORY_OWNER: 'acme', MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo' });
const freeEnv = () => ({ GITHUB_REPOSITORY_OWNER: 'acme', MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo' });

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

function project(files) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-pro-'));
	for (const [rel, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
		fs.writeFileSync(path.join(dir, rel), text);
	}
	return dir;
}

/** In-process CLI run with the real pro module and an injected env. */
async function drift(argv, dir, env) {
	const stdout = sink();
	const stderr = sink();
	const mod = { prepare: args => pro.prepare({ ...args, env }) };
	const code = await run(argv, { cwd: dir, stdout, stderr, env: {}, proModule: mod });
	return { code, stdout: stdout.text(), stderr: stderr.text() };
}

/* ---------------- gating ---------------- */

test('free users passing pro flags get the pricing notice and keep free --fail-on on all findings', async () => {
	const dir = project({ 'src/a.tsx': 'export const A = () => <div className="bg-[#ff0000]" />;\n' });
	try {
		const r = await drift(['--no-md', '--quiet', '--baseline', '--fail-on', 'error'], dir, freeEnv());
		assert.equal(r.code, 2);
		assert.match(r.stderr, /--baseline needs Marmo Pro: https:\/\/www\.marmoui\.com\/pricing/);
		assert.match(r.stderr, /--fail-on error applies to all findings/);
		// No pro flags and no key: silent free mode.
		const quiet = await drift(['--no-md', '--quiet'], dir, freeEnv());
		assert.equal(quiet.code, 0);
		assert.equal(quiet.stderr, '');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('invalid licenses fall back to free mode with the reason', async () => {
	const dir = project({ 'src/a.tsx': 'export const A = () => <div className="bg-[#ff0000]" />;\n' });
	try {
		const expired = await drift(['--no-md', '--quiet'], dir, licensedEnv({ exp: Math.floor(Date.now() / 1000) - 10 }));
		assert.match(expired.stderr, /license expired on .*running in free mode/);
		const wrongOrg = await drift(['--no-md', '--quiet'], dir, { ...licensedEnv(), GITHUB_REPOSITORY_OWNER: 'evil' });
		assert.match(wrongOrg.stderr, /license is for GitHub owner "acme".*"evil".*free mode/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/* ---------------- custom rules, component map, allow-lists ---------------- */

const CONFIG = {
	componentMap: { button: '@acme/ui#AcmeButton' },
	customRules: [
		{ id: 'legacy-card', pattern: '<LegacyCard\\b', message: 'Use <Card> from @acme/ui', severity: 'error', suggestion: '<Card>' },
		{ id: 'acme/no-important', pattern: '!important', message: 'No !important', severity: 'warn', files: '**/*.css' },
		{ id: 'broken', pattern: '([' },
	],
	allow: { spacing: ['13px'], colors: ['#FFF'] },
};

test('customRules, componentMap and allow-lists apply with a license', async () => {
	const dir = project({
		'marmo.drift.json': JSON.stringify(CONFIG),
		'src/a.tsx': [
			'import { AcmeButton } from "@acme/ui";',
			'export const A = () => (',
			'  <LegacyCard className="p-[13px] m-[14px] text-[#fff] bg-[#123456]">',
			'    <button>go</button>',
			'  </LegacyCard>',
			');',
			'',
		].join('\n'),
		'src/a.css': '.x { color: red !important; }\n',
	});
	try {
		const r = await drift(['--json', '--no-md'], dir, licensedEnv());
		assert.equal(r.code, 0, r.stderr);
		const json = JSON.parse(r.stdout);
		const rules = json.findings.map(f => `${f.rule}:${f.value}`);
		assert.ok(rules.includes('custom/legacy-card:<LegacyCard'), rules.join());
		assert.ok(!rules.some(r2 => r2.startsWith('custom/legacy-card') && r2.includes('/LegacyCard')), 'closing tag must not match \\b pattern twice');
		assert.ok(rules.includes('acme/no-important:!important'), rules.join());
		const raw = json.findings.find(f => f.rule === 'element/raw-control');
		assert.ok(raw, 'componentMap enables raw-control');
		assert.match(raw.message, /AcmeButton from "@acme\/ui"/);
		// allow: 13px and #fff (normalized from #FFF) are suppressed, 14px and #123456 are not.
		assert.ok(!rules.some(x => x.includes('13px')));
		assert.ok(rules.some(x => x.includes('m-[14px]')));
		assert.ok(!rules.some(x => x === 'color/hex:#fff'));
		assert.ok(rules.includes('color/hex:#123456'));
		assert.match(r.stderr, /customRules "broken": invalid pattern/);
		assert.match(r.stderr, /Marmo Pro active for "acme"/);
		// Without a license the same config yields none of it.
		const free = JSON.parse((await drift(['--json', '--no-md'], dir, freeEnv())).stdout);
		assert.ok(!free.findings.some(f => f.rule.startsWith('custom/') || f.rule.startsWith('acme/')));
		assert.ok(free.findings.some(f => f.value === 'p-[13px]'));
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('allow-list matching: categories, aliases, rule ids, value forms', () => {
	const { allowed, notices } = buildAllowFilter({ colors: ['#abc'], type: ['15px'], 'motion/duration-literal': ['250ms'], bogus: ['x'], elements: ['dialog'] });
	assert.ok(allowed({ rule: 'color/hex', value: '#AABBCC' }));
	assert.ok(allowed({ rule: 'css/font-size-px', value: 'font-size: 15px' }));
	assert.ok(allowed({ rule: 'type/arbitrary-size', value: 'text-[15px]' }));
	assert.ok(allowed({ rule: 'motion/duration-literal', value: 'duration-[250ms]' }));
	assert.ok(allowed({ rule: 'element/raw-control', value: '<dialog>' }));
	assert.ok(!allowed({ rule: 'spacing/arbitrary-px', value: 'p-[15px]' }), 'type allow-list does not cover spacing');
	assert.match(notices[0], /allow\.bogus: unknown category/);
	const pal = buildAllowFilter({ colors: ['blue-500'] });
	assert.ok(pal.allowed({ rule: 'color/tw-palette', value: 'bg-blue-500' }));
});

test('custom rule ids are normalized and files globs respected', () => {
	const { rules } = compileCustomRules([{ id: 'No Foo', pattern: 'foo', files: 'src/**' }]);
	assert.equal(rules[0].id, 'custom/no-foo');
	assert.deepEqual(rules[0].test('a foo b foo', { file: 'src/x.tsx' }).map(h => h.col), [3, 9]);
	assert.deepEqual(rules[0].test('foo', { file: 'lib/x.tsx' }), []);
});

/* ---------------- extends (Team only) ---------------- */

test('extends merges a local shared config on Team; Pro gets a notice', async () => {
	const dir = project({
		'shared/base.json': JSON.stringify({ customRules: [{ id: 'shared/no-legacy', pattern: 'LegacyThing', severity: 'error', message: 'no' }], rules: { 'color/hex': 'off' } }),
		'marmo.drift.json': JSON.stringify({ extends: './shared/base.json' }),
		'src/a.tsx': 'export const A = () => <LegacyThing className="bg-[#ff0000]" />;\n',
	});
	try {
		const team = JSON.parse((await drift(['--json', '--no-md'], dir, licensedEnv({ plan: 'team' }))).stdout);
		assert.deepEqual(team.findings.map(f => f.rule), ['shared/no-legacy'], 'shared rule added and color/hex turned off');
		const proRun = await drift(['--json', '--no-md'], dir, licensedEnv({ plan: 'pro' }));
		assert.match(proRun.stderr, /"extends" in marmo\.drift\.json needs Marmo Team/);
		assert.deepEqual(JSON.parse(proRun.stdout).findings.map(f => f.rule), ['color/hex']);
		const life = await drift(['--json', '--no-md'], dir, licensedEnv({ plan: 'lifetime', exp: null, sub: null }));
		assert.match(life.stderr, /needs Marmo Team/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/* ---------------- baseline ---------------- */

test('baseline keys survive line shifts and count duplicates', () => {
	const dir = project({ 'src/a.tsx': ['const a = "#111111";', 'const b = "#111111";', 'const c = "#111111";', ''].join('\n') });
	try {
		const f = (line, value = '#111111', rule = 'color/hex') => ({ file: 'src/a.tsx', line, col: 11, rule, severity: 'error', value });
		const doc = baseline.createBaseline([f(1), f(2), f(3)], { root: dir, score: 50 });
		assert.equal(doc.findings.length, 3, 'different line text => different keys');

		// Duplicate identical lines collapse into one key with a count.
		fs.writeFileSync(path.join(dir, 'src/a.tsx'), ['x', 'const a = "#111111";', 'const a = "#111111";', ''].join('\n'));
		const dup = baseline.createBaseline([f(2), f(3)], { root: dir });
		assert.equal(dup.findings.length, 1);
		assert.equal(dup.findings[0].count, 2);

		// Shift lines down and add a third identical line: 2 baselined, 1 new.
		fs.writeFileSync(path.join(dir, 'src/a.tsx'), ['// header', '// more', 'x', 'const a = "#111111";', 'const a = "#111111";', 'const a = "#111111";', ''].join('\n'));
		const r = baseline.applyBaseline([f(4), f(5), f(6)], dup, { root: dir });
		assert.equal(r.baselinedCount, 2);
		assert.equal(r.newCount, 1);
		assert.equal(r.fixedCount, 0);
		assert.deepEqual(r.findings.map(x => Boolean(x.baseline)), [true, true, false]);

		// All removed: both count as fixed.
		assert.equal(baseline.applyBaseline([], dup, { root: dir }).fixedCount, 2);
		// Out-of-scope files are not "fixed" in a partial run.
		assert.equal(baseline.applyBaseline([], dup, { root: dir, inScope: file => file !== 'src/a.tsx' }).fixedCount, 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('baseline file is stable, sorted JSON with a version', () => {
	const dir = project({ 'b.tsx': 'x = "#222";\n', 'a.tsx': 'y = "#111";\n' });
	try {
		const fs1 = [
			{ file: 'b.tsx', line: 1, rule: 'color/hex', value: '#222' },
			{ file: 'a.tsx', line: 1, rule: 'color/hex', value: '#111' },
		];
		const t1 = baseline.serializeBaseline(baseline.createBaseline(fs1, { root: dir, score: 80 }));
		const t2 = baseline.serializeBaseline(baseline.createBaseline(fs1.slice().reverse(), { root: dir, score: 80 }));
		assert.equal(t1, t2);
		const doc = JSON.parse(t1);
		assert.equal(doc.version, 1);
		assert.equal(doc.score, 80);
		assert.deepEqual(doc.findings.map(e => e.file), ['a.tsx', 'b.tsx']);
		assert.deepEqual(JSON.parse(baseline.serializeBaseline({ version: 1, tool: 't', score: null, total: 0, findings: [] })).findings, []);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('engine failOn ignores baselined findings', () => {
	const res = { findings: [{ severity: 'error', baseline: true }, { severity: 'warn' }] };
	assert.equal(engine.failOn(res, 'error'), false);
	assert.equal(engine.failOn(res, 'warn'), true);
	assert.equal(engine.failOn({ findings: [{ severity: 'error' }] }, 'error'), true);
});

/* ---------------- comment ---------------- */

test('sticky comment: marker, score delta, links, max 30 rows, fixed count', () => {
	const findings = [];
	for (let i = 1; i <= 35; i++) findings.push({ file: 'src/a b.tsx', line: i, col: 1, rule: 'color/hex', severity: 'error', value: '#ff0000', suggestion: 'bg-primary' });
	findings.push({ file: 'src/old.tsx', line: 3, col: 1, rule: 'color/hex', severity: 'error', value: '#000', suggestion: null, baseline: true });
	const md = formatComment(
		{ score: 82, findings, baseline: { file: '.marmo/drift-baseline.json', new: 35, baselined: 1, fixed: 4, score: 85 } },
		{ env: { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'acme/web', GITHUB_SHA: 'abc123' } },
	);
	assert.ok(md.startsWith(`${COMMENT_MARKER}\n`));
	assert.match(md, /\*\*Drift score: 82\/100\*\* \(▼ -3 vs baseline 85\)/);
	assert.match(md, /35 new · 1 baselined · 4 fixed since baseline/);
	assert.match(md, /\[src\/a b\.tsx:1\]\(https:\/\/github\.com\/acme\/web\/blob\/abc123\/src\/a%20b\.tsx#L1\)/);
	assert.equal((md.match(/^\| \[src/gm) || []).length, 30);
	assert.match(md, /…and 5 more/);
	assert.doesNotMatch(md, /old\.tsx/);
	assert.match(md, /4 baselined finding\(s\) fixed/);
	const clean = formatComment({ score: 100, findings: [] }, { env: {} });
	assert.match(clean, /No drift found/);
	assert.match(formatComment({ score: 90, findings: [{ file: 'a.tsx', line: 2, rule: 'r/x', severity: 'warn', value: 'v|w' }] }, { env: {} }), /`a\.tsx:2`.*`v\\\|w`/);
});

/* ---------------- end to end (spawned CLI, throwaway keypair) ---------------- */

function spawnDrift(args, cwd, env) {
	return spawnSync(process.execPath, ['--require', PRELOAD, BIN, 'drift', ...args], {
		cwd,
		encoding: 'utf8',
		env: { PATH: process.env.PATH, NO_COLOR: '1', MARMO_TEST_PUBKEYS: JSON.stringify({ k1: kp.publicPem }), ...env },
	});
}

test('e2e: --update-baseline on sloppy-app, then only a newly added hex fails', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-pro-e2e-'));
	try {
		fs.cpSync(path.join(FIX, 'sloppy-app'), dir, { recursive: true });
		const env = licensedEnv();

		// Free gate fails on the existing drift.
		const before = spawnDrift(['--no-md', '--quiet', '--fail-on', 'error'], dir, env);
		assert.equal(before.status, 2, before.stderr);

		const upd = spawnDrift(['--no-md', '--quiet', '--update-baseline', '--fail-on', 'error'], dir, env);
		assert.equal(upd.status, 0, upd.stderr);
		assert.match(upd.stderr, /Baseline written to \.marmo\/drift-baseline\.json/);
		const doc = JSON.parse(fs.readFileSync(path.join(dir, '.marmo', 'drift-baseline.json'), 'utf8'));
		assert.equal(doc.version, 1);
		assert.ok(doc.total > 50);

		// Unchanged code passes the gate.
		const same = spawnDrift(['--no-md', '--quiet', '--baseline', '--fail-on', 'error'], dir, env);
		assert.equal(same.status, 0, same.stderr);
		assert.match(same.stderr, /0 new, \d+ baselined, 0 fixed since baseline/);

		// Shift every line of a drifted file and add one new hex.
		const page = path.join(dir, 'app', 'page.tsx');
		const text = fs.readFileSync(page, 'utf8');
		fs.writeFileSync(page, `// shifted\n// shifted\n${text}export const NewThing = () => <div style={{ color: '#abcdef' }} />;\n`);
		const after = spawnDrift(['--no-md', '--json', '--baseline', '--fail-on', 'error', '--comment=.marmo/comment.md'], dir, env);
		assert.equal(after.status, 2, after.stderr);
		const json = JSON.parse(after.stdout);
		const fresh = json.findings.filter(f => !f.baseline);
		assert.deepEqual(fresh.map(f => `${f.file}:${f.rule}:${f.value}`), ['app/page.tsx:color/hex:#abcdef']);
		assert.equal(json.baseline.new, 1);
		assert.equal(json.baseline.fixed, 0);
		const comment = fs.readFileSync(path.join(dir, '.marmo', 'comment.md'), 'utf8');
		assert.match(comment, /<!-- marmo-drift -->/);
		assert.match(comment, /#abcdef/);

		// Same run without a license: the gate applies to every finding.
		const free = spawnDrift(['--no-md', '--quiet', '--baseline', '--fail-on', 'error'], dir, freeEnv());
		assert.equal(free.status, 2);
		assert.match(free.stderr, /--baseline needs Marmo Pro/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
