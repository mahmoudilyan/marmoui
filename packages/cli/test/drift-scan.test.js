'use strict';
/** scan(): fixtures, score bounds, file discovery, config, explicit files. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const drift = require('../src/drift/index.js');
const { matchGlob, createMatcher } = require('../src/drift/glob.js');
const { discoverFiles, parseGitignore, isGitIgnored } = require('../src/drift/walk.js');

const FIX = path.join(__dirname, 'fixtures');

function tmpProject(files) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-drift-scan-'));
	for (const [rel, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
		fs.writeFileSync(path.join(dir, rel), text);
	}
	return dir;
}

test('result follows the ScanResult v1 contract', async () => {
	const r = await drift.scan({ root: path.join(FIX, 'tw4-theme') });
	assert.deepEqual(Object.keys(r).sort(), ['byFile', 'byRule', 'filesScanned', 'findings', 'linesScanned', 'root', 'score', 'tokens', 'version']);
	assert.equal(r.version, 1);
	assert.ok(Number.isInteger(r.score) && r.score >= 0 && r.score <= 100);
	assert.deepEqual(Object.keys(r.tokens).sort(), ['colors', 'mode', 'sources']);
	assert.equal(r.findings.reduce((n, f) => n + (f.file in r.byFile ? 1 : 0), 0), r.findings.length);
	assert.equal(Object.values(r.byRule).reduce((a, b) => a + b, 0), r.findings.length);
	assert.equal(JSON.parse(JSON.stringify(r)).tokens.values, undefined);
});

test('sloppy v0-style fixture scores 15-35 and hits the expected rules', async () => {
	const r = await drift.scan({ root: path.join(FIX, 'sloppy-app') });
	assert.ok(r.score >= 15 && r.score <= 35, `score ${r.score}`);
	assert.equal(r.tokens.mode, 'tokens');
	for (const rule of ['color/hex', 'color/fn', 'color/tw-palette', 'color/white-black', 'spacing/arbitrary-px', 'type/arbitrary-size', 'radius/arbitrary', 'shadow/arbitrary', 'z/arbitrary', 'motion/duration-literal', 'css/font-size-px', 'css/radius-px', 'css/box-shadow-literal', 'element/raw-control']) {
		assert.ok(r.byRule[rule] > 0, `expected ${rule}`);
	}
	// shadcn primitives render raw elements by design.
	assert.equal(r.findings.filter(f => f.file.startsWith('components/ui/')).length, 0);
	// The hidden input, anchors, entities and "#2048" are not findings.
	const page = r.findings.filter(f => f.file === 'app/page.tsx');
	assert.equal(page.filter(f => f.rule === 'element/raw-control' && f.value === '<input>').length, 1);
	assert.ok(!page.some(f => f.rule === 'color/hex' && /2048|169|features|pricing|faq/.test(f.value)));
	// Config files are token sources, not scan targets.
	assert.ok(!('tailwind.config.ts' in r.byFile));
});

test('clean fixture has near-zero drift', async () => {
	const r = await drift.scan({ root: path.join(FIX, 'clean-app') });
	assert.ok(r.score >= 95, `score ${r.score}`);
	assert.equal(r.findings.filter(f => f.severity !== 'info').length, 0);
});

test('tw4 fixture: @theme definitions are not drift, usages are', async () => {
	const r = await drift.scan({ root: path.join(FIX, 'tw4-theme') });
	const css = r.findings.filter(f => f.file === 'src/app.css');
	assert.deepEqual(css.map(f => f.value).sort(), ['#ff00aa', '#fff']);
	const badge = r.findings.filter(f => f.file === 'src/components/badge.tsx' && f.rule === 'color/tw-palette');
	assert.deepEqual(
		badge.map(f => [f.value, f.suggestion]),
		[
			['bg-red-100', 'bg-danger/10'],
			['text-red-600', 'text-danger'],
			['bg-green-500', 'bg-success'],
			['bg-blue-500', 'bg-primary'],
			['text-gray-500', 'text-ink-muted'],
			['border-gray-200', 'border-border'],
		],
	);
	const hex = r.findings.find(f => f.value === '#4f46e5');
	assert.equal(hex.suggestion, 'bg-primary');
});

test('score: 100 with no findings, bounded at 0, documented formula', () => {
	assert.equal(drift.computeScore({ findings: [], linesScanned: 0 }).score, 100);
	const many = Array.from({ length: 500 }, () => ({ severity: 'error' }));
	assert.equal(drift.computeScore({ findings: many, linesScanned: 10 }).score, 0);
	const infos = Array.from({ length: 500 }, () => ({ severity: 'info' }));
	assert.equal(drift.computeScore({ findings: infos, linesScanned: 100 }).score, 100);
	// 3*2 + 4 = 10 weighted over 1000 lines = 10 per 1k -> round(100 * exp(-10 / D)) = 94
	const d = drift.computeScore({ findings: [{ severity: 'error' }, { severity: 'error' }, ...Array(4).fill({ severity: 'warn' })], linesScanned: 1000 });
	assert.equal(d.weighted, 10);
	assert.equal(d.per1k, 10);
	assert.equal(d.d, drift.SCORE_D);
	assert.equal(drift.SCORE_D, 150);
	assert.equal(d.score, Math.round(100 * Math.exp(-10 / drift.SCORE_D)));
	assert.equal(d.score, 94);
	assert.match(drift.SCORE_FORMULA, /3 \* errors/);
	assert.match(drift.SCORE_FORMULA, /round\(100 \* exp\(-per1k \/ 150\)\)/);
});

test('score curve: exponential reference points', () => {
	// per1k -> score, with D = 150. Warn-only findings over 1000 lines so weighted === per1k.
	const at = per1k => drift.computeScore({ findings: Array(per1k).fill({ severity: 'warn' }), linesScanned: 1000 }).score;
	for (const [per1k, score] of [[0, 100], [8, 95], [12, 92], [27, 84], [36, 79], [47, 73], [217, 24]]) {
		assert.equal(at(per1k), score, `per1k ${per1k}`);
	}
	// Monotonic: more drift never raises the score.
	let prev = 101;
	for (let n = 0; n <= 600; n += 5) {
		const s = at(n);
		assert.ok(s <= prev, `per1k ${n}`);
		prev = s;
	}
	assert.equal(drift.scoreGrade(at(12)), 'excellent');
	assert.equal(drift.scoreGrade(at(36)), 'good');
	assert.equal(drift.scoreGrade(at(80)), 'drifting');
	assert.equal(drift.scoreGrade(at(217)), 'heavy drift');
});

test('failOn levels', () => {
	const r = f => ({ findings: f.map(severity => ({ severity })) });
	assert.equal(drift.failOn(r(['warn']), 'error'), false);
	assert.equal(drift.failOn(r(['warn']), 'warn'), true);
	assert.equal(drift.failOn(r(['info']), 'warn'), false);
	assert.equal(drift.failOn(r(['error']), 'error'), true);
	assert.equal(drift.failOn(r(['error']), null), false);
	assert.throws(() => drift.failOn(r([]), 'nope'));
});

test('config: rules override, ignore globs, include globs, invalid JSON', async () => {
	const dir = tmpProject({
		'src/a.tsx': 'export const A = () => <div className="bg-[#ff0000] p-[13px]" />;',
		'src/legacy/b.tsx': 'export const B = () => <div className="bg-[#00ff00]" />;',
		'other/c.tsx': 'export const C = () => <div className="bg-[#0000ff]" />;',
		'marmo.drift.json': JSON.stringify({ rules: { 'spacing/arbitrary-px': 'off', 'color/hex': 'warn', bogus: 'loud' }, ignore: ['src/legacy/**'] }),
	});
	try {
		const config = drift.loadConfig(dir);
		assert.deepEqual(config.rules, { 'spacing/arbitrary-px': 'off', 'color/hex': 'warn' });
		const r = await drift.scan({ root: dir });
		assert.deepEqual(r.findings.map(f => [f.file, f.rule, f.severity]), [['src/a.tsx', 'color/hex', 'warn']]);
		const inc = await drift.scan({ root: dir, config: { include: ['other/**'] } });
		assert.deepEqual(Object.keys(inc.byFile), ['other/c.tsx']);
		fs.writeFileSync(path.join(dir, 'marmo.drift.json'), '{nope');
		assert.throws(() => drift.loadConfig(dir), drift.ConfigError);
		assert.deepEqual(drift.loadConfig(path.join(dir, 'src')), {});
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('explicit files list (changed files / hook) and paths', async () => {
	const dir = tmpProject({
		'src/a.tsx': 'const a = "#ff0000";',
		'src/b.tsx': 'const b = "#00ff00";',
		'src/b.test.tsx': 'const t = "#0000ff";',
		'README.md': '# #fff',
	});
	try {
		const r = await drift.scan({ root: dir, files: ['src/b.tsx', 'src/b.test.tsx', 'README.md', 'missing.tsx'] });
		assert.deepEqual(Object.keys(r.byFile), ['src/b.tsx']);
		assert.equal(r.filesScanned, 1);
		const p = await drift.scan({ root: dir, paths: [path.join(dir, 'src/a.tsx')] });
		assert.deepEqual(Object.keys(p.byFile), ['src/a.tsx']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('discovery: default includes, skip list, .gitignore, minified files', () => {
	const dir = tmpProject({
		'.gitignore': 'generated/\n*.gen.tsx\n!keep.gen.tsx\n/rootonly.tsx\n',
		'src/app.tsx': 'x',
		'src/app.test.tsx': 'x',
		'src/app.stories.tsx': 'x',
		'src/types.d.ts': 'x',
		'src/vendor.min.js': 'x',
		'src/__tests__/x.tsx': 'x',
		'src/generated/x.tsx': 'x',
		'src/a.gen.tsx': 'x',
		'src/keep.gen.tsx': 'x',
		'src/readme.md': 'x',
		'src/nested/.gitignore': 'secret.tsx\n',
		'src/nested/secret.tsx': 'x',
		'src/nested/ok.scss': 'x',
		'node_modules/pkg/src/index.js': 'x',
		'apps/web/app/page.tsx': 'x',
		'apps/web/dist/out.js': 'x',
		'scripts/build.js': 'x',
		'rootonly.tsx': 'x',
		'src/rootonly.tsx': 'x',
	});
	try {
		const files = discoverFiles({ root: dir });
		assert.deepEqual(files, ['apps/web/app/page.tsx', 'src/app.tsx', 'src/keep.gen.tsx', 'src/nested/ok.scss', 'src/rootonly.tsx']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('discovery falls back to the whole root for flat projects', () => {
	const dir = tmpProject({ 'index.tsx': 'x', 'widgets/card.tsx': 'x' });
	try {
		assert.deepEqual(discoverFiles({ root: dir }), ['index.tsx', 'widgets/card.tsx']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('minified files are skipped by scan', async () => {
	const long = `const a="#ff0000";${'x'.repeat(5000)}`;
	const dir = tmpProject({ 'src/bundle.js': long, 'src/ok.ts': 'const a = "#ff0000";' });
	try {
		const r = await drift.scan({ root: dir });
		assert.deepEqual(Object.keys(r.byFile), ['src/ok.ts']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('glob matcher: **, *, ?, {a,b}, classes, basename patterns', () => {
	assert.ok(matchGlob('src/a/b/c.tsx', 'src/**/*.tsx'));
	assert.ok(matchGlob('src/c.tsx', 'src/**/*.tsx'));
	assert.ok(!matchGlob('lib/c.tsx', 'src/**/*.tsx'));
	assert.ok(matchGlob('a/b/x.test.ts', '*.test.ts'));
	assert.ok(matchGlob('src/a.tsx', 'src/?.{tsx,jsx}'));
	assert.ok(!matchGlob('src/ab.tsx', 'src/?.tsx'));
	assert.ok(matchGlob('src/a1.css', 'src/a[0-9].css'));
	assert.ok(!matchGlob('src/ab.css', 'src/a[!b].css'));
	assert.ok(matchGlob('apps/web/src/x.ts', '**/{src,app}/**'));
	assert.ok(matchGlob('legacy/x/y.ts', 'legacy/'));
	assert.ok(createMatcher(['a/**', 'b/**'])('b/x'));
	assert.ok(!createMatcher([])('b/x'));
	const rules = parseGitignore('dist/\n!dist/keep.js\n', '');
	assert.ok(isGitIgnored('dist', true, rules));
	assert.ok(!isGitIgnored('dist/keep.js', false, rules));
});

test('raw-control auto-detection: shadcn import enables it, none disables it, pro map overrides', async () => {
	const page = 'import { Button } from "@/components/ui/button";\nexport default () => <button>x</button>;';
	const dir = tmpProject({ 'src/page.tsx': page, 'src/plain.tsx': 'export const P = () => <button>y</button>;' });
	const bare = tmpProject({ 'src/plain.tsx': 'export const P = () => <button>y</button>;' });
	try {
		const r = await drift.scan({ root: dir });
		assert.equal(r.byRule['element/raw-control'], 2);
		const b = await drift.scan({ root: bare });
		assert.equal(b.byRule['element/raw-control'], undefined);
		const p = await drift.scan({ root: bare, pro: { componentMap: { button: '@acme/ui#AcmeButton' } } });
		assert.match(p.findings[0].message, /AcmeButton from "@acme\/ui"/);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
		fs.rmSync(bare, { recursive: true, force: true });
	}
});

test('raw-control is off inside the component library package itself', async () => {
	const dir = tmpProject({
		'packages/ui/package.json': JSON.stringify({ name: '@marmoui/ui' }),
		'packages/ui/src/alert.tsx': 'export const Alert = () => <button>x</button>;',
		'apps/web/src/page.tsx': 'import { Button } from "@marmoui/ui";\nexport default () => <button>x</button>;',
	});
	try {
		const r = await drift.scan({ root: dir });
		assert.deepEqual(r.findings.filter(f => f.rule === 'element/raw-control').map(f => f.file), ['apps/web/src/page.tsx']);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
