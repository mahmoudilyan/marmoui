'use strict';
/**
 * Regression tests for review findings on the drift engine: path safety
 * (symlinks, "..", paths outside the root), discovery (output folders,
 * ancestor .gitignore, bad globs), comment handling (regex literals,
 * url(//…), directives in strings), rule false positives and long lines.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writable } = require('node:stream');
const drift = require('../src/drift/index.js');
const { scanText } = require('../src/drift/scan.js');
const { discoverFiles, parseGitignore, isGitIgnored, safeRelativeFile } = require('../src/drift/walk.js');
const { createMatcher, GlobError } = require('../src/drift/glob.js');
const { run } = require('../src/drift/cli.js');

function tmpDir(prefix = 'marmo-drift-hard-') {
	return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

function write(dir, files) {
	for (const [rel, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
		fs.writeFileSync(path.join(dir, rel), text);
	}
	return dir;
}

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

const hits = (src, file, extra = {}) => scanText(src, { file, ...extra }).findings;

/* ------------------------------------------------------------------ */
/* Path safety                                                         */
/* ------------------------------------------------------------------ */

test('explicit files: symlinks and ".." paths are never read', async () => {
	const base = tmpDir();
	const root = path.join(base, 'repo');
	write(base, { 'outside/secret.css': '.x { color: #a1b2c3; }\n' });
	write(root, { 'src/ok.css': '.y { color: #ffffff; }\n', '.git/config': '[http] extraheader = AUTHORIZATION: basic c2VjcmV0\n' });
	fs.symlinkSync(path.join(base, 'outside', 'secret.css'), path.join(root, 'src', 'x.css'));
	fs.symlinkSync('../.git/config', path.join(root, 'src', 'cfg.css'));

	const r = await drift.scan({
		root,
		files: ['src/x.css', 'src/cfg.css', 'src/../../outside/secret.css', '../outside/secret.css', path.join(base, 'outside', 'secret.css'), 'src/ok.css'],
		config: { customRules: [{ id: 'x/basic', pattern: 'basic \\S+' }] },
	});
	assert.deepEqual(Object.keys(r.byFile), ['src/ok.css']);
	assert.ok(!r.findings.some(f => /a1b2c3|basic/.test(f.value)));
	assert.equal(safeRelativeFile(root, 'src/./ok.css'), 'src/ok.css');
	assert.equal(safeRelativeFile(root, 'src/x.css'), null);
	assert.equal(safeRelativeFile(root, 'src/../../outside/secret.css'), null);
});

test('explicit files: a file under a symlinked directory that leaves the root is rejected', () => {
	const base = tmpDir();
	const root = path.join(base, 'repo');
	write(base, { 'outside/a.css': '.x{}' });
	fs.mkdirSync(path.join(root, 'src'), { recursive: true });
	fs.symlinkSync(path.join(base, 'outside'), path.join(root, 'src', 'linked'));
	assert.deepEqual(discoverFiles({ root, files: ['src/linked/a.css'] }), []);
});

test('cli: paths outside the cwd scan from their project root (repo-relative findings)', async () => {
	const proj = write(tmpDir(), {
		'package.json': '{"name":"@acme/ui"}',
		'src/button.tsx': 'import { Button } from "@acme/ui";\nexport const B = () => <div className="bg-[#123456]" />;\n',
	});
	const elsewhere = tmpDir();
	const out = sink();
	const err = sink();
	const code = await run([path.join(proj, 'src'), '--json', '--no-md'], { cwd: elsewhere, stdout: out, stderr: err, proModule: null });
	assert.equal(code, 0, err.text());
	const r = JSON.parse(out.text());
	assert.equal(r.root, proj);
	assert.ok(r.findings.length > 0);
	for (const f of r.findings) assert.ok(!f.file.startsWith('..'), f.file);
});

test('cli: a path outside an explicit --root is a usage error', async () => {
	const a = write(tmpDir(), { 'src/a.tsx': 'export {}\n' });
	const b = write(tmpDir(), { 'src/b.tsx': 'export {}\n' });
	const err = sink();
	const code = await run([path.join(b, 'src'), '--root', a, '--json', '--no-md'], { cwd: a, stdout: sink(), stderr: err, proModule: null });
	assert.equal(code, 1);
	assert.match(err.text(), /outside the project root/);
});

/* ------------------------------------------------------------------ */
/* Discovery                                                           */
/* ------------------------------------------------------------------ */

test('output folder names are skipped only at a package root, not inside source', () => {
	const root = write(tmpDir(), {
		'package.json': '{}',
		'dist/index.js': 'x',
		'src/out/page.tsx': 'x',
		'src/lib/build/index.ts': 'x',
		'app/build/page.tsx': 'x',
		'packages/web/package.json': '{}',
		'packages/web/build/bundle.js': 'x',
		'packages/web/src/coverage/report.tsx': 'x',
		'src/node_modules/x/index.js': 'x',
	});
	const files = discoverFiles({ root, include: ['**'] });
	assert.deepEqual(files, ['app/build/page.tsx', 'packages/web/src/coverage/report.tsx', 'src/lib/build/index.ts', 'src/out/page.tsx']);
	// Explicit lists apply the same rule.
	assert.deepEqual(discoverFiles({ root, files: ['dist/index.js', 'src/out/page.tsx', 'packages/web/build/bundle.js'] }), ['src/out/page.tsx']);
});

test('.gitignore files above the root (up to the git top level) apply', () => {
	const repo = write(tmpDir(), {
		'.git/HEAD': 'ref: refs/heads/main\n',
		'.gitignore': 'generated/\n',
		'apps/web/.gitignore': '*.local.ts\n',
		'apps/web/src/generated/x.ts': 'x',
		'apps/web/src/kept.ts': 'x',
		'apps/web/src/env.local.ts': 'x',
	});
	const root = path.join(repo, 'apps', 'web');
	assert.deepEqual(discoverFiles({ root }), ['src/kept.ts']);
});

test('a malformed glob in config is a ConfigError naming the pattern', async () => {
	const root = write(tmpDir(), { 'marmo.drift.json': '{"ignore":["legacy/{a,b"]}', 'src/a.tsx': 'export {}\n' });
	assert.throws(() => drift.loadConfig(root), e => e instanceof drift.ConfigError && /legacy\/\{a,b/.test(e.message));
	assert.throws(() => createMatcher(['x/{a']), GlobError);
	const err = sink();
	const code = await run(['--json', '--no-md'], { cwd: root, stdout: sink(), stderr: err, proModule: null });
	assert.equal(code, 1);
	assert.doesNotMatch(err.text(), /internal error/);
	assert.match(err.text(), /invalid glob pattern "legacy\/\{a,b"/);
});

test('.gitignore: a bad line is skipped alone and braces are literal', () => {
	const rules = parseGitignore('[z-a].tsx\ndist/\n{a,b}.ts\n', '');
	assert.ok(isGitIgnored('dist', true, rules));
	assert.ok(isGitIgnored('{a,b}.ts', false, rules));
	assert.ok(!isGitIgnored('a.ts', false, rules));
});

/* ------------------------------------------------------------------ */
/* Comments and directives                                             */
/* ------------------------------------------------------------------ */

test('regex literals with quotes do not hide the comments after them', () => {
	assert.deepEqual(hits("const re = /`/;\n// const old = '#00ff00';\nconst x = 1;", 'c.tsx'), []);
	assert.deepEqual(hits("const r = /'/; // '#123456'", 'c.tsx'), []);
	// Division and JSX are not regexes.
	assert.equal(hits('const a = b / c; const d = "#ff0000"; // e / f', 'x.ts').length, 1);
	assert.equal(hits('export const X = () => <p className="bg-[#ff0000]">a / b</p>;', 'x.tsx').length, 1);
});

test('scss: url(//cdn…) is not a line comment', () => {
	const f = hits('.a { background: url(//cdn.example.com/x.png); }\n.b { color: #ff0000; font-size: 13px; }', 'a.scss');
	assert.deepEqual(f.map(x => x.rule).sort(), ['color/hex', 'css/font-size-px']);
});

test('ignore directives only count inside comments', () => {
	const src = 'const help = "Add marmo-drift-ignore-file to skip a file";\nexport const X = () => <div className="bg-[#123456]" />;';
	const res = scanText(src, { file: 'a.tsx' });
	assert.equal(res.ignoredFile, false);
	assert.equal(res.findings.length, 1);
	const next = 'const s = "marmo-drift-ignore-next-line";\nconst c = "#ff0000";';
	assert.equal(hits(next, 'a.tsx').length, 1);
	assert.equal(scanText('/* marmo-drift-ignore-file */\nconst c = "#ff0000";', { file: 'a.tsx' }).ignoredFile, true);
	assert.equal(hits('{/* marmo-drift-ignore-next-line */}\n<div className="bg-[#ff0000]" />', 'a.tsx').length, 0);
});

test('ignore-next-line: rule ids come only from the words right after it', () => {
	assert.deepEqual(hits("// marmo-drift-ignore-next-line because this is copied from foo/bar\nconst c = '#ff0000';", 'b.tsx'), []);
	assert.deepEqual(hits("// marmo-drift-ignore-next-line color/hex -- see design/tokens\nconst c = '#ff0000';", 'b.tsx'), []);
	assert.equal(hits("// marmo-drift-ignore-next-line color/fn see design/tokens\nconst c = '#ff0000';", 'b.tsx').length, 1);
});

/* ------------------------------------------------------------------ */
/* Rule false positives                                                */
/* ------------------------------------------------------------------ */

const BTN = 'export const X = () => <button className="bg-[#ff0000]" />;';

test('icon/logo exemption is by file name or dedicated folder only', () => {
	for (const f of ['src/components/icon-button.tsx', 'src/components/brand-card.tsx', 'src/app/(marketing)/branding/page.tsx', 'src/components/theme/theme-toggle.tsx']) {
		assert.equal(hits(BTN, f).filter(x => x.rule === 'color/hex').length, 1, f);
	}
	for (const f of ['src/components/icons/github.tsx', 'src/components/GithubIcon.tsx', 'src/components/github-logo.tsx', 'src/logo.tsx', 'src/theme/index.ts', 'src/tokens.ts']) {
		assert.equal(hits(BTN, f).filter(x => x.rule === 'color/hex').length, 0, f);
	}
});

test('hex: URL fragments after a path and prose issue numbers are not colors', () => {
	assert.deepEqual(hits('<a href="/docs/#abc">x</a>', 'x.tsx'), []);
	assert.deepEqual(hits('const s = "see PR #123456";', 'x.tsx'), []);
	assert.equal(hits('const c = "#123456";', 'x.tsx').length, 1);
	assert.equal(hits('<div className="bg-[#123456]" />', 'x.tsx').length, 1);
	assert.equal(hits('const s = "see #000000";', 'x.tsx').length, 1);
});

test('hex in HTML email strings and server email/API modules is info', () => {
	const html = hits('const html = `<h2 style="color: #374151">Hi</h2>`;', 'src/lib/x.ts');
	assert.deepEqual(html.map(f => f.severity), ['info']);
	for (const f of ['src/app/api/lead/route.ts', 'src/lib/utils/emailService.ts', 'packages/emailo/src/toMjml.ts', 'src/emails/welcome.tsx']) {
		assert.deepEqual(hits('const c = "#374151";', f).map(x => x.severity), ['info'], f);
	}
	assert.deepEqual(hits('const c = "#374151";', 'src/lib/x.ts').map(f => f.severity), ['error']);
	// Config can still change it.
	assert.deepEqual(scanText('const c = "#374151";', { file: 'src/app/api/x/route.ts', ruleConfig: { 'color/hex': 'error' } }).findings.map(f => f.severity), ['error']);
});

test('css: a custom property outside a token scope is info, not an error', () => {
	assert.deepEqual(hits('.scope { --brand: #ff0000; }', 'c.css').map(f => [f.rule, f.severity]), [['color/hex', 'info']]);
	assert.deepEqual(hits(':root { --brand: #ff0000; }', 'c.css'), []);
});

/* ------------------------------------------------------------------ */
/* Performance                                                         */
/* ------------------------------------------------------------------ */

test('long lines stay linear: a 600 KB palette line and many matches finish fast', () => {
	const many = Array.from({ length: 8000 }, () => "'#a1b2c3'").join(',');
	const src = `export const P = [${many}];\n${'const x = 1;\n'.repeat(2000)}`;
	let t = Date.now();
	scanText(src, { file: 'src/data.ts' });
	assert.ok(Date.now() - t < 2000, 'long line');
	// Just under the line cap: still scanned, still fast.
	const capped = Array.from({ length: 900 }, () => "'#a1b2c3'").join(',');
	t = Date.now();
	assert.equal(hits(capped, 'src/a.tsx').length, 900);
	const btns = Array.from({ length: 1200 }, () => '<button>').join(' ');
	hits(btns, 'src/a.tsx', { componentMap: { button: { name: 'Button', from: 'x' } } });
	assert.ok(Date.now() - t < 2000, 'many matches');
});

/* ------------------------------------------------------------------ */
/* Tokens per package                                                  */
/* ------------------------------------------------------------------ */

test('monorepo: each package is judged against its own tokens', async () => {
	const root = write(tmpDir(), {
		'package.json': '{"private":true}',
		'examples/demo/package.json': '{}',
		'examples/demo/app/globals.css': ':root { --custom-bg-color: #123123; }\n',
		'examples/demo/app/page.tsx': 'export const P = () => <div className="bg-blue-500" />;\n',
		'packages/emailo/package.json': '{}',
		'packages/emailo/tailwind.config.js': "module.exports = { theme: { extend: { colors: { primary: '#268bd2', danger: '#dc322f' } } } };\n",
		'packages/emailo/src/x.tsx': 'export const X = () => <div className="bg-blue-500 text-red-600" />;\n',
	});
	const r = await drift.scan({ root, config: {} });
	assert.deepEqual(r.tokens.sources, ['examples/demo/app/globals.css', 'packages/emailo/tailwind.config.js']);
	const emailo = r.findings.filter(f => f.file === 'packages/emailo/src/x.tsx').map(f => f.suggestion);
	assert.deepEqual(emailo, ['bg-primary', 'text-danger']);
	const demo = r.findings.find(f => f.file === 'examples/demo/app/page.tsx');
	assert.ok(!/primary|danger/.test(String(demo.suggestion)));
});
