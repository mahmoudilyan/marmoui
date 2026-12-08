'use strict';
/** End-to-end: spawn bin/marmoui.js drift (exit codes, files written, JSON). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BIN = path.join(__dirname, '..', 'bin', 'marmoui.js');
const FIX = path.join(__dirname, 'fixtures');

function copyFixture(name) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), `marmo-drift-cli-${name}-`));
	fs.cpSync(path.join(FIX, name), dir, { recursive: true });
	return dir;
}

function drift(args, cwd) {
	const env = { ...process.env, NO_COLOR: '1', MARMO_DRIFT_NO_PRO: '1' };
	return spawnSync(process.execPath, [BIN, 'drift', ...args], { cwd, env, encoding: 'utf8' });
}

test('default run prints the table, writes DRIFT.md and exits 0', () => {
	const dir = copyFixture('sloppy-app');
	try {
		const r = drift([], dir);
		assert.equal(r.status, 0, r.stderr);
		assert.match(r.stdout, /Drift score \d+\/100/);
		assert.match(r.stdout, /Wrote DRIFT\.md/);
		const md = fs.readFileSync(path.join(dir, 'DRIFT.md'), 'utf8');
		assert.match(md, /^> Fix every item below/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('--fail-on error exits 2 when errors exist; warn-only projects pass --fail-on error', () => {
	const sloppy = copyFixture('sloppy-app');
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-drift-cli-warn-'));
	try {
		const r = drift(['--fail-on', 'error', '--no-md', '--quiet'], sloppy);
		assert.equal(r.status, 2);
		assert.match(r.stderr, /--fail-on error/);
		assert.equal(fs.existsSync(path.join(sloppy, 'DRIFT.md')), false);

		fs.mkdirSync(path.join(dir, 'src'));
		fs.writeFileSync(path.join(dir, 'src', 'a.tsx'), 'export const A = () => <div className="p-[13px]" />;\n');
		assert.equal(drift(['--fail-on', 'error', '--no-md'], dir).status, 0);
		assert.equal(drift(['--fail-on=warn', '--no-md'], dir).status, 2);
	} finally {
		fs.rmSync(sloppy, { recursive: true, force: true });
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('clean project passes --fail-on warn', () => {
	const dir = copyFixture('clean-app');
	try {
		const r = drift(['--fail-on', 'warn', '--no-md'], dir);
		assert.equal(r.status, 0, r.stdout + r.stderr);
		assert.match(r.stdout, /No drift found/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('--json prints a parseable ScanResult; --sarif and --md write files; paths and --files scope the scan', () => {
	const dir = copyFixture('tw4-theme');
	try {
		const r = drift(['--json', '--sarif', 'out/drift.sarif', '--md', 'reports/drift.md'], dir);
		assert.equal(r.status, 0, r.stderr);
		const json = JSON.parse(r.stdout);
		assert.equal(json.version, 1);
		assert.equal(json.tokens.mode, 'tokens');
		assert.match(json.scoreFormula, /round\(100 \* exp\(-per1k \/ 150\)\)/);
		assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'out/drift.sarif'), 'utf8')).version, '2.1.0');
		assert.ok(fs.existsSync(path.join(dir, 'reports/drift.md')));
		assert.equal(fs.existsSync(path.join(dir, 'DRIFT.md')), false);

		const scoped = JSON.parse(drift(['src/components', '--json', '--no-md'], dir).stdout);
		assert.deepEqual(Object.keys(scoped.byFile), ['src/components/badge.tsx']);
		const files = JSON.parse(drift(['--files', 'src/app.css', '--json', '--no-md'], dir).stdout);
		assert.deepEqual(Object.keys(files.byFile), ['src/app.css']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('usage errors exit 1; --help exits 0', () => {
	const dir = copyFixture('clean-app');
	try {
		assert.equal(drift(['--fail-on', 'loud'], dir).status, 1);
		assert.equal(drift(['--max-findings', 'x'], dir).status, 1);
		assert.equal(drift(['does-not-exist'], dir).status, 1);
		assert.equal(drift(['-z'], dir).status, 1);
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), '{bad json');
		const bad = drift(['--no-md'], dir);
		assert.equal(bad.status, 1);
		assert.match(bad.stderr, /marmo\.drift\.json/);
		const help = drift(['--help'], dir);
		assert.equal(help.status, 0);
		assert.match(help.stdout, /--fail-on/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('config rule override is honored by the CLI', () => {
	const dir = copyFixture('tw4-theme');
	try {
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ rules: { 'color/hex': 'warn' } }));
		assert.equal(drift(['--fail-on', 'error', '--no-md', '--quiet'], dir).status, 0);
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ rules: { 'color/hex': 'off', 'color/tw-palette': 'off' } }));
		const r = JSON.parse(drift(['--json', '--no-md'], dir).stdout);
		assert.equal(r.byRule['color/hex'], undefined);
		assert.equal(r.byRule['color/tw-palette'], undefined);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('top-level help lists drift; init/mcp/help dispatch is unchanged', () => {
	const r = spawnSync(process.execPath, [BIN, 'help'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
	assert.equal(r.status, 0);
	assert.match(r.stdout, /npx marmoui drift \[paths\]/);
	assert.match(r.stdout, /npx marmoui init/);
	const unknown = spawnSync(process.execPath, [BIN, 'frobnicate'], { encoding: 'utf8' });
	assert.equal(unknown.status, 1);
});
