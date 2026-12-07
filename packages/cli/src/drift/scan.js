'use strict';
/**
 * The drift scanner: reads files, runs the built-in rules (plus optional pro
 * extra rules), applies config overrides and inline ignores, and builds the
 * ScanResult (contract v1).
 *
 * Inline ignores (inside a comment, any comment syntax):
 *   marmo-drift-ignore-next-line [rule/id …] [-- reason]   ignore the next line (optionally only those rules)
 *   marmo-drift-ignore-file                                skip the whole file
 * With `reportUnusedIgnores` (Pro: --report-unused-ignores) directives that
 * suppressed nothing are reported as `meta/unused-ignore` findings.
 * The directive text inside a string literal (help text, docs pages) is not a
 * directive. Rule ids are only read from the words directly after the
 * directive; the first word that is not a rule id ends the list.
 */

const fs = require('node:fs');
const path = require('node:path');
const { discoverFiles, looksMinified, MAX_FILE_BYTES } = require('./walk.js');
const { detectTokens } = require('./tokens.js');
const { LINE_RULES, CSS_RULES, RULE_BY_ID } = require('./rules.js');
const { blankComments, lineStarts, offsetToLineCol, parseCssDeclarations } = require('./source.js');
const { computeScore } = require('./score.js');
const { toPosix } = require('./glob.js');

const SEVERITIES = new Set(['error', 'warn', 'info']);
const CODE_EXT = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.cjs']);
const CSS_EXT = new Set(['.css', '.scss']);

/**
 * Files that define tokens: hex/color literals there are definitions, not drift.
 *   - a file named tokens/theme/colors/palette/design-tokens (any directory),
 *     `*.tokens.*`, `*.theme.*`, tailwind.config.*;
 *   - a non-component module (.ts/.js/.css) inside a tokens/theme/colors
 *     directory, e.g. `theme/index.ts`, `tokens/brand.ts`.
 * React component files (.tsx/.jsx) are never token files, so
 * `components/theme/theme-toggle.tsx` is scanned like any other component.
 */
const TOKEN_NAME_RE =
	/(?:^|\/)(?:tokens?|themes?|design-tokens|colou?rs|palettes?|tailwind-theme)(?:\.[\w-]+)?\.(?:[cm]?[jt]s|s?css)$|\.(?:tokens|theme)\.[\w]+$|(?:^|\/)tailwind\.config\.[cm]?[jt]s$/i;
const TOKEN_DIR_RE = /(?:^|\/)(?:tokens?|themes?|design-tokens|colou?rs|palettes?)\//i;

function isTokenFile(rel) {
	if (/\.[jt]sx$/i.test(rel)) return false;
	return TOKEN_NAME_RE.test(rel) || TOKEN_DIR_RE.test(rel);
}

/**
 * Server-rendered email / HTML-string modules (API routes, email templates).
 * Email clients need inline literal colors, so hex there is reported as info.
 */
const EMAIL_FILE_RE =
	/(?:^|\/)(?:app|pages)\/api\/|(?:^|\/)route\.[cm]?[jt]s$|(?:^|\/)e?mails?\/|(?:^|\/)[^/]*e?mail[^/]*\.[cm]?[jt]sx?$|(?:^|\/)[^/]*(?:mjml)[^/]*\.[cm]?[jt]sx?$/i;

function isEmailFile(rel) {
	return EMAIL_FILE_RE.test(rel);
}

/**
 * Generated images (Next.js `opengraph-image`, `twitter-image`, `icon`,
 * `apple-icon` files, and any module that renders `ImageResponse` from
 * next/og or @vercel/og). Satori draws these without the app's CSS: no CSS
 * variables, no theme classes, so literal colors and sizes are the only option.
 * Every built-in finding there is info (no score weight).
 */
const IMAGE_FILE_RE = /(?:^|\/)app\/(?:[^/]+\/)*(?:opengraph-image|twitter-image|apple-icon|icon)\d*(?:\.[\w-]+)?\.[cm]?[jt]sx?$/i;
const IMAGE_RESPONSE_RE = /\bnew\s+ImageResponse\s*\(|from\s+["'](?:next\/og|@vercel\/og)["']/;

function isImageRenderFile(rel, text) {
	if (IMAGE_FILE_RE.test(rel)) return true;
	return typeof text === 'string' && /\bImageResponse\b/.test(text) && IMAGE_RESPONSE_RE.test(text);
}

/** Lines longer than this are generated data (inlined SVG, JSON, palettes): not scanned. */
const MAX_LINE_CHARS = 10000;

/* ------------------------------------------------------------------ */
/* Component map detection (element/raw-control)                       */
/* ------------------------------------------------------------------ */

const TAGS = ['button', 'input', 'select', 'textarea', 'dialog'];

const LIBRARY_MAPS = {
	marmo: { label: '@marmoui/ui', map: tag => ({ name: { button: 'Button', input: 'Input', select: 'Select', textarea: 'Textarea', dialog: 'Dialog' }[tag], from: '@marmoui/ui' }) },
	shadcn: { label: 'shadcn/ui (components/ui)', map: tag => ({ name: { button: 'Button', input: 'Input', select: 'Select', textarea: 'Textarea', dialog: 'Dialog' }[tag], from: `@/components/ui/${tag}` }) },
	chakra: { label: '@chakra-ui/react', map: tag => ({ name: { button: 'Button', input: 'Input', select: 'NativeSelect', textarea: 'Textarea', dialog: 'Dialog' }[tag], from: '@chakra-ui/react' }) },
	mui: { label: '@mui/material', map: tag => ({ name: { button: 'Button', input: 'TextField', select: 'Select', textarea: 'TextField', dialog: 'Dialog' }[tag], from: '@mui/material' }) },
};

/**
 * Decide whether the project has a component library, and which component
 * replaces each raw element. Returns {source, map: {tag: {name, from}}} or null.
 */
function detectComponentMap(root, files, proMap) {
	if (proMap && typeof proMap === 'object' && Object.keys(proMap).length) {
		const map = {};
		for (const [tag, spec] of Object.entries(proMap)) {
			if (typeof spec !== 'string') continue;
			const [from, name] = spec.includes('#') ? spec.split('#') : [spec, tag[0].toUpperCase() + tag.slice(1)];
			map[tag.toLowerCase()] = { name, from };
		}
		if (Object.keys(map).length) return { source: 'config', map };
	}
	let lib = null;
	const order = ['marmo', 'shadcn', 'chakra', 'mui'];
	const seen = new Set();
	for (const f of files) {
		if (!/\.[cm]?[jt]sx?$/.test(f.file)) continue;
		const t = f.text;
		if (/from\s+["']@marmoui\/ui["']/.test(t)) seen.add('marmo');
		if (/from\s+["'](?:@|~|\.{1,2}(?:\/\.\.)*)\/(?:src\/)?components\/ui\/[\w-]+["']/.test(t)) seen.add('shadcn');
		if (/from\s+["']@chakra-ui\/react["']/.test(t)) seen.add('chakra');
		if (/from\s+["']@mui\/material(?:\/\w+)?["']/.test(t)) seen.add('mui');
	}
	if (!seen.has('shadcn')) {
		for (const d of ['components/ui', 'src/components/ui']) {
			try {
				if (fs.statSync(path.join(root, d)).isDirectory()) seen.add('shadcn');
			} catch {
				/* not present */
			}
		}
	}
	for (const k of order) if (seen.has(k)) {
		lib = k;
		break;
	}
	if (!lib) return null;
	const map = {};
	for (const tag of TAGS) map[tag] = LIBRARY_MAPS[lib].map(tag);
	return { source: LIBRARY_MAPS[lib].label, map };
}

/** Component names a file defines (so its own implementation is not flagged). */
function definedComponents(text) {
	const names = new Set();
	for (const m of text.matchAll(/(?:function|const|let|class)\s+([A-Z][A-Za-z0-9]*)\b/g)) names.add(m[1]);
	return names;
}

/* ------------------------------------------------------------------ */
/* Inline ignores                                                      */
/* ------------------------------------------------------------------ */

const RULE_ID_RE = /^[a-z][\w-]*\/[\w-]+$/i;

/**
 * Parse ignore directives. A directive counts only when it sits inside a
 * comment, i.e. its characters are blanked in `cleanLines` (the comment-free
 * text). In plain .css, `// …` lines are accepted too (not real CSS comments,
 * but a common habit).
 * @param {string[]} rawLines
 * @param {string[]} cleanLines  same lines with comments replaced by spaces
 * @param {{slashLineComments?: boolean}} [opts]
 * @returns {{file: boolean, lines: Map<number, Set<string>|null>, directives: object[]}}
 *   `lines`: target line numbers (0-based) → rule ids (null = all rules).
 *   `directives`: one entry per directive, used to report unused ignores:
 *   {kind: "file"|"next-line", line (1-based), col (1-based), target (0-based
 *   line, next-line only), rules: string[]|null, used: Set<string>, usedAny: boolean}
 */
function parseIgnores(rawLines, cleanLines, opts = {}) {
	const res = { file: false, lines: new Map(), directives: [] };
	const inComment = (i, idx) => {
		if (!cleanLines) return true;
		const c = cleanLines[i] || '';
		if (c.slice(idx, idx + 'marmo-drift-ignore'.length).trim() === '') return true;
		return Boolean(opts.slashLineComments) && /^\s*\/\//.test(rawLines[i].slice(0, idx));
	};
	for (let i = 0; i < rawLines.length; i++) {
		const l = rawLines[i];
		if (!l.includes('marmo-drift-ignore')) continue;
		for (const m of l.matchAll(/marmo-drift-ignore-(file|next-line)\b/g)) {
			if (!inComment(i, m.index)) continue;
			if (m[1] === 'file') {
				res.file = true;
				res.directives.push({ kind: 'file', line: i + 1, col: m.index + 1, target: null, rules: null, used: new Set(), usedAny: false });
				continue;
			}
			// Rule ids: the run of id-shaped words right after the directive.
			const rest = l.slice(m.index + m[0].length).replace(/\*\/.*$|-->.*$|\}.*$/, '');
			const ids = [];
			for (const word of rest.split(/[\s,]+/).filter(Boolean)) {
				if (!RULE_ID_RE.test(word)) break;
				ids.push(word);
			}
			const target = i + 1;
			const rules = ids.length ? ids : null;
			res.directives.push({ kind: 'next-line', line: i + 1, col: m.index + 1, target, rules, used: new Set(), usedAny: false });
			// Several directives may target one line: null (all rules) wins, else the union.
			const prev = res.lines.get(target);
			if (rules === null || prev === null) res.lines.set(target, null);
			else res.lines.set(target, new Set([...(prev || []), ...(rules || [])]));
		}
	}
	return res;
}

/**
 * True when a next-line directive suppresses `rule` on `line0`. Marks every
 * matching directive as used (for --report-unused-ignores).
 */
function isIgnored(ignores, line0, rule) {
	if (!ignores.lines.has(line0)) return false;
	const set = ignores.lines.get(line0);
	if (!(set === null || set.has(rule))) return false;
	for (const d of ignores.directives || []) {
		if (d.kind !== 'next-line' || d.target !== line0) continue;
		if (d.rules === null || d.rules.includes(rule)) {
			d.usedAny = true;
			d.used.add(rule);
		}
	}
	return true;
}

/** Rule id of the findings that report ignore directives which suppressed nothing (Pro). */
const UNUSED_IGNORE_RULE = 'meta/unused-ignore';

/**
 * Findings for directives that suppressed nothing. A next-line directive with
 * rule ids is reported when any listed id matched nothing on its line.
 */
function unusedIgnoreFindings(ignores, { file, ruleConfig, fileDirectiveUsed }) {
	const configured = ruleConfig[UNUSED_IGNORE_RULE];
	if (configured === 'off') return [];
	const severity = SEVERITIES.has(configured) ? configured : RULE_BY_ID.get(UNUSED_IGNORE_RULE).severity;
	const out = [];
	for (const d of ignores.directives) {
		let value;
		let message;
		if (d.kind === 'file') {
			if (fileDirectiveUsed) continue;
			value = 'marmo-drift-ignore-file';
			message = 'Unused `marmo-drift-ignore-file`: the file has no drift findings to suppress. Remove the comment.';
		} else if (!d.usedAny) {
			value = `marmo-drift-ignore-next-line${d.rules ? ` ${d.rules.join(' ')}` : ''}`;
			message = `Unused \`marmo-drift-ignore-next-line\`: nothing on line ${d.target + 1} was suppressed. Remove the comment.`;
		} else if (d.rules && d.rules.some(r => !d.used.has(r))) {
			const unused = d.rules.filter(r => !d.used.has(r));
			value = `marmo-drift-ignore-next-line ${d.rules.join(' ')}`;
			message = `Unused rule id(s) in \`marmo-drift-ignore-next-line\`: ${unused.map(r => `\`${r}\``).join(', ')} matched nothing on line ${d.target + 1}. Remove them from the comment.`;
		} else continue;
		out.push({ file, line: d.line, col: d.col, rule: UNUSED_IGNORE_RULE, severity, value, message, suggestion: null });
	}
	return out;
}

/* ------------------------------------------------------------------ */
/* Per-file scanning                                                   */
/* ------------------------------------------------------------------ */

/**
 * Scan one file's text. Pure function (no fs) — used by scan() and unit tests.
 *
 * @param {string} text
 * @param {object} opts
 * @param {string} opts.file                 repo-relative posix path (extension drives rule selection)
 * @param {object} [opts.tokens]             detectTokens() result
 * @param {object} [opts.componentMap]       {tag: {name, from}} or null
 * @param {object} [opts.ruleConfig]         {"rule/id": "off"|"error"|"warn"|"info"}
 * @param {Array}  [opts.extraRules]         pro extra rules [{id, severity, message, test(line, ctx)}]
 * @param {boolean} [opts.reportUnusedIgnores] also report ignore directives that suppressed
 *   nothing, as `meta/unused-ignore` findings (enabled by the pro module)
 * @returns {{findings: object[], lines: number, ignoredFile: boolean}}
 */
function scanText(text, opts) {
	const file = toPosix(opts.file);
	const ext = path.extname(file).toLowerCase();
	const ruleConfig = opts.ruleConfig || {};
	const src = String(text).replace(/\r\n?/g, '\n');
	const rawLines = src.split('\n');
	const isCss = CSS_EXT.has(ext);
	const isCode = CODE_EXT.has(ext);
	const clean = blankComments(src, { lineComments: ext !== '.css', regex: isCode });
	const cleanLines = clean.split('\n');
	const ignores = parseIgnores(rawLines, cleanLines, { slashLineComments: ext === '.css' });
	const reportUnused = Boolean(opts.reportUnusedIgnores);
	// With unused-ignore reporting on, an ignored file is still scanned to learn
	// whether the file directive suppressed anything; its findings are dropped.
	if (ignores.file && !reportUnused) return { findings: [], lines: 0, ignoredFile: true };

	const ctx = {
		file,
		ext,
		isJsx: ext === '.tsx' || ext === '.jsx',
		isTokenFile: isTokenFile(file),
		isImageFile: false,
		isEmailFile: false,
		tokens: opts.tokens || null,
		componentMap: opts.componentMap || null,
		definedComponents: null,
		// Comment-blanked lines and the current index, for rules that read a tag spanning lines.
		lines: cleanLines,
		lineIndex: null,
	};
	ctx.isImageFile = isImageRenderFile(file, src);
	ctx.isEmailFile = ctx.isImageFile || isEmailFile(file);
	if (ctx.isJsx && ctx.componentMap) ctx.definedComponents = definedComponents(src);

	const findings = [];
	const push = (rule, line0, col0, value, suggestion, message, sevOverride) => {
		const configured = ruleConfig[rule];
		if (configured === 'off') return;
		if (isIgnored(ignores, line0, rule)) return;
		const meta = RULE_BY_ID.get(rule);
		let severity = sevOverride || (meta ? meta.severity : 'warn');
		if (ctx.isImageFile && meta) severity = 'info';
		if (SEVERITIES.has(configured)) severity = configured;
		findings.push({
			file,
			line: line0 + 1,
			col: col0 + 1,
			rule,
			severity,
			value,
			message: message || defaultMessage(rule, value, suggestion),
			suggestion: suggestion == null ? null : suggestion,
		});
	};

	if (isCode) {
		for (let i = 0; i < cleanLines.length; i++) {
			const line = cleanLines[i];
			if (!line.trim() || line.length > MAX_LINE_CHARS) continue;
			ctx.lineIndex = i;
			for (const rule of LINE_RULES) {
				for (const hit of rule.check(line, ctx)) push(rule.id, i, hit.index, hit.value, hit.suggestion, hit.message, hit.severity);
			}
		}
	} else if (isCss) {
		const starts = lineStarts(clean);
		for (const decl of parseCssDeclarations(clean)) {
			for (const rule of CSS_RULES) {
				for (const hit of rule.check(decl, ctx)) {
					const { line, col } = offsetToLineCol(starts, hit.offset);
					push(rule.id, line, col, hit.value, hit.suggestion, hit.message, hit.severity);
				}
			}
		}
		// Tailwind utilities used through @apply.
		for (let i = 0; i < cleanLines.length; i++) {
			const line = cleanLines[i];
			if (line.length > MAX_LINE_CHARS || !/@apply\b/.test(line)) continue;
			for (const rule of LINE_RULES) {
				if (rule.appliesTo !== 'utility') continue;
				for (const hit of rule.check(line, ctx)) push(rule.id, i, hit.index, hit.value, hit.suggestion, hit.message, hit.severity);
			}
		}
	}

	// Pro extension point: extra line rules (custom regex rules etc.).
	if (Array.isArray(opts.extraRules) && opts.extraRules.length) {
		for (let i = 0; i < cleanLines.length; i++) {
			const line = cleanLines[i];
			if (!line.trim() || line.length > MAX_LINE_CHARS) continue;
			for (const rule of opts.extraRules) {
				if (!rule || typeof rule.test !== 'function' || !rule.id) continue;
				let hits;
				try {
					hits = rule.test(line, { file, ext, lineNumber: i + 1, rawLine: rawLines[i], tokens: ctx.tokens, componentMap: ctx.componentMap }) || [];
				} catch {
					hits = [];
				}
				for (const h of hits) {
					const col = Math.max(1, Number(h.col) || 1);
					push(rule.id, i, col - 1, String(h.value ?? ''), h.suggestion ?? null, h.message || rule.message, SEVERITIES.has(rule.severity) ? rule.severity : 'warn');
				}
			}
		}
	}

	const byPosition = (a, b) => a.line - b.line || a.col - b.col || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0);
	if (ignores.file) {
		// reportUnused is on here. A used file directive hides everything else.
		const fileDirectiveUsed = findings.length > 0;
		const unused = fileDirectiveUsed ? [] : unusedIgnoreFindings(ignores, { file, ruleConfig, fileDirectiveUsed });
		return { findings: unused.sort(byPosition), lines: 0, ignoredFile: true };
	}
	if (reportUnused) findings.push(...unusedIgnoreFindings(ignores, { file, ruleConfig, fileDirectiveUsed: false }));
	findings.sort(byPosition);
	return { findings, lines: rawLines.length, ignoredFile: false };
}

function defaultMessage(rule, value, suggestion) {
	const meta = RULE_BY_ID.get(rule);
	const title = meta ? meta.title : rule;
	return suggestion ? `${title} \`${value}\`: use \`${suggestion}\`.` : `${title} \`${value}\`.`;
}

/* ------------------------------------------------------------------ */
/* scan()                                                              */
/* ------------------------------------------------------------------ */

/**
 * Scan a project.
 *
 * @param {object} opts
 * @param {string} [opts.root=process.cwd()]
 * @param {string[]} [opts.paths]    dirs/files to scan instead of the default include globs
 * @param {string[]} [opts.files]    explicit repo-relative file list (changed files / hook)
 * @param {object} [opts.config]     marmo.drift.json contents (loaded from root when omitted)
 * @param {object} [opts.pro]        {extraRules, componentMap, reportUnusedIgnores} supplied by the pro module
 * @param {(file: string) => string|null} [opts.readFile]
 *   read a file's text instead of the working tree (null = the file does not
 *   exist there). Used to score the PR's changed files at the base commit.
 * @returns {Promise<object>} ScanResult v1
 */
async function scan(opts = {}) {
	const root = path.resolve(opts.root || process.cwd());
	const config = opts.config || require('./config.js').loadConfig(root);
	const pro = opts.pro || {};
	const rel = discoverFiles({
		root,
		paths: opts.paths,
		files: opts.files,
		include: Array.isArray(config.include) ? config.include : undefined,
		ignore: Array.isArray(config.ignore) ? config.ignore : undefined,
	});

	const files = [];
	for (const file of rel) {
		const abs = path.join(root, file);
		let text;
		if (typeof opts.readFile === 'function') {
			// Caller-supplied contents (e.g. the same files at the PR base commit).
			try {
				text = opts.readFile(file);
			} catch {
				text = null;
			}
			if (typeof text !== 'string' || text.length > MAX_FILE_BYTES) continue;
			if (text.includes('\u0000') || looksMinified(text)) continue;
			files.push({ file, text });
			continue;
		}
		try {
			const st = fs.lstatSync(abs); // never read through a symlink
			if (!st.isFile() || st.size > MAX_FILE_BYTES) continue;
			text = fs.readFileSync(abs, 'utf8');
		} catch {
			continue;
		}
		if (text.includes('\u0000') || looksMinified(text)) continue;
		files.push({ file, text });
	}

	const extraDirs = [];
	for (const p of opts.paths || []) {
		const r = toPosix(path.relative(root, path.resolve(root, p)));
		if (r && r !== '..' && !r.startsWith('../') && !path.isAbsolute(r)) extraDirs.push(r);
	}
	// Explicit files: their (already validated, root-relative) directories.
	if (Array.isArray(opts.files) && opts.files.length) for (const f of files) {
		const d = path.posix.dirname(f.file);
		if (d !== '.') extraDirs.push(d);
	}
	const tokenSets = detectPackageTokens({ root, files, extraDirs });
	const tokens = tokenSets.union;
	const componentMap = detectComponentMap(root, files, pro.componentMap || null);

	const findings = [];
	const pkgCache = new Map();
	let linesScanned = 0;
	let filesScanned = 0;
	for (const f of files) {
		const res = scanText(f.text, {
			file: f.file,
			tokens: tokenSets.forFile(f.file),
			componentMap: componentMap && !isComponentLibraryFile(f.file, componentMap, root, pkgCache) ? componentMap.map : null,
			ruleConfig: config.rules || {},
			extraRules: pro.extraRules,
			reportUnusedIgnores: pro.reportUnusedIgnores === true,
		});
		filesScanned++;
		linesScanned += res.lines;
		findings.push(...res.findings);
	}

	findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.col - b.col));
	return buildResult({ root, tokens, findings, filesScanned, linesScanned, componentMap });
}

/**
 * Detect tokens per package. In a monorepo every package has its own theme
 * (tailwind.config, globals.css), so files are grouped by their nearest
 * package.json directory and each group gets the tokens found in its own
 * package (plus anything at the root and in between). Files outside any
 * package use the root group.
 *
 * @returns {{union: object, forFile: (file: string) => object}}
 *   union: tokens for the result (mode "tokens" if any package has tokens;
 *   colors and sources are the union of all packages)
 */
function detectPackageTokens({ root, files, extraDirs }) {
	const dirCache = new Map();
	const groups = new Map(); // pkgDir -> files[]
	const pkgOf = new Map(); // file -> pkgDir
	for (const f of files) {
		const dir = nearestPackageDir(root, path.posix.dirname(f.file), dirCache);
		pkgOf.set(f.file, dir);
		if (!groups.has(dir)) groups.set(dir, []);
		groups.get(dir).push(f);
	}
	if (!groups.size) groups.set('', []);

	const byPkg = new Map();
	for (const [dir, group] of groups) {
		const dirs = extraDirs.filter(d => !dir || d === dir || d.startsWith(`${dir}/`));
		if (dir) dirs.push(dir);
		byPkg.set(dir, detectTokens({ root, files: group, extraDirs: dirs }));
	}

	const names = new Set();
	const sources = new Set();
	const values = new Map();
	for (const t of byPkg.values()) {
		for (const c of t.colors) names.add(c);
		for (const s of t.sources) sources.add(s);
		if (t.values) for (const [k, v] of t.values) if (!values.has(k)) values.set(k, v);
	}
	const anyTokens = Array.from(byPkg.values()).some(t => t.mode === 'tokens');
	const union = { mode: anyTokens ? 'tokens' : 'generic', colors: Array.from(names).sort(), sources: Array.from(sources).sort() };
	Object.defineProperty(union, 'values', { value: values, enumerable: false });
	return { union, forFile: file => byPkg.get(pkgOf.get(file)) || union };
}

/** Root-relative directory of the nearest package.json at or above `dirRel` ('' = root / none). */
function nearestPackageDir(root, dirRel, cache) {
	const key = dirRel === '.' ? '' : dirRel;
	if (!key || key.startsWith('..')) return '';
	if (cache.has(key)) return cache.get(key);
	let found;
	try {
		found = fs.statSync(path.join(root, key, 'package.json')).isFile() ? key : null;
	} catch {
		found = null;
	}
	if (found === null) found = nearestPackageDir(root, path.posix.dirname(key), cache);
	cache.set(key, found);
	return found;
}

/**
 * Files that implement the component library render raw elements by design:
 * shadcn's components/ui, and any file inside the package the map points at
 * (e.g. scanning @marmoui/ui's own source).
 */
function isComponentLibraryFile(file, componentMap, root, pkgCache) {
	if (/(?:^|\/)components\/ui\//.test(file)) return true;
	const name = nearestPackageName(root, path.posix.dirname(file), pkgCache);
	if (!name) return false;
	return Object.values(componentMap.map).some(t => t && t.from === name);
}

/** Name from the nearest package.json at or above `dirRel` (within root). Cached per dir. */
function nearestPackageName(root, dirRel, cache) {
	const key = dirRel === '.' ? '' : dirRel;
	if (cache.has(key)) return cache.get(key);
	let name = null;
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, key, 'package.json'), 'utf8'));
		name = typeof pkg.name === 'string' ? pkg.name : null;
	} catch {
		name = key && !key.startsWith('..') ? nearestPackageName(root, path.posix.dirname(key), cache) : null;
	}
	cache.set(key, name);
	return name;
}

/** Assemble a ScanResult from findings (also used after pro post-processing). */
function buildResult({ root, tokens, findings, filesScanned, linesScanned, componentMap }) {
	const byRule = {};
	const byFile = {};
	for (const f of findings) {
		byRule[f.rule] = (byRule[f.rule] || 0) + 1;
		byFile[f.file] = (byFile[f.file] || 0) + 1;
	}
	const score = computeScore({ findings, linesScanned });
	const result = {
		version: 1,
		root,
		score: score.score,
		filesScanned,
		linesScanned,
		tokens: { mode: tokens.mode, colors: tokens.colors, sources: tokens.sources },
		findings,
		byRule,
		byFile,
	};
	// Extra context for reports, kept out of JSON output.
	Object.defineProperty(result, 'meta', {
		value: { scoreDetail: score, componentLibrary: componentMap ? componentMap.source : null },
		enumerable: false,
	});
	return result;
}

module.exports = { scan, scanText, buildResult, detectComponentMap, detectPackageTokens, parseIgnores, isTokenFile, isEmailFile, isImageRenderFile, MAX_LINE_CHARS, UNUSED_IGNORE_RULE };
