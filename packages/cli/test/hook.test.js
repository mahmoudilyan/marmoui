'use strict';
/** Claude Code hook: install/uninstall merging and `drift --hook` stdin mode. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Writable } = require('node:stream');
const hook = require('../src/hook.js');
const lic = require('../src/license.js');
const pro = require('../pro/index.js');
const { signKey, payload, TEST_KEYPAIR } = require('./helpers/license-keys.js');

const BIN = path.join(__dirname, '..', 'bin', 'marmoui.js');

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

function tmp() {
	return fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-hook-'));
}

/* ---------------- install / uninstall ---------------- */

test('install writes the documented Claude Code hook shape', () => {
	const cwd = tmp();
	try {
		const out = sink();
		assert.equal(hook.runHookCommand(['install'], { cwd, stdout: out }), 0);
		const data = JSON.parse(fs.readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8'));
		assert.deepEqual(data, {
			hooks: { PostToolUse: [{ matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: 'npx -y marmoui@latest drift --hook' }] }] },
		});
		assert.match(out.text(), /Installed the drift hook/);
		// Idempotent.
		const again = sink();
		hook.runHookCommand(['install'], { cwd, stdout: again });
		assert.match(again.text(), /already installed/);
		assert.equal(JSON.parse(fs.readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8')).hooks.PostToolUse.length, 1);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
	}
});

test('install merges with existing settings and hooks; uninstall removes only ours', () => {
	const cwd = tmp();
	try {
		const file = path.join(cwd, '.claude', 'settings.json');
		fs.mkdirSync(path.dirname(file));
		const existing = {
			permissions: { allow: ['Bash(npm test)'] },
			hooks: {
				PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo pre' }] }],
				PostToolUse: [
					{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'prettier --write' }] },
					// An older pinned Marmo entry sharing a group with another hook.
					{ matcher: 'Write', hooks: [{ type: 'command', command: 'eslint --fix' }, { type: 'command', command: 'npx -y marmoui@0.3.0 drift --hook', timeout: 30 }] },
				],
			},
		};
		fs.writeFileSync(file, JSON.stringify(existing, null, '\t'));
		const out = sink();
		hook.runHookCommand(['install'], { cwd, stdout: out });
		assert.match(out.text(), /Updated the drift hook/);
		let data = JSON.parse(fs.readFileSync(file, 'utf8'));
		assert.deepEqual(data.permissions, existing.permissions);
		assert.deepEqual(data.hooks.PreToolUse, existing.hooks.PreToolUse);
		assert.equal(data.hooks.PostToolUse.length, 2);
		assert.deepEqual(data.hooks.PostToolUse[1].hooks[1], { type: 'command', command: 'npx -y marmoui@latest drift --hook', timeout: 30 });
		assert.equal(data.hooks.PostToolUse[1].matcher, 'Write', 'shared group keeps its matcher');
		assert.match(fs.readFileSync(file, 'utf8'), /\n\t"permissions"/, 'tab indentation preserved');

		hook.runHookCommand(['uninstall'], { cwd, stdout: sink() });
		data = JSON.parse(fs.readFileSync(file, 'utf8'));
		assert.deepEqual(data.hooks.PostToolUse, [
			{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'prettier --write' }] },
			{ matcher: 'Write', hooks: [{ type: 'command', command: 'eslint --fix' }] },
		]);
		assert.deepEqual(data.hooks.PreToolUse, existing.hooks.PreToolUse);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
	}
});

test('uninstall cleans up empty containers; --global uses ~/.claude; invalid JSON is left alone', () => {
	const cwd = tmp();
	const home = tmp();
	try {
		hook.runHookCommand(['install', '--global'], { cwd, home, stdout: sink() });
		const gfile = path.join(home, '.claude', 'settings.json');
		assert.ok(fs.existsSync(gfile));
		assert.equal(fs.existsSync(path.join(cwd, '.claude')), false);
		const st = sink();
		hook.runHookCommand(['status', '--global'], { cwd, home, stdout: st });
		assert.match(st.text(), /installed/);
		hook.runHookCommand(['uninstall', '--global'], { cwd, home, stdout: sink() });
		assert.deepEqual(JSON.parse(fs.readFileSync(gfile, 'utf8')), {});

		const pfile = path.join(cwd, '.claude', 'settings.json');
		fs.mkdirSync(path.dirname(pfile));
		fs.writeFileSync(pfile, '{ not json');
		const err = sink();
		assert.equal(hook.runHookCommand(['install'], { cwd, stdout: sink(), stderr: err }), 1);
		assert.equal(fs.readFileSync(pfile, 'utf8'), '{ not json');
		assert.match(err.text(), /not a valid JSON object/);
	} finally {
		fs.rmSync(cwd, { recursive: true, force: true });
		fs.rmSync(home, { recursive: true, force: true });
	}
});

/* ---------------- drift --hook ---------------- */

function hookProject() {
	const dir = tmp();
	fs.mkdirSync(path.join(dir, 'src'));
	fs.writeFileSync(path.join(dir, 'src', 'bad.tsx'), 'export const A = () => <div className="bg-[#ff0000] p-[13px]" />;\n');
	fs.writeFileSync(path.join(dir, 'src', 'good.tsx'), 'export const B = () => <div className="p-4" />;\n');
	fs.writeFileSync(path.join(dir, 'README.md'), '# hi #ff0000\n');
	return dir;
}

function hookPayload(dir, file, tool = 'Edit') {
	return JSON.stringify({ session_id: 's', hook_event_name: 'PostToolUse', cwd: dir, tool_name: tool, tool_input: { file_path: path.join(dir, file), old_string: 'a', new_string: 'b' }, tool_response: { success: true } });
}

function spawnHook(stdin, cwd, env = {}) {
	return spawnSync(process.execPath, [BIN, 'drift', '--hook'], { cwd, input: stdin, encoding: 'utf8', env: { PATH: process.env.PATH, MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo', ...env } });
}

test('--hook exits 2 with findings on stderr for a drifted file, 0 otherwise', () => {
	const dir = hookProject();
	try {
		const t0 = Date.now();
		const bad = spawnHook(hookPayload(dir, 'src/bad.tsx'), dir);
		const ms = Date.now() - t0;
		assert.equal(bad.status, 2, bad.stderr);
		assert.equal(bad.stdout, '');
		assert.match(bad.stderr, /Design drift in src\/bad\.tsx \(2 findings\)/);
		assert.match(bad.stderr, /src\/bad\.tsx:1:\d+ \[color\/hex\] #ff0000/);
		assert.match(bad.stderr, /\[spacing\/arbitrary-px\] p-\[13px\] → use p-/);
		assert.ok(ms < 3000, `hook took ${ms}ms`);

		assert.equal(spawnHook(hookPayload(dir, 'src/good.tsx', 'Write'), dir).status, 0);
		const md = spawnHook(hookPayload(dir, 'README.md'), dir);
		assert.equal(md.status, 0);
		assert.equal(md.stderr, '');
		assert.equal(spawnHook(hookPayload(dir, '../outside.tsx'), dir).status, 0);
		assert.equal(spawnHook('', dir).status, 0);
		assert.equal(spawnHook('{not json', dir).status, 0);
		assert.equal(spawnHook(JSON.stringify({ tool_input: { file_path: path.join(dir, 'src/missing.tsx') } }), dir).status, 0);
		// MultiEdit carries file_path too.
		assert.equal(spawnHook(hookPayload(dir, 'src/bad.tsx', 'MultiEdit'), dir).status, 2);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('--hook respects inline ignores and config', () => {
	const dir = hookProject();
	try {
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), JSON.stringify({ rules: { 'color/hex': 'off', 'spacing/arbitrary-px': 'info' } }));
		assert.equal(spawnHook(hookPayload(dir, 'src/bad.tsx'), dir).status, 0, 'info-only findings do not block');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('--hook never throws: an exploding pro module still yields a clean exit', async () => {
	const dir = hookProject();
	try {
		const code = await hook.runHookMode({
			stdinText: hookPayload(dir, 'src/good.tsx'),
			stderr: sink(),
			env: {},
			proModule: {
				prepare() {
					throw new Error('boom');
				},
			},
		});
		assert.equal(code, 0);
		const code2 = await hook.runHookMode({ stdinText: hookPayload(dir, 'src/bad.tsx'), stderr: sink(), env: {}, proModule: { prepare: () => ({ postProcess: () => { throw new Error('x'); } }) } });
		assert.equal(code2, 2);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('--hook with a Pro license reports only drift that is not in the baseline', async () => {
	const kp = TEST_KEYPAIR;
	lic._setKeysForTest({ k1: kp.publicPem });
	const dir = hookProject();
	try {
		const env = { MARMO_LICENSE: signKey(payload(), kp.privateKey), GITHUB_REPOSITORY_OWNER: 'acme', MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo' };
		const mod = { prepare: args => pro.prepare({ ...args, env: { ...env, ...args.env } }) };
		// Record the current drift as the baseline.
		const { run } = require('../src/drift/cli.js');
		assert.equal(await run(['--no-md', '--quiet', '--update-baseline'], { cwd: dir, stdout: sink(), stderr: sink(), env: {}, proModule: mod }), 0);
		assert.ok(fs.existsSync(path.join(dir, '.marmo', 'drift-baseline.json')));

		let err = sink();
		assert.equal(await hook.runHookMode({ stdinText: hookPayload(dir, 'src/bad.tsx'), stderr: err, env, proModule: mod }), 0, err.text());

		fs.appendFileSync(path.join(dir, 'src', 'bad.tsx'), 'export const C = () => <p className="text-[#00ff00]" />;\n');
		err = sink();
		assert.equal(await hook.runHookMode({ stdinText: hookPayload(dir, 'src/bad.tsx'), stderr: err, env, proModule: mod }), 2);
		assert.match(err.text(), /\(1 finding\)/);
		assert.match(err.text(), /#00ff00/);
		assert.doesNotMatch(err.text(), /#ff0000/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('filesFromPayload reads Edit/Write/MultiEdit inputs', () => {
	assert.deepEqual(hook.filesFromPayload({ tool_input: { file_path: '/a.tsx' } }), ['/a.tsx']);
	assert.deepEqual(hook.filesFromPayload({ tool_input: { file_path: '/a.tsx', edits: [{ old_string: 'x', new_string: 'y' }] } }), ['/a.tsx']);
	assert.deepEqual(hook.filesFromPayload({}), []);
});
