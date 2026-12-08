'use strict';
/**
 * `marmoui init`: MCP configs are written and the next-step lines point at the
 * Drift Gate (`npx marmoui drift`, `npx marmoui hook install`) without prompting.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BIN = path.join(__dirname, '..', 'bin', 'marmoui.js');
const strip = s => s.replace(/\u001b\[[0-9;]*m/g, '');

function init(args) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-init-'));
	const r = spawnSync(process.execPath, [BIN, 'init', ...args], {
		cwd: dir,
		encoding: 'utf8',
		input: '', // stdin closed: init must never wait for input
		timeout: 20_000,
		env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, XDG_CONFIG_HOME: path.join(dir, '.config') },
	});
	return { dir, code: r.status, out: strip(r.stdout || ''), err: r.stderr || '' };
}

test('init prints the Drift Gate next steps after the MCP setup', () => {
	const r = init([]);
	try {
		assert.equal(r.code, 0, r.err);
		assert.ok(fs.existsSync(path.join(r.dir, '.mcp.json')));
		const next = r.out.slice(r.out.indexOf('Next:'));
		assert.ok(r.out.indexOf('Next:') > r.out.indexOf('.mcp.json'), 'next steps come after the MCP setup');
		assert.match(next, /1\. Restart your agent/);
		assert.match(next, /2\. npx marmoui drift\s+score design drift now/);
		assert.match(next, /3\. npx marmoui hook install\s+check every file Claude Code edits/);
		assert.ok(!fs.existsSync(path.join(r.dir, '.claude', 'settings.json')), 'no hook without --drift-hook');
	} finally {
		fs.rmSync(r.dir, { recursive: true, force: true });
	}
});

test('init --drift-hook installs the hook and drops the hook line from the next steps', () => {
	const r = init(['--drift-hook']);
	try {
		assert.equal(r.code, 0, r.err);
		assert.ok(fs.existsSync(path.join(r.dir, '.claude', 'settings.json')));
		const next = r.out.slice(r.out.indexOf('Next:'));
		assert.match(next, /npx marmoui drift/);
		assert.doesNotMatch(next, /hook install/);
	} finally {
		fs.rmSync(r.dir, { recursive: true, force: true });
	}
});
