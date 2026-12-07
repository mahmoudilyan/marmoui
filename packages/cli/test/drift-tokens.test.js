'use strict';
// marmo-drift-ignore-file
/** Token auto-detection (regex only, never require/import of the scanned project). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { detectTokens, parseTailwindConfig, parseCss, suggestForPalette, nearestTokenForHex } = require('../src/drift/tokens.js');

const FIX = path.join(__dirname, 'fixtures');

test('tailwind.config: theme.extend.colors keys, nested and DEFAULT', () => {
	const names = parseTailwindConfig(`
		// colors: { fake: 1 }
		module.exports = { theme: { extend: { colors: {
			primary: { DEFAULT: 'hsl(var(--primary))', foreground: '#fff' },
			'brand-blue': '#0000ff',
			surface: { 1: '#fafafa', raised: { DEFAULT: '#fff', hover: '#eee' } },
			...defaults,
			muted: colors.slate,
		} } } };`);
	assert.deepEqual(Array.from(names).sort(), ['brand-blue', 'muted', 'primary', 'primary-foreground', 'surface-1', 'surface-raised', 'surface-raised-hover']);
});

test('tailwind config is read as text, never executed', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-drift-tok-'));
	try {
		const marker = path.join(dir, 'executed.txt');
		fs.writeFileSync(
			path.join(dir, 'tailwind.config.js'),
			`require('fs').writeFileSync(${JSON.stringify(marker)}, 'x');\nmodule.exports = { theme: { colors: { primary: '#123456' } } };`,
		);
		const t = detectTokens({ root: dir });
		assert.deepEqual(t.colors, ['primary']);
		assert.equal(t.mode, 'tokens');
		assert.equal(fs.existsSync(marker), false);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('CSS: @theme --color-*, :root/.dark color custom properties; non-colors ignored', () => {
	const names = parseCss(`
		@theme { --color-*: initial; --color-brand: #123456; --font-sans: Inter; --radius-md: 6px; }
		:root { --primary: 222.2 47.4% 11.2%; --radius: 0.5rem; --ring: oklch(0.7 0.1 250); --accent: var(--color-brand); }
		.dark { --background: #000; }
		.card { --card-bg: #fff; }`);
	assert.deepEqual(Array.from(names).sort(), ['accent', 'background', 'brand', 'primary', 'ring']);
});

test('fixtures: tw4 @theme, shadcn tailwind.config + :root, clean tailwind config', () => {
	const tw4 = detectTokens({ root: path.join(FIX, 'tw4-theme'), files: [{ file: 'src/app.css', text: fs.readFileSync(path.join(FIX, 'tw4-theme/src/app.css'), 'utf8') }] });
	assert.equal(tw4.mode, 'tokens');
	assert.deepEqual(tw4.sources, ['src/app.css']);
	for (const n of ['primary', 'danger', 'surface', 'ink', 'ink-muted', 'border', 'brand-glow']) assert.ok(tw4.colors.includes(n), n);
	assert.equal(tw4.colors.includes('card-accent'), false);

	const sloppy = detectTokens({ root: path.join(FIX, 'sloppy-app') });
	assert.equal(sloppy.mode, 'tokens');
	assert.deepEqual(sloppy.sources, ['app/globals.css', 'tailwind.config.ts']);
	assert.ok(sloppy.colors.includes('primary-foreground'));

	const clean = detectTokens({ root: path.join(FIX, 'clean-app') });
	assert.ok(clean.sources.includes('tailwind.config.js'));
	assert.ok(clean.sources.includes('src/styles/globals.css'));
});

test('generic mode when only palette names exist', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-drift-gen-'));
	try {
		fs.writeFileSync(path.join(dir, 'tailwind.config.js'), "module.exports = { theme: { extend: { colors: { blue: { 500: '#3b82f6' } } } } };");
		const t = detectTokens({ root: dir });
		assert.equal(t.mode, 'generic');
		assert.deepEqual(t.colors, ['blue-500']);
		assert.equal(detectTokens({ root: path.join(dir, 'nothing-here') }).mode, 'generic');
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('palette suggestions: semantic map, hue-named tokens, family fit, shade', () => {
	const t = { colors: ['primary', 'primary-solid', 'destructive', 'ink', 'ink-muted', 'ink-teal', 'border-teal', 'chart-cat-teal', 'muted', 'border', 'blue-500'] };
	assert.equal(suggestForPalette('bg', 'indigo', t, 600), 'bg-primary');
	assert.equal(suggestForPalette('bg', 'red', t, 50), 'bg-destructive/10');
	assert.equal(suggestForPalette('text', 'teal', t, 600), 'text-ink-teal');
	assert.equal(suggestForPalette('border', 'teal', t, 600), 'border-border-teal');
	assert.equal(suggestForPalette('bg', 'teal', t, 600), null);
	assert.equal(suggestForPalette('text', 'gray', t, 900), 'text-ink');
	assert.equal(suggestForPalette('text', 'gray', t, 400), 'text-ink-muted');
	assert.equal(suggestForPalette('bg', 'lime', t, 500), null);
	assert.equal(suggestForPalette('bg', 'blue', { colors: [] }, 500), null);
});

test('nearest hex token within distance', () => {
	const t = { values: new Map([['primary', { hex: '#2563eb', cssVar: '--color-primary' }], ['blue-600', { hex: '#2563eb', cssVar: '--color-blue-600' }]]) };
	assert.equal(nearestTokenForHex('#2563eb', t).name, 'primary');
	assert.equal(nearestTokenForHex('#2665ec', t).cssVar, '--color-primary');
	assert.equal(nearestTokenForHex('#ff0000', t), null);
});
