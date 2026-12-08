'use strict';
// marmo-drift-ignore-file
/**
 * Unit tests for every built-in drift rule: positive cases and the
 * false-positive cases each rule must leave alone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { scanText } = require('../src/drift/scan.js');

const TOKENS = (() => {
	const t = { mode: 'tokens', colors: ['background', 'foreground', 'primary', 'primary-foreground', 'destructive', 'muted', 'muted-foreground', 'border', 'success', 'warning'], sources: ['app/globals.css'] };
	Object.defineProperty(t, 'values', { value: new Map([['primary', { hex: '#2563eb', cssVar: '--color-primary' }]]), enumerable: false });
	return t;
})();
const GENERIC = { mode: 'generic', colors: [], sources: [] };
const SHADCN_MAP = {
	button: { name: 'Button', from: '@/components/ui/button' },
	input: { name: 'Input', from: '@/components/ui/input' },
	select: { name: 'Select', from: '@/components/ui/select' },
	textarea: { name: 'Textarea', from: '@/components/ui/textarea' },
	dialog: { name: 'Dialog', from: '@/components/ui/dialog' },
};

function run(text, { file = 'src/app.tsx', tokens = TOKENS, componentMap = null, ruleConfig } = {}) {
	return scanText(text, { file, tokens, componentMap, ruleConfig }).findings;
}
function hits(text, rule, opts) {
	return run(text, opts).filter(f => f.rule === rule);
}

/* color/hex ------------------------------------------------------------ */

test('color/hex flags hex literals in code as errors, with 1-based line/col', () => {
	const f = hits('const a = 1;\nconst c = { color: "#ff0000" };', 'color/hex');
	assert.equal(f.length, 1);
	assert.deepEqual([f[0].line, f[0].col, f[0].value, f[0].severity], [2, 21, '#ff0000', 'error']);
	assert.equal(hits('<div className="bg-[#fff] text-[#00000080]" />', 'color/hex').length, 2);
	assert.equal(hits('const s = "#abcd";', 'color/hex').length, 1);
	assert.equal(hits('const s = "#000";', 'color/hex').length, 1);
});

test('color/hex suggests the nearest token (Tailwind arbitrary -> utility, else var())', () => {
	assert.equal(hits('<i className="bg-[#2563eb]" />', 'color/hex')[0].suggestion, 'bg-primary');
	assert.equal(hits('const c = "#2564ea";', 'color/hex')[0].suggestion, 'var(--color-primary)');
	assert.equal(hits('const c = "#00ff00";', 'color/hex')[0].suggestion, null);
});

test('color/hex ignores anchors, entities, ids, issue numbers and comments', () => {
	const negatives = [
		'<a href="#abc">Top</a>',
		'<Link href="#features">x</Link>',
		'<a href={"#face"}>x</a>',
		'document.querySelector("#add")',
		'<p>&#123; &#xfff;</p>',
		'<p>Release #2048 and issue #123</p>',
		'const id = "#main";',
		'const x = "#12345";',
		'const y = "#abcdefg";',
		'// color: #ffffff',
		'/* #fff */ const a = 1;',
		'<svg><path fill="url(#grad)" /></svg>',
		'"[&_.recharts-dot[stroke=\'#fff\']]:stroke-transparent"',
		'const css = `--brand: #123456;`;',
		'const k = foo#abc;',
	];
	for (const src of negatives) assert.deepEqual(hits(src, 'color/hex'), [], src);
});

test('color/hex skips token-definition files and icon/logo SVG paint', () => {
	assert.equal(hits('export const colors = { primary: "#2563eb" };', 'color/hex', { file: 'src/theme.ts' }).length, 0);
	assert.equal(hits('export const x = "#2563eb";', 'color/hex', { file: 'src/tokens/colors.ts' }).length, 0);
	assert.equal(hits('<path fill="#FF4785" />', 'color/hex', { file: 'src/components/icons/storybook.tsx' }).length, 0);
	assert.equal(hits('ts: <SiTypescript className="text-[#3178c6]" />,', 'color/hex', { file: 'src/components/language-icons.tsx' }).length, 0);
	assert.equal(hits("vars['--color-primary'] = '#ffffff';", 'color/hex').length, 0);
	assert.equal(hits("el.style.setProperty('--brand', '#ff00aa');", 'color/hex').length, 0);
	assert.equal(hits("const style = { '--accent': '#ff00aa' };", 'color/hex').length, 0);
	assert.equal(hits('<path fill="#FF4785" />', 'color/hex', { file: 'src/components/hero.tsx' }).length, 1);
});

test('color/hex in CSS: definitions in :root/@theme/.dark are not drift, usage is', () => {
	const css = [
		':root {',
		'  --primary: #2563eb;',
		'}',
		'@theme { --color-brand: #ff00aa; }',
		'.dark { --primary: #1d4ed8; }',
		'@layer base { :root { --x: #fff; } }',
		'$brand: #123456;',
		'.card {',
		'  color: #333333;',
		'  --local: #abcdef;',
		'  background: url(#pattern);',
		'}',
		'#main { display: block; }',
		'#fff, .x { display: block; }',
	].join('\n');
	const f = hits(css, 'color/hex', { file: 'src/app.scss' });
	assert.deepEqual(
		f.map(x => [x.line, x.value]),
		[
			[9, '#333333'],
			[10, '#abcdef'],
		],
	);
});

/* color/fn ------------------------------------------------------------- */

test('color/fn flags literal color functions', () => {
	assert.equal(hits('const s = "rgba(0, 0, 0, 0.5)";', 'color/fn').length, 1);
	assert.equal(hits('<div className="shadow-[0_1px_2px_rgba(0,0,0,0.05)]" />', 'color/fn').length, 1);
	assert.equal(hits('const c = "oklch(0.7 0.1 250)";', 'color/fn').length, 1);
	assert.equal(hits('const c = "color(display-p3 1 0 0)";', 'color/fn').length, 1);
	assert.equal(hits('.a { color: hsl(210 40% 98%); }', 'color/fn', { file: 'a.css' }).length, 1);
	assert.equal(hits('.a { color: hsl(210 40% 98%); }', 'color/fn', { file: 'a.css' })[0].severity, 'warn');
});

test('color/fn leaves token-wrapping and computed calls alone', () => {
	const negatives = [
		'const c = "hsl(var(--primary))";',
		'const c = "hsl(var(--primary) / 0.5)";',
		'const c = `rgb(${r}, ${g}, ${b})`;',
		'const c = rgb(r, g, b);',
		'chalk.color("x")',
		'const c = getColor(1);',
		'const m = "color-mix(in srgb, red 50%, blue)";',
	];
	for (const src of negatives) assert.deepEqual(hits(src, 'color/fn'), [], src);
	assert.deepEqual(hits(':root { --ring: oklch(0.7 0.1 250); }', 'color/fn', { file: 'a.css' }), []);
});

/* color/tw-palette ----------------------------------------------------- */

test('color/tw-palette warns in tokens mode with a semantic suggestion', () => {
	const f = hits('<div className="bg-blue-500 hover:text-red-600 border-slate-200 text-gray-900 text-gray-500 bg-blue-50 ring-blue-500/50" />', 'color/tw-palette');
	assert.deepEqual(
		f.map(x => [x.value, x.severity, x.suggestion]),
		[
			['bg-blue-500', 'warn', 'bg-primary'],
			['text-red-600', 'warn', 'text-destructive'],
			['border-slate-200', 'warn', 'border-border'],
			['text-gray-900', 'warn', 'text-foreground'],
			['text-gray-500', 'warn', 'text-muted-foreground'],
			['bg-blue-50', 'warn', 'bg-primary/10'],
			['ring-blue-500/50', 'warn', 'ring-primary/50'],
		],
	);
});

test('color/tw-palette keeps an explicit opacity and maps light text tints to foreground tokens', () => {
	const f = hits('<div className="from-blue-500/10 bg-violet-500/10 from-blue-200/40 bg-blue-100 text-blue-50 text-red-600 border-blue-500/[0.15]" />', 'color/tw-palette');
	assert.deepEqual(
		f.map(x => [x.value, x.suggestion]),
		[
			['from-blue-500/10', 'from-primary/10'],
			['bg-violet-500/10', 'bg-primary/10'],
			['from-blue-200/40', 'from-primary/40'],
			['bg-blue-100', 'bg-primary/10'],
			['text-blue-50', 'text-primary-foreground'],
			['text-red-600', 'text-destructive'],
			['border-blue-500/[0.15]', 'border-primary/[0.15]'],
		],
	);
});

test('color/tw-palette is info with no suggestion in generic mode', () => {
	const f = hits('<div className="bg-blue-500" />', 'color/tw-palette', { tokens: GENERIC });
	assert.deepEqual([f[0].severity, f[0].suggestion], ['info', null]);
});

test('color/tw-palette ignores semantic classes and CSS variable names', () => {
	const negatives = ['<div className="bg-primary text-muted-foreground border-border" />', 'const v = "var(--color-blue-500)";', '<div className="bg-blue-500x" />', '<div className="xbg-blue-500" />'];
	for (const src of negatives) assert.deepEqual(hits(src, 'color/tw-palette'), [], src);
});

/* color/white-black ---------------------------------------------------- */

test('color/white-black is info and suggests surface tokens', () => {
	const f = hits('<div className="bg-white text-black border-black/10" />', 'color/white-black');
	assert.deepEqual(
		f.map(x => [x.value, x.severity, x.suggestion]),
		[
			['bg-white', 'info', 'bg-background'],
			['text-black', 'info', 'text-foreground'],
			['border-black/10', 'info', 'border-border'],
		],
	);
	assert.deepEqual(hits('<div className="bg-whitesmoke text-white-ish" />', 'color/white-black'), []);
});

/* spacing / type / radius / shadow / z / motion ------------------------ */

test('spacing/arbitrary-px flags px/rem spacing with nearest scale step', () => {
	const f = hits('<div className="p-[13px] -mt-[3px] gap-[1rem] top-[1px] space-y-[10px]" />', 'spacing/arbitrary-px');
	assert.deepEqual(
		f.map(x => [x.value, x.suggestion]),
		[
			['p-[13px]', 'p-3'],
			['-mt-[3px]', '-mt-0.5'],
			['gap-[1rem]', 'gap-4'],
			['top-[1px]', 'top-px'],
			['space-y-[10px]', 'space-y-2.5'],
		],
	);
	assert.deepEqual(hits('<div className="p-4 w-[13px] h-[20px] max-w-[300px] p-[calc(1rem+2px)]" />', 'spacing/arbitrary-px'), []);
});

test('type/arbitrary-size, radius/arbitrary, shadow/arbitrary, z/arbitrary, motion/duration-literal', () => {
	const line = '<div className="text-[15px] rounded-[10px] rounded-t-[4px] shadow-[0_2px_4px_#0003] z-[999] duration-[350ms] delay-[1s]" />';
	const f = run(line);
	const pick = rule => f.filter(x => x.rule === rule).map(x => [x.value, x.suggestion]);
	assert.deepEqual(pick('type/arbitrary-size'), [['text-[15px]', 'text-sm']]);
	assert.deepEqual(pick('radius/arbitrary'), [
		['rounded-[10px]', 'rounded-lg'],
		['rounded-t-[4px]', 'rounded-t-sm'],
	]);
	assert.deepEqual(pick('shadow/arbitrary'), [['shadow-[0_2px_4px_#0003]', null]]);
	assert.deepEqual(pick('z/arbitrary'), [['z-[999]', 'z-50']]);
	assert.deepEqual(pick('motion/duration-literal'), [
		['duration-[350ms]', 'duration-300'],
		['delay-[1s]', 'delay-1000'],
	]);
});

test('arbitrary-value rules ignore token references and scale classes', () => {
	const src = '<div className="text-sm text-[length:var(--x)] text-[var(--fs)] text-[0.875em] rounded-[inherit] rounded-md rounded-[var(--radius)] shadow-md shadow-[var(--shadow-lg)] z-50 z-[var(--z)] duration-200 duration-[var(--d)]" />';
	assert.deepEqual(run(src), []);
});

/* CSS declaration rules ------------------------------------------------ */

test('css rules flag px font sizes, radii, literal shadows and durations', () => {
	const css = [
		'.a {',
		'  font-size: 15px;',
		'  border-radius: 10px;',
		'  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);',
		'  transition: opacity 250ms ease;',
		'  animation-duration: 1.5s;',
		'}',
	].join('\n');
	const f = run(css, { file: 'src/a.css' });
	const ids = f.map(x => x.rule);
	for (const id of ['css/font-size-px', 'css/radius-px', 'css/box-shadow-literal', 'motion/duration-literal', 'color/fn']) assert.ok(ids.includes(id), id);
	assert.equal(f.filter(x => x.rule === 'motion/duration-literal').length, 2);
	assert.equal(f.find(x => x.rule === 'css/font-size-px').line, 2);
});

test('css rules accept tokens, zero values and pill radii', () => {
	const css = [
		'.a {',
		'  font-size: var(--text-sm);',
		'  font-size: 1rem;',
		'  border-radius: 9999px;',
		'  border-radius: 0px;',
		'  border-radius: var(--radius-md);',
		'  box-shadow: none;',
		'  box-shadow: var(--shadow-md);',
		'  box-shadow: 0 0 0 1px var(--ring);',
		'  transition: opacity var(--duration-fast) ease;',
		'  transition: none 0s;',
		'}',
		'/* font-size: 13px; */',
	].join('\n');
	assert.deepEqual(run(css, { file: 'src/a.css' }), []);
});

test('Tailwind utilities are checked inside CSS @apply, not in selectors', () => {
	const css = '.btn { @apply bg-blue-600 px-[22px]; }\n.bg-blue-500 { color: red; }';
	const f = run(css, { file: 'src/a.css' });
	assert.deepEqual(
		f.map(x => [x.rule, x.value]),
		[
			['color/tw-palette', 'bg-blue-600'],
			['spacing/arbitrary-px', 'px-[22px]'],
		],
	);
});

/* element/raw-control -------------------------------------------------- */

test('element/raw-control flags raw controls only when a component map exists', () => {
	const src = '<form>\n  <button onClick={go}>Go</button>\n  <input name="q" />\n  <select>\n  <textarea />\n  <dialog open>\n</form>';
	assert.deepEqual(hits(src, 'element/raw-control'), []);
	const f = hits(src, 'element/raw-control', { componentMap: SHADCN_MAP });
	assert.deepEqual(
		f.map(x => [x.line, x.value, x.severity]),
		[
			[2, '<button>', 'warn'],
			[3, '<input>', 'warn'],
			[4, '<select>', 'warn'],
			[5, '<textarea>', 'warn'],
			[6, '<dialog>', 'warn'],
		],
	);
	assert.match(f[0].message, /Button from "@\/components\/ui\/button"/);
});

test('element/raw-control skips hidden inputs, strings, .ts files and the component implementation', () => {
	const opts = { componentMap: SHADCN_MAP };
	assert.deepEqual(hits('<input type="hidden" name="a" />', 'element/raw-control', opts), []);
	assert.deepEqual(hits("const label = 'never a raw <button> here';", 'element/raw-control', opts), []);
	assert.deepEqual(hits('const html = "<button>";', 'element/raw-control', { ...opts, file: 'src/x.ts' }), []);
	assert.deepEqual(hits('<Button>ok</Button> <buttonGroup />', 'element/raw-control', opts), []);
	const impl = 'export function Button(props) {\n  return <button {...props} />;\n}';
	assert.deepEqual(hits(impl, 'element/raw-control', opts), []);
});

/* regressions found by the public-repo proof scans ------------------- */

test('spacing/arbitrary-px keeps the sign when the minus is inside the brackets', () => {
	const f = hits('<div className="left-[-200px] -top-[8px] -mt-[-8px] mt-[-1px] inset-[0px]" />', 'spacing/arbitrary-px');
	assert.deepEqual(
		f.map(x => [x.value, x.suggestion]),
		[
			['left-[-200px]', '-left-48'],
			['-top-[8px]', '-top-2'],
			['-mt-[-8px]', 'mt-2'],
			['mt-[-1px]', '-mt-px'],
			['inset-[0px]', 'inset-0'],
		],
	);
});

test('z/arbitrary rounds small positive layers up, not down to z-0', () => {
	const f = hits('<div className="z-[1] z-[15] z-[0] z-[999]" />', 'z/arbitrary');
	assert.deepEqual(
		f.map(x => [x.value, x.suggestion]),
		[
			['z-[1]', 'z-10'],
			['z-[15]', 'z-20'],
			['z-[0]', 'z-0'],
			['z-[999]', 'z-50'],
		],
	);
});

test('element/raw-control skips raw elements styled with the cva variants helper', () => {
	const opts = { componentMap: SHADCN_MAP };
	assert.deepEqual(hits('<button className={cn(buttonVariants())} disabled={x}>', 'element/raw-control', opts), []);
	const multi = '<button\n  type="submit"\n  onClick={() => go()}\n  className={cn(buttonVariants({ variant }), className)}\n>\n  Save\n</button>';
	assert.deepEqual(hits(multi, 'element/raw-control', opts), []);
	// A variants call in a later element does not excuse this one.
	const later = '<button onClick={go}>\n  Go\n</button>\n<a className={buttonVariants()}>x</a>';
	assert.equal(hits(later, 'element/raw-control', opts).length, 1);
	// Another component's helper does not count.
	assert.equal(hits('<button className={badgeVariants()}>', 'element/raw-control', opts).length, 1);
});

test('generated OG / icon images (Satori) report every built-in finding as info', () => {
	const og = 'import { ImageResponse } from "next/og";\nexport default function Image() {\n  return new ImageResponse(<div style={{ color: "#ff0000", background: "rgb(0,0,0)" }} tw="text-[80px] bg-blue-500" />);\n}';
	for (const file of ['app/opengraph-image.tsx', 'app/blog/[slug]/twitter-image.tsx', 'src/app/apple-icon.tsx', 'app/api/og/route.tsx', 'lib/og.tsx']) {
		const f = run(og, { file });
		assert.ok(f.length >= 3, file);
		assert.deepEqual([...new Set(f.map(x => x.severity))], ['info'], file);
	}
	// By file name alone (no ImageResponse in the file).
	assert.deepEqual([...new Set(run('const c = "#ff0000";', { file: 'app/opengraph-image.tsx' }).map(x => x.severity))], ['info']);
	// Ordinary components and a components/icon.tsx are unaffected.
	assert.equal(run('const c = "rgb(255,0,0)";', { file: 'components/icon.tsx' })[0].severity, 'warn');
	assert.equal(run('const c = "#ff0000";', { file: 'components/card.tsx' })[0].severity, 'error');
	assert.equal(run('<div className="text-[80px]" />', { file: 'app/page.tsx' })[0].severity, 'warn');
	// A configured severity still wins.
	assert.equal(run('const c = "#ff0000";', { file: 'app/opengraph-image.tsx', ruleConfig: { 'color/hex': 'error' } })[0].severity, 'error');
});

test('motion/duration-literal in CSS reports the whole value, keyframe name included', () => {
	const f = hits('.s { animation: spinner 1.2s linear infinite; }', 'motion/duration-literal', { file: 'src/a.module.css' });
	assert.equal(f.length, 1);
	assert.equal(f[0].value, 'animation: spinner 1.2s linear infinite');
});

/* config overrides and inline ignores --------------------------------- */

test('config rule overrides change severity or turn rules off', () => {
	const src = '<div className="bg-[#fff] p-[13px]" />';
	const f = run(src, { ruleConfig: { 'color/hex': 'warn', 'spacing/arbitrary-px': 'off' } });
	assert.deepEqual(
		f.map(x => [x.rule, x.severity]),
		[['color/hex', 'warn']],
	);
});

test('inline ignore comments: next line, rule-scoped, and whole file', () => {
	const src = [
		'// marmo-drift-ignore-next-line',
		'const a = "#ff0000";',
		'{/* marmo-drift-ignore-next-line color/hex */}',
		'<div className="bg-[#ff0000] p-[3px]" />',
		'const b = "#00ff00";',
	].join('\n');
	const f = run(src);
	assert.deepEqual(
		f.map(x => [x.line, x.rule]),
		[
			[4, 'spacing/arbitrary-px'],
			[5, 'color/hex'],
		],
	);
	const css = '/* marmo-drift-ignore-next-line */\n.a { color: #fff; }\n.b { color: #000; }';
	assert.deepEqual(run(css, { file: 'a.css' }).map(x => x.line), [3]);
	const r = scanText('// marmo-drift-ignore-file\nconst a = "#ff0000";', { file: 'a.ts', tokens: TOKENS });
	assert.equal(r.ignoredFile, true);
	assert.deepEqual(r.findings, []);
});

test('pro extraRules run per line and honor ignores and config', () => {
	const extraRules = [
		{
			id: 'custom/legacy-card',
			severity: 'error',
			message: 'Use <Card> from @acme/ui',
			test(line) {
				const i = line.indexOf('LegacyCard');
				return i === -1 ? [] : [{ col: i + 1, value: 'LegacyCard', suggestion: 'Card' }];
			},
		},
		{ id: 'custom/throws', test() { throw new Error('boom'); } },
	];
	const src = '<LegacyCard />\n// marmo-drift-ignore-next-line custom/legacy-card\n<LegacyCard />';
	const f = scanText(src, { file: 'a.tsx', tokens: TOKENS, extraRules }).findings;
	assert.deepEqual(
		f.map(x => [x.line, x.col, x.rule, x.severity, x.message, x.suggestion]),
		[[1, 2, 'custom/legacy-card', 'error', 'Use <Card> from @acme/ui', 'Card']],
	);
	const off = scanText(src, { file: 'a.tsx', tokens: TOKENS, extraRules, ruleConfig: { 'custom/legacy-card': 'off' } }).findings;
	assert.deepEqual(off, []);
});

test('findings follow the shared Finding shape', () => {
	const [f] = run('const c = "#ff0000";');
	assert.deepEqual(Object.keys(f).sort(), ['col', 'file', 'line', 'message', 'rule', 'severity', 'suggestion', 'value']);
	assert.equal(f.file, 'src/app.tsx');
	assert.equal(typeof f.message, 'string');
});
