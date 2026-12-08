'use strict';
/**
 * `npx marmoui drift [paths...]` — command-line front end for the drift engine.
 *
 * Free mode never touches the network.
 *
 * ─── Pro module contract ──────────────────────────────────────────────────
 * If `packages/cli/pro/index.js` exists, this file requires it and calls:
 *
 *   async prepare({ root, config, flags, argv }) -> {
 *     pro?:         { extraRules?: Rule[], componentMap?: {tag: "pkg#Export"}, reportUnusedIgnores?: boolean },
 *     postProcess?: async (result) => result,   // e.g. baseline ratchet
 *     notices?:     string[],                   // shown to the user (stderr / DRIFT.md)
 *   }
 *
 *   - root:   absolute project root
 *   - config: parsed marmo.drift.json ({} when absent), including pro keys
 *   - flags:  parsed CLI flags; flags not known to the free CLI are in
 *             flags.extra (e.g. --baseline <file> -> flags.extra.baseline)
 *   - argv:   the raw argument list after "drift"
 *
 * The pro module owns licensing. When it is missing, throws, or returns
 * nothing, the CLI continues in free mode. Full contract:
 * src/drift/PRO_CONTRACT.md.
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Exit codes: 0 ok · 2 --fail-on triggered · 1 usage or internal error.
 */

const fs = require('node:fs');
const path = require('node:path');
const engine = require('./index.js');
const { FAIL_ON_LEVELS } = require('./fail-on.js');

/** Flags not handled by the free CLI that take a value (passed to pro via flags.extra). */
const PRO_VALUE_FLAGS = new Set(['baseline', 'license-key', 'license', 'comment', 'html', 'config']);

const HELP = `
marmoui drift — find design drift (hard-coded colors, arbitrary values, raw controls)

Usage:
  npx marmoui drift [paths...] [options]

Options:
  --json                 print the scan result as JSON (no table)
  --sarif <file>         write SARIF 2.1.0 (GitHub code scanning)
  --md <file>            write the agent-readable report here (default: DRIFT.md)
  --no-md                do not write DRIFT.md
  --fail-on <level>      exit 2 when findings at this level exist (error | warn)
  --files <a,b,...>      scan exactly these repo-relative files (changed files)
  --max-findings <n>     findings listed in the table (default 15, 0 = none)
  --root <dir>           project root (default: current directory)
  --quiet                no table output
  --no-color             disable ANSI colors
  --hook                 Claude Code PostToolUse hook mode: read the hook JSON on
                         stdin, scan the edited file, exit 2 with findings on stderr
                         (installed by: npx marmoui hook install)
  -h, --help             show this help

Marmo Pro (license key: npx marmoui license activate <key>):
  --baseline[=<file>]    fail only on new drift; findings already in the baseline
                         (default .marmo/drift-baseline.json) are marked, not failed
  --update-baseline      record the current findings as the baseline
  --comment[=<file>]     write the sticky PR comment (default .marmo/drift-comment.md)
  --report-unused-ignores
                         report ignore comments that suppressed nothing
                         (meta/unused-ignore, warn); also "reportUnusedIgnores": true
  --license <key>        use this key for the run (or MARMO_LICENSE)
  marmo.drift.json:      componentMap, customRules, allow, reportUnusedIgnores,
                         extends (Team)
  Prefer --flag=value for these when paths follow them.

Config: marmo.drift.json  {"rules": {"color/hex": "warn"}, "ignore": ["legacy/**"], "include": ["src/**"]}
Ignore one line: // marmo-drift-ignore-next-line [rule/id]   · whole file: marmo-drift-ignore-file
Docs: https://www.marmoui.com/docs/tools/drift
`;

class UsageError extends Error {}

/**
 * Parse arguments after "drift".
 * @param {string[]} argv
 */
function parseArgs(argv) {
	const flags = {
		json: false,
		sarif: null,
		md: 'DRIFT.md',
		failOn: null,
		files: null,
		quiet: false,
		maxFindings: 15,
		root: null,
		help: false,
		color: null,
		hook: false,
		extra: {},
	};
	const paths = [];
	const takeValue = (i, name) => {
		const v = argv[i + 1];
		if (v === undefined || (v.startsWith('-') && v !== '-')) throw new UsageError(`${name} needs a value`);
		return v;
	};
	for (let i = 0; i < argv.length; i++) {
		let a = argv[i];
		let inline = null;
		if (a.startsWith('--') && a.includes('=')) {
			inline = a.slice(a.indexOf('=') + 1);
			a = a.slice(0, a.indexOf('='));
		}
		const value = name => {
			if (inline !== null) return inline;
			const v = takeValue(i, name);
			i++;
			return v;
		};
		switch (a) {
			case '-h':
			case '--help':
				flags.help = true;
				break;
			case '--json':
				flags.json = true;
				break;
			case '--quiet':
			case '-q':
				flags.quiet = true;
				break;
			case '--sarif':
				flags.sarif = value('--sarif');
				break;
			case '--md':
				flags.md = value('--md');
				break;
			case '--no-md':
				flags.md = null;
				break;
			case '--fail-on': {
				const v = value('--fail-on');
				if (!FAIL_ON_LEVELS.includes(v)) throw new UsageError(`--fail-on must be one of: ${FAIL_ON_LEVELS.join(', ')}`);
				flags.failOn = v;
				break;
			}
			case '--files':
				flags.files = value('--files')
					.split(',')
					.map(s => s.trim())
					.filter(Boolean);
				break;
			case '--max-findings': {
				const n = Number(value('--max-findings'));
				if (!Number.isInteger(n) || n < 0) throw new UsageError('--max-findings must be a non-negative integer');
				flags.maxFindings = n;
				break;
			}
			case '--root':
				flags.root = value('--root');
				break;
			case '--no-color':
				flags.color = false;
				break;
			case '--color':
				flags.color = true;
				break;
			case '--hook':
				flags.hook = true;
				break;
			default:
				if (a.startsWith('--')) {
					const name = a.slice(2);
					if (inline !== null) flags.extra[name] = inline;
					else if (PRO_VALUE_FLAGS.has(name) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) flags.extra[name] = argv[++i];
					else flags.extra[name] = true;
				} else if (a.startsWith('-') && a !== '-') {
					throw new UsageError(`Unknown option: ${a}`);
				} else {
					paths.push(a);
				}
		}
	}
	return { flags, paths };
}

/** True when `p` is `root` or inside it. */
function isInside(root, p) {
	const rel = path.relative(root, p);
	return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Deepest directory that contains every path (a file counts as its directory). */
function commonDir(absPaths) {
	const dirs = absPaths.map(p => {
		try {
			return fs.statSync(p).isDirectory() ? p : path.dirname(p);
		} catch {
			return path.dirname(p);
		}
	});
	let common = dirs[0];
	for (const d of dirs.slice(1)) while (!isInside(common, d)) common = path.dirname(common);
	return common;
}

/** Nearest directory at or above `dir` with a .git or package.json; `dir` itself when none. */
function findProjectRoot(dir) {
	for (let d = dir; ; d = path.dirname(d)) {
		if (fs.existsSync(path.join(d, '.git')) || fs.existsSync(path.join(d, 'package.json'))) return d;
		if (path.dirname(d) === d) return dir;
	}
}

/** Load the optional pro module. Returns {mod} | {error} | null (absent). */
function loadPro() {
	if (process.env.MARMO_DRIFT_NO_PRO === '1') return null;
	const proPath = path.join(__dirname, '..', '..', 'pro', 'index.js');
	if (!fs.existsSync(proPath)) return null;
	try {
		return { mod: require(proPath) };
	} catch (error) {
		return { error };
	}
}

/**
 * Run the drift command.
 * @param {string[]} argv  arguments after "drift"
 * @param {{cwd?: string, stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream, env?: object, proModule?: object|null}} [io]
 *   proModule: inject the pro module (tests); null forces free mode; omitted = load pro/index.js if present
 * @returns {Promise<number>} exit code
 */
async function run(argv, io = {}) {
	const cwd = io.cwd || process.cwd();
	const stdout = io.stdout || process.stdout;
	const stderr = io.stderr || process.stderr;
	const env = io.env || process.env;
	const out = s => stdout.write(s.endsWith('\n') ? s : `${s}\n`);
	const err = s => stderr.write(s.endsWith('\n') ? s : `${s}\n`);

	let parsed;
	try {
		parsed = parseArgs(argv);
	} catch (e) {
		err(`marmoui drift: ${e.message}\nRun "npx marmoui drift --help" for usage.`);
		return 1;
	}
	const { flags, paths } = parsed;
	if (flags.help) {
		out(HELP);
		return 0;
	}
	// Agent hook mode (src/hook.js) has its own I/O contract and never throws.
	if (flags.hook) return require('../hook.js').runHookMode({ ...io, cwd, stdout, stderr, env, flags, loadPro });

	try {
		const absPaths = paths.map(p => path.resolve(cwd, p));
		for (const p of absPaths) if (!fs.existsSync(p)) throw new UsageError(`path not found: ${path.relative(cwd, p) || p}`);
		let root = path.resolve(cwd, flags.root || '.');
		if (!flags.root && absPaths.some(p => !isInside(root, p))) {
			// Paths outside the current directory and no --root: scan from the
			// project that contains them, so findings stay repo-relative.
			root = findProjectRoot(commonDir(absPaths));
		}
		if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new UsageError(`root is not a directory: ${root}`);
		for (const p of absPaths) {
			if (!isInside(root, p)) throw new UsageError(`path is outside the project root (${root}): ${p}. Pass --root <dir> that contains it.`);
		}

		let config = engine.loadConfig(root);
		const notices = [];

		// Optional pro hook (never required for free mode).
		let pro;
		let postProcess = null;
		const loaded = 'proModule' in io ? (io.proModule ? { mod: io.proModule } : null) : loadPro();
		if (loaded && loaded.error) {
			notices.push(`Pro module failed to load (${loaded.error.message}); running in free mode.`);
		} else if (loaded && loaded.mod) {
			const prepare = loaded.mod.prepare || loaded.mod.enhance;
			if (typeof prepare === 'function') {
				try {
					const res = (await prepare({ root, config, flags, argv: argv.slice() })) || {};
					if (res.pro && typeof res.pro === 'object') pro = res.pro;
					// The pro module may return a merged config (e.g. Team "extends").
					if (res.config && typeof res.config === 'object' && !Array.isArray(res.config)) config = res.config;
					if (typeof res.postProcess === 'function') postProcess = res.postProcess;
					if (Array.isArray(res.notices)) notices.push(...res.notices.filter(n => typeof n === 'string'));
				} catch (e) {
					notices.push(`Pro features unavailable (${e.message}); running in free mode.`);
				}
			}
		}

		let result = await engine.scan({ root, paths: absPaths.length ? absPaths : undefined, files: flags.files || undefined, config, pro });
		if (postProcess) {
			try {
				const next = await postProcess(result, { notices });
				if (next && Array.isArray(next.findings)) result = next;
			} catch (e) {
				notices.push(`Pro post-processing failed (${e.message}); showing the full free result.`);
			}
		}

		if (flags.sarif) {
			const file = path.resolve(cwd, flags.sarif);
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, `${JSON.stringify(engine.toSarif(result), null, 2)}\n`);
		}
		let mdFile = null;
		if (flags.md) {
			mdFile = path.resolve(flags.md === 'DRIFT.md' && flags.root ? root : cwd, flags.md);
			fs.mkdirSync(path.dirname(mdFile), { recursive: true });
			fs.writeFileSync(mdFile, engine.toMarkdown(result, { notices }));
		}

		if (flags.json) {
			// The ScanResult plus the published score formula (shows D) for reproducibility.
			out(JSON.stringify({ ...result, scoreFormula: engine.SCORE_FORMULA }, null, 2));
			for (const n of notices) err(n);
		} else if (!flags.quiet) {
			const color = flags.color !== null ? flags.color : Boolean(stdout.isTTY) && !env.NO_COLOR;
			out(engine.toTable(result, { color, maxFindings: flags.maxFindings, notices }));
			const wrote = [mdFile && path.relative(cwd, mdFile), flags.sarif && path.relative(cwd, path.resolve(cwd, flags.sarif))].filter(Boolean);
			if (wrote.length) out(`Wrote ${wrote.join(', ')}`);
		} else {
			for (const n of notices) err(n);
		}

		if (flags.failOn && engine.failOn(result, flags.failOn)) {
			if (!flags.json) err(`marmoui drift: failing because findings at level "${flags.failOn}" or above exist (--fail-on ${flags.failOn}).`);
			return 2;
		}
		return 0;
	} catch (e) {
		if (e instanceof UsageError || e instanceof engine.ConfigError || (e && e.name === 'GlobError')) err(`marmoui drift: ${e.message}`);
		else err(`marmoui drift: internal error: ${e && e.stack ? e.stack : e}`);
		return 1;
	}
}

/** Entry point used by bin/marmoui.js. */
function main(argv) {
	run(argv).then(
		code => {
			process.exitCode = code;
		},
		e => {
			process.stderr.write(`marmoui drift: internal error: ${e && e.stack ? e.stack : e}\n`);
			process.exitCode = 1;
		},
	);
}

module.exports = { run, main, parseArgs, loadPro, findProjectRoot, HELP, PRO_VALUE_FLAGS };
