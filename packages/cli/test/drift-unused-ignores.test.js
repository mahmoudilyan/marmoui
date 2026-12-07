'use strict';
/**
 * --report-unused-ignores (Pro): engine tracking of inline ignore directives,
 * the meta/unused-ignore findings, and the license gate in the CLI.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const lic = require('../src/license.js');
const pro = require('../pro/index.js');
const { run } = require('../src/drift/cli.js');
const { scanText, scan, parseIgnores, UNUSED_IGNORE_RULE } = require('../src/drift/scan.js');
const engine = require('../src/drift/index.js');
const { signKey, payload, TEST_KEYPAIR } = require('./helpers/license-keys.js');

const kp = TEST_KEYPAIR;
test.beforeEach(() => lic._setKeysForTest({ k1: kp.publicPem }));

const key = (over = {}) => signKey(payload(over), kp.privateKey);
const licensedEnv = () => ({ MARMO_LICENSE: key(), GITHUB_REPOSITORY_OWNER: 'acme', MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo' });
const freeEnv = () => ({ GITHUB_REPOSITORY_OWNER: 'acme', MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo' });

const HEX = 'export const A = () => <div className="bg-[#ff0000]" />;';
const PLAIN = 'export const B = () => <div className="bg-primary" />;';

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
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-unused-'));
	for (const [rel, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
		fs.writeFileSync(path.join(dir, rel), text);
	}
	return dir;
}

async function drift(argv, dir, env) {
	const stdout = sink();
	const stderr = sink();
	const mod = { prepare: args => pro.prepare({ ...args, env }) };
	const code = await run(argv, { cwd: dir, stdout, stderr, env: {}, proModule: mod });
	return { code, stdout: stdout.text(), stderr: stderr.text() };
}

const unused = findings => findings.filter(f => f.rule === UNUSED_IGNORE_RULE);

/* ---------------- engine ---------------- */

test('engine: off by default, the free result is unchanged', () => {
	const text = ['// marmo-drift-ignore-next-line', PLAIN, ''].join('\n');
	assert.deepEqual(scanText(text, { file: 'a.tsx' }).findings, []);
});

test('engine: reports next-line directives that suppressed nothing, not the used ones', () => {
	const text = [
		'// marmo-drift-ignore-next-line', // line 1: unused (line 2 is clean)
		PLAIN,
		'// marmo-drift-ignore-next-line', // line 3: used
		HEX,
		'// marmo-drift-ignore-next-line color/hex', // line 5: used
		HEX,
		'{/* marmo-drift-ignore-next-line spacing/arbitrary-px */}', // line 7: wrong rule, unused
		HEX,
		'',
	].join('\n');
	const res = scanText(text, { file: 'a.tsx', reportUnusedIgnores: true });
	const u = unused(res.findings);
	assert.deepEqual(
		u.map(f => [f.line, f.severity]),
		[
			[1, 'warn'],
			[7, 'warn'],
		],
	);
	assert.equal(u[0].col, 4);
	assert.equal(u[0].value, 'marmo-drift-ignore-next-line');
	assert.match(u[0].message, /nothing on line 2 was suppressed/);
	assert.equal(u[1].value, 'marmo-drift-ignore-next-line spacing/arbitrary-px');
	// The hex on line 8 is still reported (the directive named another rule).
	assert.ok(res.findings.some(f => f.rule === 'color/hex' && f.line === 8));
	assert.ok(!res.findings.some(f => f.line === 4 || f.line === 6));
});

test('engine: rule ids that matched nothing are reported even when the directive is used', () => {
	const text = ['// marmo-drift-ignore-next-line color/hex spacing/arbitrary-px', HEX, ''].join('\n');
	const u = unused(scanText(text, { file: 'a.tsx', reportUnusedIgnores: true }).findings);
	assert.equal(u.length, 1);
	assert.match(u[0].message, /`spacing\/arbitrary-px` matched nothing on line 2/);
	assert.doesNotMatch(u[0].message, /color\/hex`/);
});

test('engine: ignore-file is used when the file has findings, reported when it has none', () => {
	const used = scanText(['// marmo-drift-ignore-file', HEX, ''].join('\n'), { file: 'a.tsx', reportUnusedIgnores: true });
	assert.deepEqual(used.findings, []);
	assert.equal(used.ignoredFile, true);
	assert.equal(used.lines, 0);

	const idle = scanText(['/* marmo-drift-ignore-file */', PLAIN, ''].join('\n'), { file: 'a.tsx', reportUnusedIgnores: true });
	assert.equal(idle.ignoredFile, true);
	assert.deepEqual(
		idle.findings.map(f => [f.rule, f.line, f.value]),
		[[UNUSED_IGNORE_RULE, 1, 'marmo-drift-ignore-file']],
	);
});

test('engine: config.rules overrides apply; a directive for an "off" rule is unused', () => {
	const text = ['// marmo-drift-ignore-next-line color/hex', HEX, ''].join('\n');
	const off = scanText(text, { file: 'a.tsx', reportUnusedIgnores: true, ruleConfig: { 'color/hex': 'off' } });
	assert.deepEqual(
		off.findings.map(f => f.rule),
		[UNUSED_IGNORE_RULE],
	);
	const err = scanText(['// marmo-drift-ignore-next-line', PLAIN].join('\n'), { file: 'a.tsx', reportUnusedIgnores: true, ruleConfig: { [UNUSED_IGNORE_RULE]: 'error' } });
	assert.equal(err.findings[0].severity, 'error');
	const silenced = scanText(['// marmo-drift-ignore-next-line', PLAIN].join('\n'), { file: 'a.tsx', reportUnusedIgnores: true, ruleConfig: { [UNUSED_IGNORE_RULE]: 'off' } });
	assert.deepEqual(silenced.findings, []);
});

test('engine: directives inside strings are not directives; CSS comments work', () => {
	const str = ['const help = "marmo-drift-ignore-next-line";', PLAIN, ''].join('\n');
	assert.deepEqual(scanText(str, { file: 'a.tsx', reportUnusedIgnores: true }).findings, []);
	const css = ['.a {', '  /* marmo-drift-ignore-next-line */', '  color: var(--fg);', '}', ''].join('\n');
	const u = unused(scanText(css, { file: 'a.css', reportUnusedIgnores: true }).findings);
	assert.deepEqual(
		u.map(f => f.line),
		[2],
	);
});

test('engine: two directives on one target line both count', () => {
	const parsed = parseIgnores(['// marmo-drift-ignore-next-line color/hex /* marmo-drift-ignore-next-line */', 'x'], ['                                                                              ', 'x']);
	assert.equal(parsed.directives.length, 2);
	assert.equal(parsed.lines.get(1), null);
});

test('engine: scan() takes pro.reportUnusedIgnores, SARIF and DRIFT.md describe the meta rule', async () => {
	const dir = project({ 'src/a.tsx': ['// marmo-drift-ignore-next-line', PLAIN, ''].join('\n') });
	try {
		const free = await scan({ root: dir, config: {} });
		assert.equal(free.findings.length, 0);
		const r = await scan({ root: dir, config: {}, pro: { reportUnusedIgnores: true } });
		assert.deepEqual(r.byRule, { [UNUSED_IGNORE_RULE]: 1 });
		const sarif = engine.toSarif(r);
		const rule = sarif.runs[0].tool.driver.rules.find(x => x.id === UNUSED_IGNORE_RULE);
		assert.equal(rule.shortDescription.text, 'Unused ignore comment');
		assert.match(rule.helpUri, /#meta-unused-ignore$/);
		assert.match(engine.toMarkdown(r), /Delete the comment/);
		// Not part of the free built-in rule table.
		assert.ok(!engine.RULES.some(x => x.id === UNUSED_IGNORE_RULE));
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

/* ---------------- license gate ---------------- */

test('free: --report-unused-ignores and the config key print the Pro notice and report nothing', async () => {
	const dir = project({ 'src/a.tsx': ['// marmo-drift-ignore-next-line', PLAIN, ''].join('\n') });
	try {
		const r = await drift(['--no-md', '--json', '--report-unused-ignores'], dir, freeEnv());
		assert.equal(r.code, 0);
		assert.equal(JSON.parse(r.stdout).findings.length, 0);
		assert.match(r.stderr, /--report-unused-ignores needs Marmo Pro: https:\/\/www\.marmoui\.com\/pricing/);

		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ reportUnusedIgnores: true }));
		const c = await drift(['--no-md', '--json'], dir, freeEnv());
		assert.equal(JSON.parse(c.stdout).findings.length, 0);
		assert.match(c.stderr, /"reportUnusedIgnores" in marmo\.drift\.json needs Marmo Pro/);

		// false in config is not a request.
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ reportUnusedIgnores: false }));
		const quiet = await drift(['--no-md', '--json'], dir, freeEnv());
		assert.equal(quiet.stderr, '');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('licensed: flag or config reports unused ignores; --fail-on warn gates on them; the flag can turn config off', async () => {
	const dir = project({
		'src/a.tsx': ['// marmo-drift-ignore-next-line', PLAIN, '// marmo-drift-ignore-next-line', HEX, ''].join('\n'),
	});
	try {
		const r = await drift(['--no-md', '--json', '--report-unused-ignores'], dir, licensedEnv());
		assert.equal(r.code, 0);
		const json = JSON.parse(r.stdout);
		assert.deepEqual(
			json.findings.map(f => [f.rule, f.line]),
			[[UNUSED_IGNORE_RULE, 1]],
		);
		assert.doesNotMatch(r.stderr, /needs Marmo Pro/);

		const gate = await drift(['--no-md', '--quiet', '--report-unused-ignores', '--fail-on', 'warn'], dir, licensedEnv());
		assert.equal(gate.code, 2);

		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ reportUnusedIgnores: true }));
		const cfg = await drift(['--no-md', '--json'], dir, licensedEnv());
		assert.equal(JSON.parse(cfg.stdout).findings.length, 1);
		const off = await drift(['--no-md', '--json', '--report-unused-ignores=false'], dir, licensedEnv());
		assert.equal(JSON.parse(off.stdout).findings.length, 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('pro.unusedIgnoresRequest parses the flag and config', () => {
	assert.deepEqual(pro.unusedIgnoresRequest({}, {}), { on: false, source: null });
	assert.equal(pro.unusedIgnoresRequest({}, { 'report-unused-ignores': true }).on, true);
	assert.equal(pro.unusedIgnoresRequest({ reportUnusedIgnores: true }, { 'report-unused-ignores': 'false' }).on, false);
	assert.equal(pro.unusedIgnoresRequest({ reportUnusedIgnores: true }, {}).on, true);
	assert.equal(pro.unusedIgnoresRequest({ reportUnusedIgnores: 'yes' }, {}).on, false);
});
