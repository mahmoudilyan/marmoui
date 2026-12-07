'use strict';
/**
 * The CLI's pro hook (src/drift/PRO_CONTRACT.md), exercised through run()
 * with an injected module so the real pro/ folder (if any) is not used.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const { run } = require('../src/drift/cli.js');

function sink() {
	let text = '';
	const s = new Writable({
		write(chunk, _enc, cb) {
			text += chunk;
			cb();
		},
	});
	s.text = () => text;
	return s;
}

function project() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-drift-pro-'));
	fs.mkdirSync(path.join(dir, 'src'));
	fs.writeFileSync(path.join(dir, 'src', 'a.tsx'), 'export const A = () => <LegacyCard className="bg-[#ff0000]" />;\n');
	return dir;
}

/** Run the CLI with an injected pro module (io.proModule). */
async function runWithPro(mod, argv, dir) {
	const stdout = sink();
	const stderr = sink();
	const code = await run(argv, { cwd: dir, stdout, stderr, env: {}, proModule: mod });
	return { code, stdout: stdout.text(), stderr: stderr.text() };
}

test('prepare() receives root/config/flags/argv; pro rules, postProcess and notices apply', async () => {
	const dir = project();
	try {
		let seen;
		const mod = {
			async prepare(args) {
				seen = args;
				return {
					pro: {
						extraRules: [
							{
								id: 'custom/legacy-card',
								severity: 'error',
								message: 'Use <Card>',
								test: line => (line.includes('LegacyCard') ? [{ col: line.indexOf('LegacyCard') + 1, value: 'LegacyCard', suggestion: 'Card' }] : []),
							},
						],
					},
					postProcess: async result => ({ ...result, findings: result.findings.filter(f => f.rule !== 'color/hex') }),
					notices: ['Marmo Pro active (test)'],
				};
			},
		};
		const r = await runWithPro(mod, ['--json', '--no-md', '--baseline', '.marmo/b.json', '--update-baseline'], dir);
		assert.equal(r.code, 0);
		assert.equal(seen.root, dir);
		assert.deepEqual(seen.config, {});
		assert.equal(seen.flags.extra.baseline, '.marmo/b.json');
		assert.equal(seen.flags.extra['update-baseline'], true);
		assert.deepEqual(seen.argv.slice(0, 2), ['--json', '--no-md']);
		const json = JSON.parse(r.stdout);
		assert.deepEqual(json.findings.map(f => f.rule), ['custom/legacy-card']);
		assert.match(r.stderr, /Marmo Pro active/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('a throwing prepare() or postProcess() falls back to free mode with a notice', async () => {
	const dir = project();
	try {
		const a = await runWithPro({ prepare: async () => { throw new Error('license check exploded'); } }, ['--json', '--no-md'], dir);
		assert.equal(a.code, 0);
		assert.deepEqual(JSON.parse(a.stdout).findings.map(f => f.rule), ['color/hex']);
		assert.match(a.stderr, /running in free mode/);
		const b = await runWithPro({ prepare: async () => ({ postProcess: () => { throw new Error('bad baseline'); } }) }, ['--json', '--no-md', '--fail-on', 'error'], dir);
		assert.equal(b.code, 2);
		assert.match(b.stderr, /bad baseline/);
		const c = await runWithPro({}, ['--json', '--no-md'], dir);
		assert.equal(c.code, 0);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('null proModule means pure free mode', async () => {
	const dir = project();
	try {
		const stdout = sink();
		const code = await run(['--json', '--no-md'], { cwd: dir, stdout, stderr: sink(), env: {}, proModule: null });
		assert.equal(code, 0);
		assert.deepEqual(JSON.parse(stdout.text()).findings.map(f => f.rule), ['color/hex']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
