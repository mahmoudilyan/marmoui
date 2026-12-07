'use strict';
/**
 * File discovery for `marmoui drift`.
 *
 * - Default include: source folders at any depth (src, app, components, lib,
 *   pages), so both single apps and monorepos work. If nothing matches, the
 *   whole root is scanned.
 * - Extensions: .tsx .jsx .ts .js .css .scss
 * - Always skipped: node_modules, VCS and tool dot-folders, __tests__ /
 *   __mocks__ / __fixtures__, test/story/spec files, *.d.ts and minified
 *   bundles. Build-output folders (dist, build, out, coverage, …) are skipped
 *   only at the scan root or directly inside a package (next to a
 *   package.json), so a source folder such as `app/build/page.tsx` is kept.
 * - Respects .gitignore files (root, nested, and those above the root up to
 *   the git top level) with a simplified gitignore matcher: directory
 *   patterns, globs, anchoring and "!" negation.
 * - Never follows symlinks, and never returns a path outside the root.
 */

const fs = require('node:fs');
const path = require('node:path');
const { globToRegExp, createMatcher, toPosix } = require('./glob.js');

const EXTENSIONS = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.cjs', '.css', '.scss']);

/** Default include globs (any depth). Documented for users in DRIFT.md / docs. */
const DEFAULT_INCLUDE = ['**/{src,app,components,lib,pages}/**'];

/** Directory names never descended into, at any depth. */
const ALWAYS_SKIP_DIRS = new Set([
	'node_modules',
	'.git',
	'.hg',
	'.svn',
	'.turbo',
	'.vercel',
	'.netlify',
	'.cache',
	'.output',
	'.nuxt',
	'.next',
	'.svelte-kit',
	'.expo',
	'__tests__',
	'__mocks__',
	'__fixtures__',
]);

/**
 * Build output / test-harness folders. These names are also common for real
 * source folders (`app/build/page.tsx`, `components/out/…`), so they are only
 * skipped at the scan root or directly inside a package (a directory with a
 * package.json). Anywhere else .gitignore and config `ignore` decide.
 */
const OUTPUT_DIRS = new Set(['dist', 'build', 'out', 'coverage', 'storybook-static', 'fixtures', 'e2e']);

/** Every skipped directory name (both kinds), kept for API compatibility. */
const SKIP_DIRS = new Set([...ALWAYS_SKIP_DIRS, ...OUTPUT_DIRS]);

/** File-name patterns never scanned. */
const SKIP_FILE_RE = /(?:\.(?:test|spec|stories|story)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$|\.min\.(?:js|css)$|\.bundle\.js$|(?:^|\/)(?:tailwind|postcss|vite|next|eslint|prettier|jest|vitest|playwright)\.config\.[cm]?[jt]s$)/;

const MAX_FILE_BYTES = 1024 * 1024; // 1 MB: anything bigger is generated output

/** True when `dirAbs` holds a package.json (cached per directory). */
const pkgDirCache = new Map();
function isPackageDir(dirAbs) {
	if (pkgDirCache.has(dirAbs)) return pkgDirCache.get(dirAbs);
	let yes = false;
	try {
		yes = fs.statSync(path.join(dirAbs, 'package.json')).isFile();
	} catch {
		yes = false;
	}
	pkgDirCache.set(dirAbs, yes);
	return yes;
}

/**
 * Should a directory named `name`, whose parent is `parentRel` (root-relative
 * posix, '' for the root), be skipped?
 * @param {string|null} root  absolute root; null = no filesystem checks (only the root level counts as a package root)
 */
function isSkippedDir(name, parentRel, root) {
	if (ALWAYS_SKIP_DIRS.has(name)) return true;
	if (!OUTPUT_DIRS.has(name)) return false;
	if (!parentRel) return true;
	return root ? isPackageDir(path.join(root, parentRel)) : false;
}

/**
 * True when a file path should be skipped regardless of config.
 * @param {string} rel     root-relative path
 * @param {string} [root]  absolute root; enables the package-root check for output folders
 */
function isSkippedPath(rel, root) {
	const posix = toPosix(rel);
	if (SKIP_FILE_RE.test(posix)) return true;
	const parts = posix.split('/');
	for (let i = 0; i < parts.length - 1; i++) {
		if (isSkippedDir(parts[i], parts.slice(0, i).join('/'), root || null)) return true;
	}
	return false;
}

/**
 * Normalise a caller-supplied file path (absolute or root-relative) to a safe
 * root-relative posix path, or null when it must not be read:
 *   - "..", absolute-after-normalisation and empty paths are rejected;
 *   - the path must be a regular file, not a symlink (lstat), and no parent
 *     directory may be a symlink that leads outside the root (realpath check).
 * Explicit file lists come from PR diffs and agent hooks, so a committed
 * symlink such as `src/x.css -> ../.git/config` must never be followed.
 * @param {string} root  absolute project root
 * @param {string} file
 * @returns {string|null}
 */
function safeRelativeFile(root, file) {
	if (typeof file !== 'string' || !file || file.includes('\0')) return null;
	let rel = path.isAbsolute(file) ? path.relative(root, file) : file;
	rel = path.posix.normalize(toPosix(rel));
	if (!rel || rel === '.' || rel === '..' || rel.startsWith('../') || path.posix.isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) return null;
	const abs = path.join(root, rel);
	try {
		if (!fs.lstatSync(abs).isFile()) return null; // symlinks report isFile() === false
		const realRoot = realRootOf(root);
		const real = fs.realpathSync(abs);
		const back = path.relative(realRoot, real);
		if (!back || back.startsWith('..') || path.isAbsolute(back)) return null;
	} catch {
		return null;
	}
	return rel;
}

const realRootCache = new Map();
function realRootOf(root) {
	if (!realRootCache.has(root)) {
		let real = root;
		try {
			real = fs.realpathSync(root);
		} catch {
			/* keep as is */
		}
		realRootCache.set(root, real);
	}
	return realRootCache.get(root);
}

function hasScannableExtension(rel) {
	return EXTENSIONS.has(path.extname(rel).toLowerCase());
}

/**
 * Heuristic for minified / generated bundles: very long average line length.
 * Hand-written source almost never averages > 300 chars per line. (Single
 * very long lines in otherwise normal files are skipped line by line by the
 * scanner; see MAX_LINE_CHARS in scan.js.)
 */
function looksMinified(text) {
	if (text.length < 4000) return false;
	const lines = text.split('\n').length;
	return text.length / lines > 300;
}

/* ------------------------------------------------------------------ */
/* .gitignore support                                                  */
/* ------------------------------------------------------------------ */

/**
 * Parse a .gitignore into rules relative to `baseRel` (posix, '' for root).
 * Each rule: {re, negate, dirOnly, prefix}. `prefix` (optional) is prepended
 * to the root-relative path before matching; it is used for .gitignore files
 * that live above the scan root (see rulesFor).
 * A line that does not compile is skipped on its own; the rest still apply.
 */
function parseGitignore(text, baseRel, prefix) {
	const rules = [];
	for (let raw of text.split(/\r?\n/)) {
		raw = raw.replace(/\s+$/, '');
		if (!raw || raw.startsWith('#')) continue;
		let negate = false;
		if (raw.startsWith('!')) {
			negate = true;
			raw = raw.slice(1);
		}
		if (raw.startsWith('\\')) raw = raw.slice(1);
		let dirOnly = false;
		if (raw.endsWith('/')) {
			dirOnly = true;
			raw = raw.slice(0, -1);
		}
		if (!raw) continue;
		// A slash anywhere except the end anchors the pattern to the .gitignore dir.
		const anchored = raw.includes('/');
		let pat = raw.replace(/^\//, '');
		if (!anchored) pat = `**/${pat}`;
		const full = baseRel ? `${baseRel}/${pat}` : pat;
		let re;
		try {
			// Gitignore has no {a,b} alternation: braces are literal.
			re = globToRegExp(full, { matchBase: false, braces: false });
		} catch {
			continue; // malformed line (e.g. "[z-a]"): skip just this rule
		}
		rules.push({ re, negate, dirOnly, prefix: prefix || '' });
	}
	return rules;
}

/** Apply gitignore rules in order; the last matching rule wins. */
function isGitIgnored(rel, isDir, rules) {
	let ignored = false;
	for (const r of rules) {
		if (r.dirOnly && !isDir) continue;
		if (r.re.test(r.prefix ? `${r.prefix}/${rel}` : rel)) ignored = !r.negate;
	}
	return ignored;
}

/* ------------------------------------------------------------------ */
/* Discovery                                                           */
/* ------------------------------------------------------------------ */

/**
 * Recursively walk `startAbs`, honoring skip dirs and .gitignore files.
 * Returns repo-relative posix paths of files with scannable extensions.
 */
function walkDir(root, startAbs, inheritedRules) {
	const out = [];
	const stack = [{ abs: startAbs, rules: inheritedRules }];
	while (stack.length) {
		const { abs, rules: parentRules } = stack.pop();
		const relDir = toPosix(path.relative(root, abs));
		let rules = parentRules;
		const gi = path.join(abs, '.gitignore');
		if (fs.existsSync(gi) && abs !== root) {
			try {
				rules = parentRules.concat(parseGitignore(fs.readFileSync(gi, 'utf8'), relDir));
			} catch {
				/* unreadable .gitignore: ignore it */
			}
		}
		let entries;
		try {
			entries = fs.readdirSync(abs, { withFileTypes: true });
		} catch {
			continue;
		}
		entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		const dirs = [];
		for (const e of entries) {
			const rel = relDir ? `${relDir}/${e.name}` : e.name;
			// Dirent.isDirectory()/isFile() are false for symlinks: they are never followed.
			if (e.isDirectory()) {
				if (e.name.startsWith('.') || isSkippedDir(e.name, relDir, root)) continue;
				if (isGitIgnored(rel, true, rules)) continue;
				dirs.push({ abs: path.join(abs, e.name), rules });
			} else if (e.isFile()) {
				if (!hasScannableExtension(e.name)) continue;
				if (SKIP_FILE_RE.test(rel)) continue;
				if (isGitIgnored(rel, false, rules)) continue;
				out.push(rel);
			}
		}
		// Push in reverse so traversal stays alphabetical.
		for (let i = dirs.length - 1; i >= 0; i--) stack.push(dirs[i]);
	}
	return out;
}

/**
 * .gitignore rules that apply at `abs`: those in directories above the root
 * up to the git top level (the first ancestor with a `.git`), the root's own,
 * then each .gitignore on the way down from the root to `abs`.
 */
function rulesFor(root, abs) {
	let rules = [];
	const load = (file, baseRel, prefix) => {
		if (!fs.existsSync(file)) return;
		try {
			rules = rules.concat(parseGitignore(fs.readFileSync(file, 'utf8'), baseRel, prefix));
		} catch {
			/* unreadable .gitignore */
		}
	};

	// Ancestors of the root (monorepo: `cd apps/web && marmoui drift`).
	if (!fs.existsSync(path.join(root, '.git'))) {
		const chain = [];
		let dir = root;
		for (;;) {
			const parent = path.dirname(dir);
			if (parent === dir) {
				chain.length = 0; // no git repository above: ancestor ignores do not apply
				break;
			}
			dir = parent;
			chain.push(dir);
			if (fs.existsSync(path.join(dir, '.git'))) break;
		}
		// Outermost first, so deeper files can override with "!" rules.
		for (let i = chain.length - 1; i >= 0; i--) {
			const prefix = toPosix(path.relative(chain[i], root));
			load(path.join(chain[i], '.gitignore'), '', prefix);
		}
	}

	load(path.join(root, '.gitignore'), '');
	const rel = toPosix(path.relative(root, abs));
	if (!rel || rel.startsWith('..')) return rules;
	const parts = rel.split('/');
	for (let i = 1; i < parts.length; i++) {
		const dirRel = parts.slice(0, i).join('/');
		load(path.join(root, dirRel, '.gitignore'), dirRel);
	}
	return rules;
}

/**
 * Discover files to scan.
 *
 * @param {object} opts
 * @param {string} opts.root           absolute project root
 * @param {string[]} [opts.paths]      files/dirs (absolute or root-relative) to scan instead of the defaults
 * @param {string[]} [opts.files]      explicit repo-relative file list (changed files, hook)
 * @param {string[]} [opts.include]    include globs (config); replaces DEFAULT_INCLUDE
 * @param {string[]} [opts.ignore]     ignore globs (config)
 * @returns {string[]} sorted repo-relative posix paths
 */
function discoverFiles({ root, paths, files, include, ignore }) {
	const ignored = createMatcher(ignore);
	const keep = rel => !ignored(rel);
	let found;

	if (Array.isArray(files) && files.length) {
		// Explicit list (changed files, hook): already chosen by the caller, but
		// still normalised, confined to the root, never through a symlink, and
		// filtered by extension, the skip-list and config ignore.
		found = files
			.map(f => safeRelativeFile(root, f))
			.filter(rel => rel && hasScannableExtension(rel) && !isSkippedPath(rel, root));
	} else if (Array.isArray(paths) && paths.length) {
		found = [];
		for (const p of paths) {
			const abs = path.resolve(root, p);
			const rel = toPosix(path.relative(root, abs));
			// Paths outside the root would produce "../" findings: never scan them.
			if (rel === '..' || rel.startsWith('../') || path.isAbsolute(rel)) continue;
			let st;
			try {
				st = fs.lstatSync(abs);
			} catch {
				continue;
			}
			if (st.isFile()) {
				const safe = safeRelativeFile(root, abs);
				if (safe && hasScannableExtension(safe)) found.push(safe);
			} else if (st.isDirectory()) {
				found.push(...walkDir(root, abs, rulesFor(root, abs)));
			}
		}
	} else {
		const all = walkDir(root, root, rulesFor(root, root));
		const inc = createMatcher(include && include.length ? include : DEFAULT_INCLUDE);
		found = all.filter(inc);
		// Flat projects with no conventional source folder: scan everything.
		if (!found.length && !(include && include.length)) found = all;
	}

	return Array.from(new Set(found.filter(keep))).sort();
}

module.exports = {
	discoverFiles,
	isSkippedPath,
	isSkippedDir,
	safeRelativeFile,
	rulesFor,
	hasScannableExtension,
	looksMinified,
	parseGitignore,
	isGitIgnored,
	DEFAULT_INCLUDE,
	EXTENSIONS,
	SKIP_DIRS,
	MAX_FILE_BYTES,
};
