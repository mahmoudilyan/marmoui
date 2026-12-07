'use strict';
// marmo-drift-ignore-file  (rule tables and examples contain the literals they detect)
/**
 * Built-in drift rules (free, MIT).
 *
 * Two kinds of checks:
 *   - line rules: run on each comment-blanked line of a code file
 *     (.tsx/.jsx/.ts/.js) and on `@apply` lines in CSS. They return matches
 *     with a 0-based column.
 *   - css rules: run on parsed CSS/SCSS declarations (see source.js), so they
 *     know the property and the enclosing selectors (token definitions in
 *     :root / @theme / .dark are never flagged).
 *
 * Every rule has metadata used by the reports (title, how-to-fix, docs anchor).
 * Severities: "error" | "warn" | "info". Score weights: error 3, warn 1, info 0.
 */

const { suggestForPalette, nearestTokenForHex, isTokenScopeSelector } = require('./tokens.js');

const DOCS_BASE = 'https://www.marmoui.com/docs/tools/drift';

/* ------------------------------------------------------------------ */
/* Shared patterns                                                     */
/* ------------------------------------------------------------------ */

const PALETTE =
	'slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOR_UTIL =
	'bg|text|border(?:-[xytrblse])?|ring|ring-offset|fill|stroke|outline|decoration|divide|from|via|to|caret|placeholder|accent|shadow';
const OPACITY = '(?:\\/(?:\\d{1,3}|\\[[^\\]\\s]+\\]))?';
// Tailwind class boundary: not preceded by a word char or "-" (variants "hover:" and "!" are fine).
const B = '(?<![\\w-])';
const E = '(?![\\w-])';

const HEX_RE = /(?<![\w&#$\\-])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
// "_" is allowed before: it is a space inside Tailwind arbitrary values (shadow-[0_1px_rgba(…)]).
const COLOR_FN_RE = /(?<![A-Za-z0-9.$-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g;
const PALETTE_RE = new RegExp(`${B}(${COLOR_UTIL})-(${PALETTE})-(50|[1-9]00|950)${OPACITY}${E}`, 'g');
const WHITE_BLACK_RE = new RegExp(`${B}(${COLOR_UTIL})-(white|black)${OPACITY}${E}`, 'g');
const SPACING_RE = new RegExp(
	`${B}(-?)((?:scroll-)?[pm][xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|left|right|bottom|start|end)-\\[(-?\\d*\\.?\\d+)(px|rem)\\]${E}`,
	'g',
);
// em sizes are relative to the parent (inline code, icons) and are not flagged.
const TEXT_SIZE_RE = new RegExp(`${B}text-\\[(\\d*\\.?\\d+)(px|rem)\\]`, 'g');
const RADIUS_RE = new RegExp(`${B}rounded(?:-(?:tl|tr|bl|br|ss|se|es|ee|[trblse]))?-\\[([^\\]\\s]+)\\]`, 'g');
const SHADOW_RE = new RegExp(`${B}shadow-\\[([^\\]\\s]+)\\]`, 'g');
const Z_RE = new RegExp(`${B}-?z-\\[(-?\\d+)\\]`, 'g');
const DURATION_RE = new RegExp(`${B}(duration|delay)-\\[([^\\]\\s]+)\\]`, 'g');
const RAW_CONTROL_RE = /<(button|input|select|textarea|dialog)(?=[\s>/]|$)/g;

/**
 * Icon / logo / illustration files: brand marks keep their official hex colors.
 * Matched by file name or by a dedicated folder only, so `icon-button.tsx`,
 * `brand-card.tsx` or `app/branding/page.tsx` are still scanned:
 *   icons/…, logos/…, illustrations/…, svgs/…, flags/…, brand-assets/…
 *   icon.tsx, icons.ts, logo.tsx, github-logo.tsx, check.icon.tsx, GithubIcon.tsx, AcmeLogo.tsx
 */
const ICON_DIR_RE = /(?:^|\/)(?:icons?|logos?|illustrations?|svgs?|flags?|brand-assets)\//i;
const ICON_NAME_RE = /(?:^|\/)(?:[\w.-]*[-_.])?(?:icons?|logos?|illustrations?|flags?|logomarks?)\.[cm]?[jt]sx?$/i;
const ICON_PASCAL_RE = /(?:^|\/)[A-Za-z0-9]*(?:Icon|Logo|Logomark|Illustration)s?\.[cm]?[jt]sx?$/;

function isIconFile(file) {
	return ICON_DIR_RE.test(file) || ICON_NAME_RE.test(file) || ICON_PASCAL_RE.test(file);
}

/** How far back the context checks look from a match (keeps long lines linear). */
const CONTEXT_WINDOW = 256;

function contextBefore(line, index) {
	return line.slice(Math.max(0, index - CONTEXT_WINDOW), index);
}

/** Hex-letter words that show up as ids/anchors ("#add", "#face") rather than colors. */
const HEX_WORDS = new Set([
	'add', 'bad', 'bed', 'cab', 'dab', 'fab', 'fad', 'fed', 'ace', 'face', 'fade', 'beef', 'dead', 'deaf', 'cafe',
	'feed', 'bead', 'babe', 'abba', 'dace', 'ebb', 'deed', 'aced', 'bee', 'cede', 'dad', 'decade', 'facade', 'efface',
	'accede', 'deface', 'beaded', 'bedded', 'decaf', 'faded',
]);

/* ------------------------------------------------------------------ */
/* Suggestion helpers                                                  */
/* ------------------------------------------------------------------ */

const SPACING_SCALE = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96];
const TEXT_SCALE = [
	['xs', 12], ['sm', 14], ['base', 16], ['lg', 18], ['xl', 20], ['2xl', 24], ['3xl', 30], ['4xl', 36], ['5xl', 48], ['6xl', 60], ['7xl', 72], ['8xl', 96], ['9xl', 128],
];
const RADIUS_SCALE = [['none', 0], ['xs', 2], ['sm', 4], ['md', 6], ['lg', 8], ['xl', 12], ['2xl', 16], ['3xl', 24], ['4xl', 32]];
const Z_SCALE = [0, 10, 20, 30, 40, 50];

function toPx(num, unit) {
	const n = parseFloat(num);
	if (Number.isNaN(n)) return null;
	return unit === 'rem' || unit === 'em' ? n * 16 : n;
}

function nearest(list, value, pick = x => x) {
	let best = list[0];
	for (const item of list) if (Math.abs(pick(item) - value) < Math.abs(pick(best) - value)) best = item;
	return best;
}

/**
 * Scale class for an arbitrary spacing value. The sign can sit before the
 * utility (`-mt-[8px]`) or inside the brackets (`left-[-200px]`); both, or
 * neither, give a positive value.
 */
function spacingSuggestion(neg, util, px) {
	const negative = (neg === '-') !== (px < 0);
	const sign = negative ? '-' : '';
	const abs = Math.abs(px);
	if (abs === 0) return `${util}-0`;
	if (abs === 1) return `${sign}${util}-px`;
	return `${sign}${util}-${nearest(SPACING_SCALE, abs / 4)}`;
}

/** Explicit opacity modifier at the end of a utility class ("/10", "/[0.15]"), or "". */
function opacitySuffix(cls) {
	const m = /\/(?:\d{1,3}|\[[^\]\s]+\])$/.exec(cls);
	return m ? m[0] : '';
}

/**
 * Keep the author's explicit opacity on a palette suggestion: `bg-violet-500/10`
 * becomes `bg-primary/10`, not `bg-primary`. Without one, the suggestion's own
 * tint (for light shades) stands.
 */
function withOpacity(suggestion, cls) {
	const own = opacitySuffix(cls);
	if (!suggestion || !own) return suggestion;
	return suggestion.replace(/\/(?:\d{1,3}|\[[^\]\s]+\])$/, '') + own;
}

/** Semantic replacement for white/black utilities when the project has such a token. */
function whiteBlackSuggestion(util, which, tokens) {
	if (!tokens || tokens.mode !== 'tokens') return null;
	const set = new Set(tokens.colors);
	const options =
		util === 'bg'
			? which === 'white'
				? ['background', 'panel', 'card', 'surface']
				: ['foreground', 'inverse']
			: util === 'text'
				? which === 'white'
					? ['primary-foreground', 'primary-contrast', 'ink-white', 'background']
					: ['foreground', 'ink-dark', 'ink']
				: util.startsWith('border') || util === 'divide' || util === 'ring'
					? ['border', 'input']
					: [];
	for (const o of options) if (set.has(o)) return `${util}-${o}`;
	return null;
}

/**
 * Incremental quote tracker for one line: `at(index)` is true when `index`
 * falls inside a '…', "…" or `…` literal opened on this line. Indices must be
 * queried in increasing order (as matchAll yields them), so the whole line is
 * walked once no matter how many matches it has.
 */
function quoteTracker(line) {
	let i = 0;
	let quote = null;
	return {
		at(index) {
			for (; i < index; i++) {
				const ch = line[i];
				if (quote) {
					if (ch === '\\') i++;
					else if (ch === quote) quote = null;
				} else if (ch === '"' || ch === "'" || ch === '`') {
					quote = ch;
				}
			}
			return quote !== null;
		},
	};
}

/** True when `index` falls inside a '…', "…" or `…` literal opened on this line. */
function insideQuotedString(line, index) {
	return quoteTracker(line).at(index);
}

/** Return the parenthesised argument text starting at `open` ("(" index), or null. */
function readArgs(line, open) {
	let depth = 0;
	for (let i = open; i < line.length; i++) {
		if (line[i] === '(') depth++;
		else if (line[i] === ')') {
			depth--;
			if (depth === 0) return line.slice(open + 1, i);
		}
	}
	return null;
}

/** True when a color function call is a real literal color (not var()/template/variable args). */
function isLiteralColorFn(fn, args) {
	if (args == null) return true; // unterminated on this line: assume literal (multi-line CSS value)
	const a = args.trim();
	if (!a) return false;
	if (/var\(|\$\{|theme\(|\$[\w-]|calc\(--/.test(a)) return false;
	if (fn === 'color') return /^[a-z][\w-]*\s+-?[\d.]/i.test(a);
	if (/^from\s/.test(a)) return true;
	return /^[-+]?[\d.#]/.test(a) || /^none\b/.test(a);
}

/* ------------------------------------------------------------------ */
/* Rule metadata                                                       */
/* ------------------------------------------------------------------ */

/**
 * @typedef {object} RuleMeta
 * @property {string} id
 * @property {string} title
 * @property {"error"|"warn"|"info"} severity  default severity (tokens mode)
 * @property {string} description
 * @property {string} howToFix                 short, actionable, agent-readable
 */

/** @type {RuleMeta[]} */
const RULE_META = [
	{
		id: 'color/hex',
		title: 'Hex color literal',
		severity: 'error',
		description: 'A hard-coded hex color outside a token definition (:root, @theme, .dark, a tokens/theme file).',
		howToFix:
			'Replace the hex with the matching color token: a semantic Tailwind class (`bg-primary`, `text-muted-foreground`) or `var(--color-…)` in CSS. If no token fits, add one to the theme (`@theme` / `:root`) and reference it.',
	},
	{
		id: 'color/fn',
		title: 'Literal color function',
		severity: 'warn',
		description: 'rgb()/hsl()/oklch()/lab()/color() with literal channel values outside a token definition.',
		howToFix:
			'Use a color token instead of literal channels. Wrapping a token is fine: `hsl(var(--primary))`, `oklch(from var(--color-primary) l c h / 0.5)`, or a Tailwind opacity modifier (`bg-primary/50`).',
	},
	{
		id: 'color/tw-palette',
		title: 'Tailwind palette color',
		severity: 'warn',
		description: 'A raw Tailwind palette step (`bg-blue-500`, `text-slate-900/50`) where the project defines semantic color tokens.',
		howToFix:
			'Swap the palette step for the semantic token with the same intent: `bg-primary`, `text-muted-foreground`, `border-border`, `bg-destructive`. The suggestion column names the closest token found in the project theme.',
	},
	{
		id: 'color/white-black',
		title: 'White/black utility',
		severity: 'info',
		description: '`bg-white`, `text-black` and similar bypass light/dark theming.',
		howToFix:
			'Use the surface and foreground tokens (`bg-background`, `bg-card`, `text-foreground`, `text-primary-foreground`) so dark mode and themes work.',
	},
	{
		id: 'spacing/arbitrary-px',
		title: 'Arbitrary spacing value',
		severity: 'warn',
		description: 'Arbitrary px/rem spacing (`p-[13px]`, `gap-[7px]`, `top-[3px]`) instead of the spacing scale.',
		howToFix: 'Use the nearest spacing-scale step (`p-3`, `gap-2`). 1 step = 0.25rem = 4px. If the design really needs a new value, add a spacing token.',
	},
	{
		id: 'type/arbitrary-size',
		title: 'Arbitrary font size',
		severity: 'warn',
		description: 'Arbitrary text size (`text-[15px]`) instead of the type scale.',
		howToFix: 'Use the type scale (`text-sm`, `text-base`, …) or the project text-style classes. Add a type token if a size is genuinely missing.',
	},
	{
		id: 'radius/arbitrary',
		title: 'Arbitrary border radius',
		severity: 'warn',
		description: 'Arbitrary radius (`rounded-[10px]`) instead of the radius tokens.',
		howToFix: 'Use a radius token (`rounded-md`, `rounded-lg`, `rounded-full`).',
	},
	{
		id: 'shadow/arbitrary',
		title: 'Arbitrary shadow',
		severity: 'warn',
		description: 'Arbitrary box shadow (`shadow-[0_2px_8px_rgba(0,0,0,.1)]`).',
		howToFix: 'Use an elevation token (`shadow-sm`, `shadow-md`, or the project shadow utilities). Define a new shadow token in the theme if needed.',
	},
	{
		id: 'z/arbitrary',
		title: 'Arbitrary z-index',
		severity: 'warn',
		description: 'Arbitrary z-index (`z-[999]`) instead of the z-index scale.',
		howToFix: 'Use the z-index scale (`z-10` … `z-50`) or named layer tokens (dropdown, modal, toast). Overlay components usually manage their own layer.',
	},
	{
		id: 'motion/duration-literal',
		title: 'Literal motion duration',
		severity: 'warn',
		description: 'Arbitrary `duration-[…]`/`delay-[…]` classes, or ms/s literals in CSS transition/animation declarations.',
		howToFix: 'Use the duration scale (`duration-150`, `duration-200`) or motion tokens (`var(--duration-fast)`), so motion stays consistent and respects reduced-motion settings.',
	},
	{
		id: 'css/font-size-px',
		title: 'px font-size in CSS',
		severity: 'warn',
		description: '`font-size: 15px` in a stylesheet.',
		howToFix: 'Use a type token (`font-size: var(--text-sm)`) or rem from the type scale.',
	},
	{
		id: 'css/radius-px',
		title: 'px border-radius in CSS',
		severity: 'warn',
		description: '`border-radius: 10px` in a stylesheet.',
		howToFix: 'Use a radius token (`border-radius: var(--radius-md)`).',
	},
	{
		id: 'css/box-shadow-literal',
		title: 'Literal box-shadow in CSS',
		severity: 'warn',
		description: 'A `box-shadow` built from literal offsets and colors.',
		howToFix: 'Use a shadow token (`box-shadow: var(--shadow-md)`). Define the elevation once in the theme.',
	},
	{
		id: 'element/raw-control',
		title: 'Raw form/dialog element',
		severity: 'warn',
		description: 'A raw `<button>`, `<input>`, `<select>`, `<textarea>` or `<dialog>` in a project that has a component library.',
		howToFix: 'Render the design-system component named in the message (for example `<Button>` instead of `<button>`), keeping the same props and handlers.',
	},
];

/**
 * Rules about the scan itself, not about drift in the code. They are not
 * built-in line/CSS rules and are not listed in RULE_META (the free rule
 * table); the engine emits them only when asked (Pro: --report-unused-ignores).
 */
const META_RULES = [
	{
		id: 'meta/unused-ignore',
		title: 'Unused ignore comment',
		severity: 'warn',
		description: 'A `marmo-drift-ignore-next-line` or `marmo-drift-ignore-file` comment that suppressed nothing (reported with --report-unused-ignores).',
		howToFix: 'Delete the comment, or the rule ids in it that matched nothing. Stale ignores hide new drift that lands on that line later.',
	},
];

const RULE_BY_ID = new Map([...RULE_META, ...META_RULES].map(r => [r.id, r]));

function ruleAnchor(id) {
	return id.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
}

function ruleHelpUri(id) {
	return `${DOCS_BASE}#${ruleAnchor(id)}`;
}

/* ------------------------------------------------------------------ */
/* Line rules (code files and CSS @apply lines)                        */
/* ------------------------------------------------------------------ */

/**
 * Each line rule: {id, appliesTo: "code"|"utility", check(line, ctx) -> [{index, value, suggestion?, message?, severity?}]}
 * "utility" rules are Tailwind class checks: they run on code lines and on
 * CSS `@apply` lines. "code" rules run on code lines only.
 *
 * ctx: {file, ext, isJsx, isTokenFile, tokens, componentMap, definedComponents}
 */
const LINE_RULES = [
	{
		id: 'color/hex',
		appliesTo: 'code',
		check(line, ctx) {
			// Token files define colors; icon/logo files carry official brand colors.
			if (ctx.isTokenFile || isIconFile(ctx.file)) return [];
			const out = [];
			for (const m of line.matchAll(HEX_RE)) {
				const digits = m[1];
				// Only a bounded window before the match is inspected: one long line
				// of literals must not make the scan quadratic.
				const before = contextBefore(line, m.index);
				// Anchors / routes / selectors: href="#abc", to="/docs/#top", querySelector('#add')
				if (/\b(?:href|to|id|htmlFor|for|xlinkHref|xlink:href|target|path|pathname|hash|anchor|scrollTo|selector|url|link)\s*[=:]\s*\{?\s*(?:["'`][^"'`\s]*)?$/.test(before)) continue;
				if (/(?:querySelector(?:All)?|getElementById|closest|matches|location\.hash\s*=)\s*\(?\s*["'`]$/.test(before)) continue;
				// A "#" right after "/" is a URL fragment ("/docs/#abc"), never a color.
				if (before.endsWith('/')) continue;
				// url(#gradient) and attribute selectors [stroke='#ccc'] (targets third-party markup)
				if (/url\(\s*["']?$/.test(before)) continue;
				if (/\[[\w-]+[~|^$*]?=\s*["']?$/.test(before)) continue;
				// "#123" in prose is an issue/order number, not a color. All-digit
				// literals count only when 6/8 long or a repeated digit (#000, #333),
				// and, unless repeated, only in a color position (after "[", ":", "(",
				// ",", "=", an opening quote or a CSS length): "see PR #123456" is prose.
				if (/^\d+$/.test(digits)) {
					const repeated = /^(\d)\1+$/.test(digits);
					if (!(digits.length >= 6 || repeated)) continue;
					if (!repeated && !/(?:[[:(,=]|["'`]|\d(?:px|r?em|%)?)\s*$/.test(before)) continue;
				}
				if (/^[a-f]+$/i.test(digits) && HEX_WORDS.has(digits.toLowerCase()) && !/[[:]\s*$/.test(before)) continue;
				// CSS custom property definitions inside CSS-in-JS / template literals.
				if (/--[\w-]+\s*:\s*$/.test(before)) continue;
				// Setting a CSS custom property from JS is a token definition:
				// style.setProperty('--x', '#fff'), vars['--x'] = '#fff', {'--x': '#fff'}
				if (/--[\w-]+["'`]\]?\s*[=,:]\s*["'`]$/.test(before)) continue;
				const value = m[0];
				// HTML inside a string (style="color: #374151" in an email template)
				// and server email/API modules need literal colors: report as info.
				const htmlString = /\bstyle=\\?["'][^"'<>]*$/.test(before);
				out.push({ index: m.index, value, suggestion: hexSuggestion(value, before, ctx), severity: htmlString || ctx.isEmailFile ? 'info' : undefined });
			}
			return out;
		},
	},
	{
		id: 'color/fn',
		appliesTo: 'code',
		check(line, ctx) {
			if (ctx.isTokenFile) return [];
			const out = [];
			for (const m of line.matchAll(COLOR_FN_RE)) {
				const open = m.index + m[0].length - 1;
				const args = readArgs(line, open);
				if (!isLiteralColorFn(m[1], args)) continue;
				const before = contextBefore(line, m.index);
				if (/--[\w-]+\s*:\s*$/.test(before)) continue;
				const value = args == null ? line.slice(m.index, m.index + 80).trim() : `${m[1]}(${args})`;
				const htmlString = /\bstyle=\\?["'][^"'<>]*$/.test(before);
				out.push({ index: m.index, value, suggestion: null, severity: htmlString || ctx.isEmailFile ? 'info' : undefined });
			}
			return out;
		},
	},
	{
		id: 'color/tw-palette',
		appliesTo: 'utility',
		check(line, ctx) {
			const out = [];
			for (const m of line.matchAll(PALETTE_RE)) {
				const generic = !ctx.tokens || ctx.tokens.mode !== 'tokens';
				out.push({
					index: m.index,
					value: m[0],
					severity: generic ? 'info' : undefined,
					suggestion: generic ? null : withOpacity(suggestForPalette(m[1], m[2], ctx.tokens, m[3]), m[0]),
				});
			}
			return out;
		},
	},
	{
		id: 'color/white-black',
		appliesTo: 'utility',
		check(line, ctx) {
			const out = [];
			for (const m of line.matchAll(WHITE_BLACK_RE)) {
				out.push({ index: m.index, value: m[0], suggestion: whiteBlackSuggestion(m[1], m[2], ctx.tokens) });
			}
			return out;
		},
	},
	{
		id: 'spacing/arbitrary-px',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(SPACING_RE)) {
				const px = toPx(m[3], m[4]);
				out.push({ index: m.index, value: m[0], suggestion: px == null ? null : spacingSuggestion(m[1], m[2], px) });
			}
			return out;
		},
	},
	{
		id: 'type/arbitrary-size',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(TEXT_SIZE_RE)) {
				const px = toPx(m[1], m[2]);
				out.push({ index: m.index, value: m[0], suggestion: px == null ? null : `text-${nearest(TEXT_SCALE, px, x => x[1])[0]}` });
			}
			return out;
		},
	},
	{
		id: 'radius/arbitrary',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(RADIUS_RE)) {
				const v = m[1];
				if (/var\(|^--|theme\(|^(?:inherit|initial|unset|revert)$/.test(v)) continue;
				const lit = /^(-?\d*\.?\d+)(px|rem)$/.exec(v);
				let suggestion = null;
				if (lit) {
					const px = toPx(lit[1], lit[2]);
					const side = m[0].slice('rounded'.length, m[0].indexOf('-['));
					suggestion = px >= 999 ? `rounded${side}-full` : `rounded${side}-${nearest(RADIUS_SCALE, px, x => x[1])[0]}`;
				} else if (/^(?:50%|9999px|100%)$/.test(v)) {
					suggestion = 'rounded-full';
				}
				out.push({ index: m.index, value: m[0], suggestion });
			}
			return out;
		},
	},
	{
		id: 'shadow/arbitrary',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(SHADOW_RE)) {
				if (/^var\([^)]*\)$/.test(m[1]) || /^--/.test(m[1])) continue;
				out.push({ index: m.index, value: m[0], suggestion: null });
			}
			return out;
		},
	},
	{
		id: 'z/arbitrary',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(Z_RE)) {
				const n = parseInt(m[1], 10);
				// Round up so the layer stays above whatever it was meant to cover (z-[1] -> z-10, not z-0).
				const step = n <= 0 ? 0 : Z_SCALE.find(z => z >= n) ?? 50;
				out.push({ index: m.index, value: m[0], suggestion: n < 0 ? null : `z-${step}` });
			}
			return out;
		},
	},
	{
		id: 'motion/duration-literal',
		appliesTo: 'utility',
		check(line) {
			const out = [];
			for (const m of line.matchAll(DURATION_RE)) {
				if (/var\(|^--/.test(m[2])) continue;
				const lit = /^(\d*\.?\d+)(ms|s)$/.exec(m[2]);
				let suggestion = null;
				if (lit) {
					const ms = lit[2] === 's' ? parseFloat(lit[1]) * 1000 : parseFloat(lit[1]);
					suggestion = `${m[1]}-${nearest([75, 100, 150, 200, 300, 500, 700, 1000], ms)}`;
				}
				out.push({ index: m.index, value: m[0], suggestion });
			}
			return out;
		},
	},
	{
		id: 'element/raw-control',
		appliesTo: 'code',
		check(line, ctx) {
			if (!ctx.isJsx || !ctx.componentMap) return [];
			const out = [];
			const quotes = quoteTracker(line);
			for (const m of line.matchAll(RAW_CONTROL_RE)) {
				const tag = m[1];
				// "<button>" mentioned inside a string literal is prose, not markup.
				if (quotes.at(m.index)) continue;
				const target = ctx.componentMap[tag];
				if (!target) continue;
				// The file that implements the component may render the raw element.
				if (ctx.definedComponents && ctx.definedComponents.has(target.name)) continue;
				if (tag === 'input' && /^<input\b[^>]*?\btype\s*=\s*\{?\s*["'`]hidden["'`]/.test(line.slice(m.index, m.index + 400))) continue;
				// shadcn idiom: the raw element already wears the design-system styles
				// (`<button className={cn(buttonVariants())}>`). Attributes may span lines.
				if (variantsCallRe(tag).test(tagText(line, m.index, ctx))) continue;
				out.push({
					index: m.index,
					value: `<${tag}>`,
					suggestion: `<${target.name}>`,
					message: `Raw <${tag}>: use ${target.name} from "${target.from}".`,
				});
			}
			return out;
		},
	},
];

const VARIANTS_RE_CACHE = new Map();
/** `buttonVariants(`, `inputVariants(` ... the cva helper named after the tag. */
function variantsCallRe(tag) {
	if (!VARIANTS_RE_CACHE.has(tag)) VARIANTS_RE_CACHE.set(tag, new RegExp(`(?<![\\w$])${tag}Variants\\s*\\(`, 'i'));
	return VARIANTS_RE_CACHE.get(tag);
}

/**
 * The opening tag's text starting at `index`: the rest of this line plus the
 * following lines (when the scanner supplies them), up to the next "<" or 600
 * characters. Good enough to read a multi-line attribute list.
 */
function tagText(line, index, ctx) {
	let text = line.slice(index);
	const lines = ctx && ctx.lines;
	for (let j = (ctx && ctx.lineIndex != null ? ctx.lineIndex + 1 : Infinity); lines && j < lines.length && text.length < 600; j++) {
		if (text.indexOf('<', 1) !== -1) break;
		text += `\n${lines[j]}`;
	}
	const next = text.indexOf('<', 1);
	return (next === -1 ? text : text.slice(0, next)).slice(0, 600);
}

/** Hex suggestion: nearest project token, phrased for the place the hex appears. */
function hexSuggestion(hex, before, ctx) {
	if (!ctx.tokens || ctx.tokens.mode !== 'tokens') return null;
	const t = nearestTokenForHex(hex, ctx.tokens);
	if (!t) return null;
	// Inside a Tailwind arbitrary value: "bg-[#fff]" -> "bg-panel"
	const tw = /(?<![\w-])([a-z][\w-]*?)-\[$/.exec(before);
	if (tw) return `${tw[1]}-${t.name}`;
	return `var(${t.cssVar})`;
}

/* ------------------------------------------------------------------ */
/* CSS declaration rules                                               */
/* ------------------------------------------------------------------ */

/** True when a declaration defines a token (custom property in a token scope, or an SCSS variable). */
function isTokenDefinition(decl) {
	if (!decl.prop) return false;
	if (decl.prop.startsWith('$')) return true;
	if (!decl.prop.startsWith('--')) return false;
	return decl.scopes.some(s => /^@theme\b/.test(s) || isTokenScopeSelector(s));
}

/**
 * A custom property set outside a token scope (`.react-aria { --purple: #3c1e95; }`)
 * is a local token: worth a look, but drift is where a literal is consumed, so
 * it is reported as info (no score weight). CSS-in-JS custom properties are
 * exempt entirely.
 */
function localTokenSeverity(decl) {
	return decl.prop && decl.prop.startsWith('--') ? 'info' : undefined;
}

/**
 * Each css rule: {id, check(decl, ctx) -> [{offset (absolute, in clean text), value, suggestion?}]}
 */
const CSS_RULES = [
	{
		id: 'color/hex',
		check(decl, ctx) {
			if (ctx.isTokenFile || isTokenDefinition(decl) || decl.prop === null) return [];
			const out = [];
			for (const m of decl.value.matchAll(HEX_RE)) {
				const before = decl.value.slice(0, m.index);
				if (/url\(\s*["']?$/.test(before)) continue;
				const t = ctx.tokens && ctx.tokens.mode === 'tokens' ? nearestTokenForHex(m[0], ctx.tokens) : null;
				out.push({ offset: decl.valueStart + m.index, value: m[0], suggestion: t ? `var(${t.cssVar})` : null, severity: localTokenSeverity(decl) });
			}
			return out;
		},
	},
	{
		id: 'color/fn',
		check(decl, ctx) {
			if (ctx.isTokenFile || isTokenDefinition(decl) || decl.prop === null) return [];
			const out = [];
			for (const m of decl.value.matchAll(COLOR_FN_RE)) {
				const args = readArgs(decl.value, m.index + m[0].length - 1);
				if (!isLiteralColorFn(m[1], args)) continue;
				out.push({ offset: decl.valueStart + m.index, value: args == null ? m[0] : `${m[1]}(${args})`, suggestion: null, severity: localTokenSeverity(decl) });
			}
			return out;
		},
	},
	{
		id: 'css/font-size-px',
		check(decl) {
			if (decl.prop !== 'font-size') return [];
			const m = /(\d*\.?\d+)px\b/.exec(decl.value);
			if (!m) return [];
			const px = parseFloat(m[1]);
			return [{ offset: decl.valueStart + m.index, value: `font-size: ${m[0]}`, suggestion: `var(--text-${nearest(TEXT_SCALE, px, x => x[1])[0]})` }];
		},
	},
	{
		id: 'css/radius-px',
		check(decl) {
			if (!decl.prop || !/^border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius$/.test(decl.prop)) return [];
			const out = [];
			for (const m of decl.value.matchAll(/(?<![\w.-])(\d*\.?\d+)px\b/g)) {
				const px = parseFloat(m[1]);
				if (px === 0 || px >= 999) continue; // 0 and pill radii are fine
				out.push({ offset: decl.valueStart + m.index, value: `${decl.prop}: ${m[0]}`, suggestion: `var(--radius-${nearest(RADIUS_SCALE, px, x => x[1])[0]})` });
				break; // one finding per declaration
			}
			return out;
		},
	},
	{
		id: 'css/box-shadow-literal',
		check(decl) {
			if (decl.prop !== 'box-shadow') return [];
			const v = decl.value.trim();
			if (/^(?:none|inherit|initial|unset|revert)\b/.test(v) || /var\(/.test(v) || !/\d/.test(v)) return [];
			return [{ offset: decl.valueStart + (decl.value.length - decl.value.trimStart().length), value: `box-shadow: ${v.length > 40 ? `${v.slice(0, 37)}...` : v}`, suggestion: 'var(--shadow-md)' }];
		},
	},
	{
		id: 'motion/duration-literal',
		check(decl) {
			if (!decl.prop || !/^(?:transition|transition-duration|transition-delay|animation|animation-duration|animation-delay)$/.test(decl.prop)) return [];
			if (/var\(/.test(decl.value)) return [];
			const m = /(?<![\w.-])(\d*\.?\d+)(ms|s)\b/.exec(decl.value);
			if (!m || parseFloat(m[1]) === 0) return [];
			// Report the whole value ("animation: spinner 1.2s linear infinite"), not just the time.
			const v = decl.value.trim().replace(/\s+/g, ' ');
			return [{ offset: decl.valueStart + m.index, value: `${decl.prop}: ${v.length > 40 ? `${v.slice(0, 37)}...` : v}`, suggestion: null }];
		},
	},
];

module.exports = {
	RULE_META,
	META_RULES,
	RULE_BY_ID,
	LINE_RULES,
	CSS_RULES,
	ruleAnchor,
	ruleHelpUri,
	isTokenDefinition,
	isIconFile,
	insideQuotedString,
	DOCS_BASE,
};
