'use strict';
/**
 * Source helpers shared by the rules: comment blanking (column-preserving)
 * and a tiny CSS/SCSS declaration parser.
 *
 * Nothing here builds an AST. Comments are replaced by spaces so line and
 * column numbers of the remaining code stay exact.
 */

/** Keywords after which a "/" starts a regular expression, not a division. */
const REGEX_KEYWORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'void', 'yield', 'await', 'delete', 'throw', 'new', 'instanceof']);

/**
 * Does the "/" at `i` start a regex literal? Decided from the previous
 * significant token: an operator or opening punctuation ( , = : [ ! & | ? ; ~ ^ * % + -)
 * or one of REGEX_KEYWORDS. `<`, `>` and `}` are deliberately not in the list
 * because of JSX (`</div>`, `<p>a / b</p>`, `{x}/{y}`).
 * Returns the index just past the closing "/" (flags not included), or -1.
 */
function regexLiteralEnd(text, i) {
	let k = i - 1;
	while (k >= 0 && (text[k] === ' ' || text[k] === '\t')) k--;
	const prev = k >= 0 ? text[k] : '\n';
	let starts = prev === '\n' ? false : '(,=:[!&|?;~^*%+-'.includes(prev);
	if (!starts && /[A-Za-z]/.test(prev)) {
		let w = k;
		while (w >= 0 && /[A-Za-z]/.test(text[w])) w--;
		starts = REGEX_KEYWORDS.has(text.slice(w + 1, k + 1)) && !/[\w$.]/.test(text[w] || '');
	}
	if (!starts) return -1;
	// Scan to the closing unescaped "/", honoring [...] classes; never past the line end.
	let inClass = false;
	for (let j = i + 1; j < text.length; j++) {
		const ch = text[j];
		if (ch === '\n') return -1;
		if (ch === '\\') {
			j++;
			continue;
		}
		if (inClass) {
			if (ch === ']') inClass = false;
		} else if (ch === '[') inClass = true;
		else if (ch === '/') return j + 1;
	}
	return -1;
}

/**
 * Blank JS/TS/JSX (and SCSS) comments, keeping every newline and column.
 * Tracks '…', "…" and `…` strings so "//" inside a string is kept, treats
 * "://" as a URL rather than a comment (e.g. JSX text links), and does not
 * start a line comment for a protocol-relative `url(//cdn…)`.
 * @param {string} text
 * @param {{lineComments?: boolean, regex?: boolean}} [opts]
 *   lineComments=false for plain CSS; regex=true (JS/TS) skips regex literals
 *   so a quote inside one (/`/, /'/) does not open a string
 */
function blankComments(text, opts = {}) {
	const lineComments = opts.lineComments !== false;
	const regex = Boolean(opts.regex);
	const out = text.split('');
	let i = 0;
	let quote = null;
	while (i < text.length) {
		const ch = text[i];
		const next = text[i + 1];
		if (quote) {
			if (ch === '\\') {
				i += 2;
				continue;
			}
			// '…' and "…" cannot span lines; recover from unbalanced quotes
			// (e.g. apostrophes in JSX text).
			if (ch === quote || (ch === '\n' && quote !== '`')) quote = null;
			i++;
			continue;
		}
		if (ch === '/' && next === '*') {
			const end = text.indexOf('*/', i + 2);
			const stop = end === -1 ? text.length : end + 2;
			for (let k = i; k < stop; k++) if (out[k] !== '\n') out[k] = ' ';
			i = stop;
			continue;
		}
		if (
			lineComments &&
			ch === '/' &&
			next === '/' &&
			text[i - 1] !== ':' &&
			text[i - 1] !== '\\' &&
			!/url\(\s*["']?$/i.test(text.slice(Math.max(0, i - 8), i))
		) {
			let k = i;
			while (k < text.length && text[k] !== '\n') out[k++] = ' ';
			i = k;
			continue;
		}
		if (regex && ch === '/' && next !== '/' && next !== '*') {
			const end = regexLiteralEnd(text, i);
			if (end !== -1) {
				i = end;
				continue;
			}
		}
		if (ch === '"' || ch === "'" || ch === '`') quote = ch;
		i++;
	}
	return out.join('');
}

/** Offsets where each line starts. */
function lineStarts(text) {
	const starts = [0];
	for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
	return starts;
}

/** Convert an absolute offset into {line, col} (both 0-based). */
function offsetToLineCol(starts, offset) {
	let lo = 0;
	let hi = starts.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (starts[mid] <= offset) lo = mid;
		else hi = mid - 1;
	}
	return { line: lo, col: offset - starts[lo] };
}

/**
 * Parse comment-blanked CSS/SCSS into declarations.
 *
 * A segment ending in "{" is a selector / at-rule prelude and is pushed on the
 * scope stack; a segment ending in ";" or "}" is a declaration (or a bodyless
 * at-rule such as `@apply …;`). Characters inside (…) and quotes never split.
 *
 * @returns {Array<{start:number,end:number,valueStart:number,prop:string|null,value:string,scopes:string[]}>}
 *   prop is the lowercase property ("color", "--color-primary", "$brand"),
 *   or null for statements without "prop:" (e.g. `@apply`).
 */
function parseCssDeclarations(clean) {
	const decls = [];
	const stack = [];
	let segStart = 0;
	let paren = 0;
	let quote = null;
	const flush = end => {
		const raw = clean.slice(segStart, end);
		const lead = raw.length - raw.trimStart().length;
		const start = segStart + lead;
		const body = raw.trim();
		if (body) {
			const m = /^(--[\w-]+|\$[\w-]+|[a-zA-Z-]+)\s*:/.exec(body);
			if (m && !body.startsWith('@')) {
				const valueStart = start + m[0].length;
				decls.push({ start, end, valueStart, prop: m[1].toLowerCase(), value: clean.slice(valueStart, end), scopes: stack.slice() });
			} else {
				decls.push({ start, end, valueStart: start, prop: null, value: body, scopes: stack.slice() });
			}
		}
	};
	for (let i = 0; i < clean.length; i++) {
		const ch = clean[i];
		if (quote) {
			if (ch === '\\') i++;
			else if (ch === quote || ch === '\n') quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			continue;
		}
		if (ch === '(') paren++;
		else if (ch === ')') paren = Math.max(0, paren - 1);
		if (paren > 0) continue;
		if (ch === '{') {
			// SCSS interpolation "#{…}" is not a block.
			if (clean[i - 1] === '#') {
				const close = clean.indexOf('}', i);
				if (close !== -1) {
					i = close;
					continue;
				}
			}
			stack.push(clean.slice(segStart, i).trim());
			segStart = i + 1;
		} else if (ch === ';') {
			flush(i);
			segStart = i + 1;
		} else if (ch === '}') {
			flush(i);
			stack.pop();
			segStart = i + 1;
		}
	}
	flush(clean.length);
	return decls;
}

module.exports = { blankComments, lineStarts, offsetToLineCol, parseCssDeclarations };
