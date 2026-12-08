'use strict';
// marmo-drift-ignore-file  (this module names palette utilities in its tables)
/**
 * Design-token auto-detection.
 *
 * Everything here works on file TEXT with regexes. Config files are never
 * `require`d or imported: a scanned repo's tailwind.config.ts cannot be loaded
 * without a TS toolchain, and executing it would run untrusted code.
 *
 * Sources:
 *   1. tailwind.config.{js,cjs,mjs,ts}  theme.colors / theme.extend.colors keys (nested)
 *   2. Tailwind v4 `@theme { --color-*: … }` blocks in CSS
 *   3. `:root` / `.dark` / `[data-theme]` custom properties whose value is a color
 *
 * Result: {mode: "tokens"|"generic", colors: [names], sources: [files]} plus a
 * non-enumerable `values` map (name -> {hex, cssVar}) used for nearest-hex
 * suggestions. Mode is "tokens" when at least one *semantic* color exists
 * (a name that is not just a palette step like "blue-500", "white", "black").
 */

const fs = require('node:fs');
const path = require('node:path');
const { toPosix } = require('./glob.js');

const PALETTE_NAMES = [
	'slate', 'gray', 'grey', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green',
	'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
];
const PALETTE_RE = new RegExp(`^(?:${PALETTE_NAMES.join('|')})(?:-\\d{2,3})?$`);
const BASIC_COLOR_RE = /^(?:white|black|transparent|current|currentcolor|inherit)$/;

const TAILWIND_CONFIGS = ['tailwind.config.ts', 'tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs'];

/** Well-known global stylesheet locations checked even when not in the scan set. */
const WELL_KNOWN_CSS = [
	'app/globals.css',
	'src/app/globals.css',
	'styles/globals.css',
	'src/styles/globals.css',
	'src/index.css',
	'src/globals.css',
	'src/styles.css',
	'src/app.css',
	'app/app.css',
	'styles/tokens.css',
	'src/styles/tokens.css',
];

/** True for names that only restate a palette step (not semantic). */
function isPaletteName(name) {
	return PALETTE_RE.test(name) || BASIC_COLOR_RE.test(name);
}

/** Does a CSS value look like a color (literal or reference)? */
function looksLikeColorValue(v) {
	const s = v.trim();
	return (
		/^#[0-9a-f]{3,8}\b/i.test(s) ||
		/^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i.test(s) ||
		// shadcn-style channel triplets: "222.2 84% 4.9%" or "0.98 0.01 240"
		/^-?\d+(?:\.\d+)?(?:deg)?\s+\d+(?:\.\d+)?%?\s+\d+(?:\.\d+)?%?(?:\s*\/\s*[\d.]+%?)?$/.test(s) ||
		/^var\(--(?:color-)?[\w-]+\)$/.test(s) ||
		/^(?:white|black|transparent)$/i.test(s)
	);
}

/** Parse "#abc" / "#aabbcc" / "#aabbccdd" into [r,g,b] or null. */
function hexToRgb(hex) {
	let h = hex.replace(/^#/, '');
	if (h.length === 3 || h.length === 4) h = h.slice(0, 3).replace(/./g, c => c + c);
	else if (h.length === 8) h = h.slice(0, 6);
	if (h.length !== 6 || /[^0-9a-f]/i.test(h)) return null;
	return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/* ------------------------------------------------------------------ */
/* Tailwind config (v3)                                                */
/* ------------------------------------------------------------------ */

/** Return the text of the balanced {...} starting at `open` (index of "{"). */
function balancedBlock(text, open) {
	let depth = 0;
	let quote = null;
	for (let i = open; i < text.length; i++) {
		const ch = text[i];
		if (quote) {
			if (ch === '\\') i++;
			else if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === '`') quote = ch;
		else if (ch === '{') depth++;
		else if (ch === '}') {
			depth--;
			if (depth === 0) return text.slice(open + 1, i);
		}
	}
	return null;
}

/** Index of the next top-level "," (or end) starting at `i`, skipping strings and brackets. */
function skipValue(body, i) {
	let depth = 0;
	let quote = null;
	for (; i < body.length; i++) {
		const ch = body[i];
		if (quote) {
			if (ch === '\\') i++;
			else if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === '`') quote = ch;
		else if (ch === '{' || ch === '[' || ch === '(') depth++;
		else if (ch === '}' || ch === ']' || ch === ')') depth--;
		else if (ch === ',' && depth === 0) return i;
	}
	return body.length;
}

/**
 * Collect color keys from an object-literal body, recursing into nested
 * objects: {primary: {DEFAULT: .., foreground: ..}} -> primary, primary-foreground.
 * Spreads, computed keys and function values are skipped.
 */
function collectObjectKeys(body, prefix, out, values) {
	const keyRe = /^(?:(['"])([^'"]+)\1|([A-Za-z_$][\w$-]*|\d+))\s*:\s*/;
	let i = 0;
	while (i < body.length) {
		while (i < body.length && /[\s,]/.test(body[i])) i++;
		if (i >= body.length) break;
		const m = keyRe.exec(body.slice(i));
		if (!m) {
			i = skipValue(body, i) + 1;
			continue;
		}
		const key = m[2] || m[3];
		const name = key === 'DEFAULT' ? prefix : prefix ? `${prefix}-${key}` : key;
		i += m[0].length;
		if (body[i] === '{') {
			const inner = balancedBlock(body, i);
			if (inner != null) {
				collectObjectKeys(inner, name, out, values);
				i += inner.length + 2;
				continue;
			}
		}
		const end = skipValue(body, i);
		const valueText = body.slice(i, end).trim();
		if (name) {
			out.add(name);
			const vm = /^(['"`])(#[0-9a-fA-F]{3,8})\1$/.exec(valueText);
			if (vm && values && !values.has(name)) values.set(name, { hex: vm[2], cssVar: null });
		}
		i = end + 1;
	}
}

/** Remove JS comments (best effort, keeps "://" in URLs). */
function stripJsCommentsLoose(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/** Extract color names from tailwind.config text (theme.colors and theme.extend.colors). */
function parseTailwindConfig(text, values) {
	const names = new Set();
	text = stripJsCommentsLoose(text);
	const re = /\bcolors\s*:\s*\{/g;
	let m;
	while ((m = re.exec(text))) {
		const open = m.index + m[0].length - 1;
		const body = balancedBlock(text, open);
		if (body) collectObjectKeys(body, '', names, values);
	}
	return names;
}

/* ------------------------------------------------------------------ */
/* CSS: @theme and :root custom properties                             */
/* ------------------------------------------------------------------ */

/** Selectors / at-rules whose custom properties are token definitions. */
const TOKEN_SCOPE_RE = /(?:^|[\s,>(])(?::root|html|:host|\.dark|\.light|\[data-[\w-]*(?:theme|mode|scheme)[^\]]*\]|\.theme-[\w-]+|\[class[*~^]?=["']?theme)|^@theme\b|^@media\s*\(\s*prefers-color-scheme/;

function isTokenScopeSelector(sel) {
	return TOKEN_SCOPE_RE.test(sel.trim());
}

/** Strip /* *\/ comments, keeping newlines and columns. */
function blankCssComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
}

/**
 * Walk CSS text and yield every custom-property declaration together with
 * the chain of enclosing selectors.
 */
function* cssCustomProps(text) {
	const clean = blankCssComments(text);
	const stack = [];
	let selStart = 0;
	for (let i = 0; i < clean.length; i++) {
		const ch = clean[i];
		if (ch === '{') {
			stack.push(clean.slice(selStart, i).trim().split(/[;}]/).pop().trim());
			selStart = i + 1;
		} else if (ch === '}') {
			stack.pop();
			selStart = i + 1;
		} else if (ch === ';') {
			selStart = i + 1;
		} else if (ch === '-' && clean[i + 1] === '-' && /[\s{;]/.test(clean[i - 1] || ' ')) {
			const m = /^--([\w-]+)\s*:\s*([^;}]*)/.exec(clean.slice(i));
			if (m) {
				yield { name: m[1], value: m[2].trim(), scopes: stack.slice() };
				i += m[0].length - 1;
				selStart = i + 1;
			}
		}
	}
}

/** Extract color token names from a CSS file. */
function parseCss(text, values) {
	const names = new Set();
	for (const { name, value, scopes } of cssCustomProps(text)) {
		const inTheme = scopes.some(s => /^@theme\b/.test(s));
		const inTokenScope = inTheme || scopes.some(isTokenScopeSelector);
		if (!inTokenScope) continue;
		if (value === 'initial' || name.includes('*')) continue;
		let tokenName = null;
		if (/^color-/.test(name)) tokenName = name.slice('color-'.length);
		else if (!inTheme && looksLikeColorValue(value)) tokenName = name;
		if (!tokenName) continue;
		names.add(tokenName);
		const hm = /^#[0-9a-fA-F]{3,8}\b/.exec(value);
		if (hm && values && !values.has(tokenName)) values.set(tokenName, { hex: hm[0], cssVar: `--${name}` });
	}
	return names;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Detect tokens for a project.
 *
 * @param {object} opts
 * @param {string} opts.root                      absolute root
 * @param {Array<{file:string,text:string}>} [opts.files]  already-read scanned files (CSS among them is parsed)
 * @param {string[]} [opts.extraDirs]             extra root-relative dirs to look for tailwind.config / globals.css
 */
function detectTokens({ root, files = [], extraDirs = [] }) {
	const names = new Set();
	const sources = new Set();
	const values = new Map();
	const seen = new Set();

	const consider = (rel, text, kind) => {
		if (seen.has(rel)) return;
		seen.add(rel);
		const found = kind === 'tailwind' ? parseTailwindConfig(text, values) : parseCss(text, values);
		if (found.size) {
			sources.add(rel);
			for (const n of found) names.add(n);
		}
	};

	const readRel = rel => {
		try {
			const abs = path.join(root, rel);
			const st = fs.statSync(abs);
			if (!st.isFile() || st.size > 1024 * 1024) return null;
			return fs.readFileSync(abs, 'utf8');
		} catch {
			return null;
		}
	};

	const dirs = [''];
	for (const d of extraDirs) {
		// Each extra dir and its parents up to root.
		let rel = toPosix(d).replace(/\/$/, '');
		while (rel && !rel.startsWith('..')) {
			if (!dirs.includes(rel)) dirs.push(rel);
			const parent = path.posix.dirname(rel);
			rel = parent === '.' ? '' : parent;
		}
	}

	for (const dir of dirs) {
		for (const cfg of TAILWIND_CONFIGS) {
			const rel = dir ? `${dir}/${cfg}` : cfg;
			const text = readRel(rel);
			if (text != null) consider(rel, text, 'tailwind');
		}
	}

	for (const f of files) {
		if (/\.(?:css|scss)$/i.test(f.file)) consider(f.file, f.text, 'css');
	}

	for (const dir of dirs) {
		for (const css of WELL_KNOWN_CSS) {
			const rel = dir ? `${dir}/${css}` : css;
			if (seen.has(rel)) continue;
			const text = readRel(rel);
			if (text != null) consider(rel, text, 'css');
		}
	}

	const colors = Array.from(names).sort();
	const semantic = colors.filter(n => !isPaletteName(n));
	const result = {
		mode: semantic.length ? 'tokens' : 'generic',
		colors,
		sources: Array.from(sources).sort(),
	};
	// Internal: hex values for nearest-color suggestions (not serialized).
	Object.defineProperty(result, 'values', { value: values, enumerable: false });
	return result;
}

/* ------------------------------------------------------------------ */
/* Suggestions                                                         */
/* ------------------------------------------------------------------ */

/** Palette family -> semantic token names to try, in order. */
const SEMANTIC_MAP = {
	blue: ['primary', 'info', 'accent', 'brand'],
	sky: ['info', 'primary', 'accent'],
	indigo: ['primary', 'accent', 'brand'],
	violet: ['primary', 'accent', 'brand'],
	purple: ['primary', 'accent', 'brand'],
	red: ['destructive', 'danger', 'error'],
	rose: ['destructive', 'danger', 'error'],
	green: ['success', 'positive'],
	emerald: ['success', 'positive'],
	teal: ['success', 'info'],
	yellow: ['warning', 'caution'],
	amber: ['warning', 'caution'],
	orange: ['warning', 'caution'],
};
const NEUTRALS = new Set(['gray', 'grey', 'slate', 'zinc', 'neutral', 'stone']);
const NEUTRAL_BY_UTILITY = {
	text: ['muted-foreground', 'foreground', 'ink-muted', 'ink-light', 'ink', 'muted', 'text-muted', 'text'],
	bg: ['muted', 'secondary', 'background', 'bg', 'panel', 'surface', 'card'],
	border: ['border', 'input', 'border-input'],
	default: ['muted', 'border', 'foreground'],
};

/** Utility prefix -> preferred infix words when choosing between candidate tokens. */
function utilityFamily(utility) {
	if (utility === 'text' || utility === 'placeholder' || utility === 'decoration' || utility === 'caret') return 'text';
	if (utility.startsWith('border') || utility === 'ring' || utility === 'outline' || utility === 'divide' || utility.startsWith('ring-offset')) return 'border';
	if (utility === 'bg' || utility === 'from' || utility === 'via' || utility === 'to' || utility === 'fill') return 'bg';
	return 'default';
}

const ROLE_WORDS = /(?:^|-)(?:ink|text|fg|foreground|border|icon|ring|outline)(?:-|$)/;

/** Does a token name suit a utility family? (text tokens for text-*, etc.) */
function fitsFamily(name, family) {
	if (family === 'text') return /(?:^|-)(?:ink|text|fg|foreground)(?:-|$)/.test(name) || !ROLE_WORDS.test(name);
	if (family === 'border') return /(?:^|-)(?:border|ring|outline)(?:-|$)/.test(name) || !ROLE_WORDS.test(name);
	if (family === 'bg') return !ROLE_WORDS.test(name);
	return true;
}

/** Pick the best token for `base` given the utility family. */
function pickToken(base, family, set) {
	const variants =
		family === 'text'
			? [base, `ink-${base}`, `text-${base}`, `${base}-text`, `fg-${base}`]
			: family === 'border'
				? [base, `border-${base}`, `${base}-border`]
				: family === 'bg'
					? [base, `${base}-solid`, `bg-${base}`, `${base}-bg`]
					: [base];
	for (const v of variants) if (set.has(v)) return v;
	// Any token starting with "<base>-" that is not a numbered step.
	const pref = Array.from(set)
		.filter(n => n.startsWith(`${base}-`) && !/-\d+$/.test(n) && !/foreground$/.test(n))
		.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
	return pref[0] || null;
}

/**
 * Suggest a semantic replacement for a palette utility.
 * @param {string} utility  e.g. "bg", "text", "border-t"
 * @param {string} palette  e.g. "blue"
 * @param {{colors:string[]}} tokens
 * @param {string|number} [shade]  palette step (50…950); tunes neutrals and light tints
 * @returns {string|null}   e.g. "bg-primary", "bg-primary/10", "text-foreground"
 */
function suggestForPalette(utility, palette, tokens, shade) {
	if (!tokens || !tokens.colors || !tokens.colors.length) return null;
	const set = new Set(tokens.colors);
	const family = utilityFamily(utility);
	const step = Number(shade) || 500;

	// 1. Semantic family map (blue -> primary/info, red -> destructive, gray -> muted/border/foreground).
	let bases;
	if (NEUTRALS.has(palette)) {
		bases = NEUTRAL_BY_UTILITY[family] || NEUTRAL_BY_UTILITY.default;
		// Dark neutral text reads as body text; light/mid neutral text as secondary text.
		if (family === 'text' && step >= 700) bases = ['foreground', 'ink', 'ink-dark', 'text', ...bases];
		if (family === 'bg' && step >= 800) bases = ['foreground', 'inverse', ...bases];
	} else {
		bases = SEMANTIC_MAP[palette] || [];
	}
	// Light tints of a brand/status hue become the token with an opacity modifier.
	const tint = !NEUTRALS.has(palette) && (family === 'bg' || family === 'border') && step <= 200 ? (step <= 100 ? '/10' : '/20') : '';
	// Near-white text of a hue (text-red-50) sits on that hue's fill: its foreground token.
	if (!NEUTRALS.has(palette) && family === 'text' && step <= 100) {
		for (const base of bases) if (set.has(`${base}-foreground`)) return `${utility}-${base}-foreground`;
	}
	for (const base of bases) {
		const t = pickToken(base, family, set);
		if (t) return `${utility}-${t}${tint}`;
	}

	// 2. A non-palette token that names the hue and fits the utility ("ink-teal"
	//    for text, "border-teal" for borders). Data-viz tokens (chart-*) are
	//    never suggested for UI chrome.
	const hueTokens = tokens.colors
		.filter(n => !isPaletteName(n) && !/-\d+$/.test(n) && !/(?:^|-)chart(?:-|$)/.test(n))
		.filter(n => new RegExp(`(?:^|-)${palette}(?:-|$)`).test(n))
		.filter(n => fitsFamily(n, family))
		.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
	if (hueTokens.length) return `${utility}-${hueTokens[0]}`;
	return null;
}

/**
 * Nearest color token to a hex literal (RGB distance <= maxDistance).
 * @returns {{name:string, cssVar:string|null, distance:number}|null}
 */
function nearestTokenForHex(hex, tokens, maxDistance = 24) {
	const rgb = hexToRgb(hex);
	if (!rgb || !tokens || !tokens.values) return null;
	let best = null;
	for (const [name, v] of tokens.values) {
		const t = hexToRgb(v.hex);
		if (!t) continue;
		const d = Math.sqrt((rgb[0] - t[0]) ** 2 + (rgb[1] - t[1]) ** 2 + (rgb[2] - t[2]) ** 2);
		const better =
			!best ||
			d < best.distance - 1e-9 ||
			// Ties: prefer semantic names over palette steps, then shorter names.
			(Math.abs(d - best.distance) < 1e-9 && (isPaletteName(best.name) && !isPaletteName(name) || name.length < best.name.length));
		if (better) best = { name, cssVar: v.cssVar || `--color-${name}`, distance: d };
	}
	return best && best.distance <= maxDistance ? best : null;
}

module.exports = {
	detectTokens,
	parseTailwindConfig,
	parseCss,
	cssCustomProps,
	isTokenScopeSelector,
	isPaletteName,
	looksLikeColorValue,
	suggestForPalette,
	nearestTokenForHex,
	hexToRgb,
	PALETTE_NAMES,
};
