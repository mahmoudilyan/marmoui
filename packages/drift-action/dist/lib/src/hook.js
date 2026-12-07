'use strict';
/**
 * Claude Code agent hook for drift.
 *
 *   npx marmoui hook install [--global]    add a PostToolUse hook to .claude/settings.json
 *                                          (--global: ~/.claude/settings.json)
 *   npx marmoui hook uninstall [--global]  remove only the Marmo entry
 *   npx marmoui hook status [--global]     show whether it is installed
 *
 * The installed hook runs `npx -y marmoui@latest drift --hook` after every
 * Edit / Write / MultiEdit. Hook mode (runHookMode) reads the hook JSON on
 * stdin, scans only the edited file and, when it has new drift, prints a short
 * list on stderr and exits 2. For PostToolUse hooks Claude Code shows stderr of
 * an exit-2 command to the model, so the agent fixes the drift before it says
 * "done". Exit 0 (silent) otherwise, and on any internal error: a broken hook
 * must never block the agent.
 *
 * Settings shape (Claude Code hooks):
 *   {"hooks": {"PostToolUse": [{"matcher": "Edit|Write|MultiEdit",
 *                               "hooks": [{"type": "command", "command": "…"}]}]}}
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOOK_EVENT = 'PostToolUse';
const HOOK_MATCHER = 'Edit|Write|MultiEdit';
const HOOK_COMMAND = 'npx -y marmoui@latest drift --hook';
/** Recognizes our command, including older/pinned variants ("marmoui@0.3.0 drift --hook", a global "marmoui drift --hook"). */
const OUR_COMMAND_RE = /\bmarmoui(?:@[\w.-]+)?\s+drift\b.*--hook\b/;
const MAX_LISTED = 15;
const STDIN_TIMEOUT_MS = 3000;
/** Same default as pro/baseline.js; used automatically in hook mode when the file exists. */
const DEFAULT_BASELINE = '.marmo/drift-baseline.json';

/* ------------------------------------------------------------------ */
/* settings.json editing                                               */
/* ------------------------------------------------------------------ */

function settingsPath({ global, cwd, home }) {
	return global ? path.join(home || os.homedir(), '.claude', 'settings.json') : path.join(cwd, '.claude', 'settings.json');
}

/** Read settings; {} when missing, null when unparseable. Also returns the indent style. */
function readSettings(file) {
	let text;
	try {
		text = fs.readFileSync(file, 'utf8');
	} catch {
		return { data: {}, indent: 2, existed: false };
	}
	if (!text.trim()) return { data: {}, indent: 2, existed: true };
	try {
		const data = JSON.parse(text);
		if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
		const m = /\n([ \t]+)"/.exec(text);
		return { data, indent: m ? (m[1].includes('\t') ? '\t' : m[1].length) : 2, existed: true };
	} catch {
		return null;
	}
}

function isOurHook(h) {
	return Boolean(h && typeof h === 'object' && typeof h.command === 'string' && OUR_COMMAND_RE.test(h.command));
}

/**
 * Add (or update) our PostToolUse hook in a settings object, leaving every
 * other hook and setting untouched. Returns "added" | "updated" | "unchanged".
 */
function addHook(settings) {
	if (!settings.hooks || typeof settings.hooks !== 'object' || Array.isArray(settings.hooks)) settings.hooks = {};
	if (!Array.isArray(settings.hooks[HOOK_EVENT])) settings.hooks[HOOK_EVENT] = [];
	const groups = settings.hooks[HOOK_EVENT];
	for (const g of groups) {
		if (!g || !Array.isArray(g.hooks)) continue;
		const idx = g.hooks.findIndex(isOurHook);
		if (idx === -1) continue;
		const h = g.hooks[idx];
		if (g.matcher === HOOK_MATCHER && h.type === 'command' && h.command === HOOK_COMMAND) return 'unchanged';
		// Bring an older entry up to date in place (only our own hook object).
		g.hooks[idx] = { ...h, type: 'command', command: HOOK_COMMAND };
		if (g.hooks.length === 1) g.matcher = HOOK_MATCHER;
		return 'updated';
	}
	groups.push({ matcher: HOOK_MATCHER, hooks: [{ type: 'command', command: HOOK_COMMAND }] });
	return 'added';
}

/**
 * Remove our hook only. Empty matcher groups we leave behind, and empty
 * PostToolUse / hooks containers, are removed. Returns the number removed.
 */
function removeHook(settings) {
	const groups = settings && settings.hooks && Array.isArray(settings.hooks[HOOK_EVENT]) ? settings.hooks[HOOK_EVENT] : null;
	if (!groups) return 0;
	let removed = 0;
	const kept = [];
	for (const g of groups) {
		if (!g || !Array.isArray(g.hooks)) {
			kept.push(g);
			continue;
		}
		const rest = g.hooks.filter(h => !isOurHook(h));
		removed += g.hooks.length - rest.length;
		if (rest.length === g.hooks.length) kept.push(g);
		else if (rest.length) kept.push({ ...g, hooks: rest });
	}
	if (!removed) return 0;
	if (kept.length) settings.hooks[HOOK_EVENT] = kept;
	else delete settings.hooks[HOOK_EVENT];
	if (!Object.keys(settings.hooks).length) delete settings.hooks;
	return removed;
}

function hasHook(settings) {
	const groups = settings && settings.hooks && Array.isArray(settings.hooks[HOOK_EVENT]) ? settings.hooks[HOOK_EVENT] : [];
	return groups.some(g => g && Array.isArray(g.hooks) && g.hooks.some(isOurHook));
}

const HELP = `
marmoui hook — Claude Code hook that checks every file the agent edits for design drift

Usage:
  npx marmoui hook install [--global]     add the PostToolUse hook to .claude/settings.json
                                          (--global: ~/.claude/settings.json)
  npx marmoui hook uninstall [--global]   remove it (other hooks are left alone)
  npx marmoui hook status [--global]      show whether it is installed

The hook runs "${HOOK_COMMAND}" after Edit, Write and MultiEdit.
When the edited file has drift, the findings go back to the agent so it fixes
them before finishing. Free: built-in rules. Pro: your rules, component map and
baseline (only new drift is reported).
`;

/**
 * `marmoui hook <install|uninstall|status>`.
 * @param {string[]} argv arguments after "hook"
 * @param {{cwd?: string, home?: string, stdout?, stderr?}} [io]
 * @returns {number} exit code
 */
function runHookCommand(argv, io = {}) {
	const cwd = io.cwd || process.cwd();
	const out = s => (io.stdout || process.stdout).write(`${s}\n`);
	const err = s => (io.stderr || process.stderr).write(`${s}\n`);
	const sub = argv.find(a => !a.startsWith('-'));
	const global = argv.includes('--global');
	if (!sub || argv.includes('--help') || argv.includes('-h')) {
		out(HELP);
		return 0;
	}
	const file = settingsPath({ global, cwd, home: io.home });
	const shown = global ? file : path.relative(cwd, file);
	const settings = readSettings(file);
	if (!settings) {
		err(`marmoui hook: ${shown} is not a valid JSON object; fix it first, nothing was changed.`);
		return 1;
	}
	const write = () => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, `${JSON.stringify(settings.data, null, settings.indent)}\n`);
	};

	if (sub === 'install') {
		const r = addHook(settings.data);
		if (r !== 'unchanged') write();
		out(r === 'unchanged' ? `Drift hook already installed in ${shown}.` : `${r === 'added' ? 'Installed' : 'Updated'} the drift hook in ${shown}.`);
		out(`  ${HOOK_EVENT} · matcher "${HOOK_MATCHER}" · ${HOOK_COMMAND}`);
		out('  Restart Claude Code (or run /hooks) to load it.');
		if (!global) out('  Commit .claude/settings.json to share it with your team.');
		return 0;
	}
	if (sub === 'uninstall') {
		const n = settings.existed ? removeHook(settings.data) : 0;
		if (n) write();
		out(n ? `Removed the drift hook from ${shown}.` : `No drift hook found in ${shown}.`);
		return 0;
	}
	if (sub === 'status') {
		out(hasHook(settings.data) ? `Drift hook installed in ${shown}.` : `Drift hook not installed in ${shown}. Run: npx marmoui hook install${global ? ' --global' : ''}`);
		return 0;
	}
	err(`marmoui hook: unknown subcommand "${sub}"\n${HELP}`);
	return 1;
}

/* ------------------------------------------------------------------ */
/* drift --hook                                                        */
/* ------------------------------------------------------------------ */

/** Read all of stdin as text (resolves "" on TTY, error or timeout). */
function readStdin(stream, timeoutMs = STDIN_TIMEOUT_MS) {
	return new Promise(resolve => {
		if (!stream || stream.isTTY) return resolve('');
		let data = '';
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			resolve(data);
		};
		const timer = setTimeout(finish, timeoutMs);
		if (typeof timer.unref === 'function') timer.unref();
		stream.setEncoding && stream.setEncoding('utf8');
		stream.on('data', c => {
			data += c;
		});
		stream.on('end', finish);
		stream.on('error', finish);
	});
}

/** Files named by the hook payload (Edit / Write / MultiEdit use tool_input.file_path). */
function filesFromPayload(payload) {
	const input = payload && payload.tool_input;
	if (!input || typeof input !== 'object') return [];
	const files = [];
	if (typeof input.file_path === 'string') files.push(input.file_path);
	if (Array.isArray(input.edits)) for (const e of input.edits) if (e && typeof e.file_path === 'string') files.push(e.file_path);
	return Array.from(new Set(files));
}

/**
 * Hook mode. Always resolves to an exit code: 2 = new drift (stderr goes to
 * the agent), 0 = clean, not applicable, or internal error.
 *
 * @param {object} io  {stdin?, stdout?, stderr?, cwd?, env?, flags?, loadPro?, proModule?}
 */
async function runHookMode(io = {}) {
	const stderr = io.stderr || process.stderr;
	const env = io.env || process.env;
	try {
		const raw = typeof io.stdinText === 'string' ? io.stdinText : await readStdin(io.stdin || process.stdin);
		if (!raw.trim()) return 0;
		let payload;
		try {
			payload = JSON.parse(raw);
		} catch {
			return 0;
		}
		const root = path.resolve(env.CLAUDE_PROJECT_DIR || (typeof payload.cwd === 'string' && payload.cwd) || io.cwd || process.cwd());
		const { hasScannableExtension, isSkippedPath } = require('./drift/walk.js');
		const { toPosix } = require('./drift/glob.js');
		const rels = [];
		for (const f of filesFromPayload(payload)) {
			const abs = path.resolve(root, f);
			const rel = toPosix(path.relative(root, abs));
			if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue; // outside the project
			if (!hasScannableExtension(rel) || isSkippedPath(rel, root)) continue;
			rels.push(rel);
		}
		if (!rels.length) return 0;

		const engine = require('./drift/index.js');
		let config = engine.loadConfig(root);

		// Pro (optional): same module as the CLI; the baseline applies automatically when present.
		let pro;
		let postProcess = null;
		const loaded = 'proModule' in io ? (io.proModule ? { mod: io.proModule } : null) : typeof io.loadPro === 'function' ? io.loadPro() : null;
		if (loaded && loaded.mod && typeof loaded.mod.prepare === 'function') {
			try {
				const extra = {};
				if (fs.existsSync(path.join(root, DEFAULT_BASELINE))) extra.baseline = DEFAULT_BASELINE;
				const flags = { ...(io.flags || {}), files: rels, hook: true, failOn: null, extra };
				const res = (await loaded.mod.prepare({ root, config, flags, argv: [], env })) || {};
				if (res.pro && typeof res.pro === 'object') pro = res.pro;
				if (res.config && typeof res.config === 'object') config = res.config;
				if (typeof res.postProcess === 'function') postProcess = res.postProcess;
			} catch {
				/* free mode */
			}
		}

		let result = await engine.scan({ root, files: rels, config, pro });
		if (postProcess) {
			try {
				const next = await postProcess(result, { notices: [] });
				if (next && Array.isArray(next.findings)) result = next;
			} catch {
				/* keep the free result */
			}
		}

		const fresh = result.findings
			.filter(f => !f.baseline && (f.severity === 'error' || f.severity === 'warn'))
			.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.col - b.col));
		if (!fresh.length) return 0;
		const lines = [`Design drift in ${rels.length === 1 ? rels[0] : `${rels.length} files`} (${fresh.length} finding${fresh.length === 1 ? '' : 's'}). Fix these with the project's tokens and components:`];
		for (const f of fresh.slice(0, MAX_LISTED)) {
			const sugg = f.suggestion ? ` → use ${f.suggestion}` : '';
			lines.push(`- ${f.file}:${f.line}:${f.col} [${f.rule}] ${f.value}${sugg}`);
		}
		if (fresh.length > MAX_LISTED) lines.push(`- …and ${fresh.length - MAX_LISTED} more (run: npx marmoui drift ${rels.join(' ')})`);
		lines.push('If a value is intentional, add "// marmo-drift-ignore-next-line <rule>" above it.');
		stderr.write(`${lines.join('\n')}\n`);
		return 2;
	} catch {
		return 0;
	}
}

module.exports = {
	HOOK_EVENT,
	HOOK_MATCHER,
	HOOK_COMMAND,
	addHook,
	removeHook,
	hasHook,
	settingsPath,
	runHookCommand,
	runHookMode,
	filesFromPayload,
	readStdin,
	HELP,
};
