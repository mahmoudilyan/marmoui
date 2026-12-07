'use strict';
/**
 * Minimal glob matcher (zero dependencies).
 *
 * Supported syntax:
 *   **      any number of path segments (including none)
 *   *       any run of characters except "/"
 *   ?       one character except "/"
 *   {a,b}   alternation (may nest, may contain other glob syntax)
 *   [abc]   character class ("[!abc]" / "[^abc]" negate)
 *
 * Paths are always matched in posix form ("a/b/c.tsx"). A pattern with no "/"
 * matches the basename at any depth (gitignore / eslint convention), so
 * "*.test.ts" matches "src/x/y.test.ts".
 */

const cache = new Map();

function escapeRegExp(ch) {
	return /[\\^$.*+?()[\]{}|/]/.test(ch) ? `\\${ch}` : ch;
}

/**
 * Translate a glob pattern into a regular-expression source string.
 * @param {string} pattern
 * @param {{braces?: boolean}} [opts]  braces=false treats "{" "}" "," literally (gitignore syntax)
 */
function globToRegexSource(pattern, opts = {}) {
	const braces = opts.braces !== false;
	let out = '';
	let depth = 0; // brace depth
	for (let i = 0; i < pattern.length; i++) {
		const ch = pattern[i];
		if (ch === '*') {
			if (pattern[i + 1] === '*') {
				// "**" — swallow a following "/" so "a/**/b" also matches "a/b".
				const prevIsSep = i === 0 || pattern[i - 1] === '/';
				i++;
				if (pattern[i + 1] === '/' && prevIsSep) {
					i++;
					out += '(?:[^/]*(?:/|$))*';
				} else {
					out += '.*';
				}
			} else {
				out += '[^/]*';
			}
		} else if (ch === '?') {
			out += '[^/]';
		} else if (ch === '{' && braces) {
			depth++;
			out += '(?:';
		} else if (ch === '}' && depth > 0) {
			depth--;
			out += ')';
		} else if (ch === ',' && depth > 0) {
			out += '|';
		} else if (ch === '[') {
			const end = pattern.indexOf(']', i + 1);
			if (end === -1) {
				out += '\\[';
			} else {
				let body = pattern.slice(i + 1, end);
				let neg = false;
				if (body[0] === '!' || body[0] === '^') {
					neg = true;
					body = body.slice(1);
				}
				body = body.replace(/[\\\]]/g, '\\$&');
				out += `[${neg ? '^' : ''}${body}]`;
				i = end;
			}
		} else if (ch === '\\' && i + 1 < pattern.length) {
			out += escapeRegExp(pattern[++i]);
		} else {
			out += escapeRegExp(ch);
		}
	}
	return out;
}

/** Thrown for a glob that cannot be compiled (e.g. an unbalanced "{"). */
class GlobError extends Error {
	constructor(pattern, cause) {
		super(`invalid glob pattern "${pattern}" (${cause && cause.message ? cause.message : cause})`);
		this.name = 'GlobError';
		this.pattern = pattern;
	}
}

/**
 * Compile a glob into a RegExp anchored to the whole path.
 * @param {string} pattern
 * @param {{matchBase?: boolean, braces?: boolean}} [opts]
 *   matchBase=false: a slash-free pattern matches only at the root
 *   braces=false:    no {a,b} alternation (gitignore treats braces literally)
 * @returns {RegExp}
 * @throws {GlobError} when the pattern does not compile
 */
function globToRegExp(pattern, opts = {}) {
	const matchBase = opts.matchBase !== false;
	const braces = opts.braces !== false;
	let p = String(pattern).trim().replace(/\\/g, '/');
	const cacheKey = `${matchBase ? 'b' : 'a'}${braces ? 'B' : 'L'}:${p}`;
	if (cache.has(cacheKey)) return cache.get(cacheKey);
	if (p.startsWith('./')) p = p.slice(2);
	if (p.startsWith('/')) p = p.slice(1);
	// Directory pattern "dist/" means "everything under dist".
	if (p.endsWith('/')) p += '**';
	// No slash: match the basename at any depth (unless the caller anchored it).
	if (matchBase && !p.includes('/')) p = `**/${p}`;
	let re;
	try {
		re = new RegExp(`^${globToRegexSource(p, { braces })}$`);
	} catch (e) {
		throw new GlobError(pattern, e);
	}
	cache.set(cacheKey, re);
	return re;
}

/** True when `file` (posix, repo-relative) matches `pattern`. */
function matchGlob(file, pattern) {
	return globToRegExp(pattern).test(toPosix(file));
}

/**
 * Build a predicate that is true when a path matches any of the patterns.
 * An empty / missing list never matches.
 * @throws {GlobError} naming the first pattern that does not compile
 */
function createMatcher(patterns) {
	const list = (Array.isArray(patterns) ? patterns : patterns ? [patterns] : [])
		.filter(p => typeof p === 'string' && p.trim())
		.map(p => globToRegExp(p));
	return file => {
		if (!list.length) return false;
		const f = toPosix(file);
		return list.some(re => re.test(f));
	};
}

function toPosix(p) {
	return String(p).replace(/\\/g, '/').replace(/^\.\//, '');
}

module.exports = { globToRegExp, matchGlob, createMatcher, toPosix, GlobError };
