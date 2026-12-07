#!/usr/bin/env node
/**
 * marmoui — set up Marmo UI for your AI agent.
 *
 *   npx marmoui init            configure every detected client in this project
 *   npx marmoui init --global   also write user-level configs (~/.codeium, …)
 *   npx marmoui mcp             run the bundled Marmo UI MCP server on stdio
 *   npx marmoui drift [paths]   scan for design drift, write DRIFT.md (src/drift)
 *   npx marmoui license …       activate / inspect a Marmo Pro key (src/license.js)
 *   npx marmoui hook install    add the Claude Code drift hook (src/hook.js)
 *
 * Zero dependencies. `init` writes/merges the marmo-ui MCP server entry into
 * each client's config file and never touches anything else in those files.
 * `mcp` starts the server shipped in ../mcp — it runs locally, needs no
 * account, and makes no network requests.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const SERVER_NAME = 'marmo-ui';
const MCP_BUNDLE = path.join(__dirname, '..', 'mcp', 'marmo-mcp.mjs');
/** What every client is told to run. */
// Native Windows clients cannot spawn `npx` directly (it is a .cmd shim).
const IS_WINDOWS = process.platform === 'win32';
const MCP_COMMAND = IS_WINDOWS ? 'cmd' : 'npx';
const MCP_ARGS = IS_WINDOWS
	? ['/c', 'npx', '-y', 'marmoui@latest', 'mcp']
	: ['-y', 'marmoui@latest', 'mcp'];

const args = process.argv.slice(2);
// `--token <value>` was accepted before the hosted server was retired. Drop the
// flag and its value so an old invocation still resolves to the right command.
const tokenIdx = args.indexOf('--token');
const hadToken = tokenIdx !== -1;
if (hadToken) args.splice(tokenIdx, 2);
const command = args.find(a => !a.startsWith('-')) || 'help';
const flags = new Set(args.filter(a => a.startsWith('--')));

const ESC = '\u001b';
const bold = s => `${ESC}[1m${s}${ESC}[0m`;
const dim = s => `${ESC}[2m${s}${ESC}[0m`;
const green = s => `${ESC}[32m${s}${ESC}[0m`;
const violet = s => `${ESC}[35m${s}${ESC}[0m`;

/** Local stdio server entry — the shape most clients accept as-is. */
function stdioEntry() {
	return { command: MCP_COMMAND, args: [...MCP_ARGS] };
}

/**
 * True for an entry written by an older marmoui: the retired hosted server
 * (`url` / `httpUrl`) or the `mcp-remote` bridge to it.
 */
function isHostedEntry(entry) {
	if (!entry || typeof entry !== 'object') return false;
	if (entry.url || entry.httpUrl) return true;
	return Array.isArray(entry.args) && entry.args.includes('mcp-remote');
}

function readJsonFile(file) {
	if (!fs.existsSync(file)) return {};
	try {
		const data = JSON.parse(fs.readFileSync(file, 'utf8'));
		return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
	} catch {
		return null;
	}
}

/**
 * Sets `data[key]['marmo-ui'] = entry`, replacing whatever was there (including
 * an old hosted entry and its token header). Returns 'skipped', 'replaced'
 * (an old hosted entry was swapped out) or 'written'.
 */
function mergeJsonFile(file, key, entry) {
	const data = readJsonFile(file);
	if (!data) {
		console.error(`  skip ${file} — existing file is not a valid JSON object`);
		return 'skipped';
	}
	if (!data[key] || typeof data[key] !== 'object') data[key] = {};
	const replaced = isHostedEntry(data[key][SERVER_NAME]);
	data[key][SERVER_NAME] = entry;
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, `${JSON.stringify(data, null, '\t')}\n`);
	return replaced ? 'replaced' : 'written';
}

const cwd = process.cwd();
const home = os.homedir();

/** Each target: name, config path, the key holding servers, and the entry. */
const targets = [
	{
		name: 'Claude Code',
		file: path.join(cwd, '.mcp.json'),
		key: 'mcpServers',
		entry: () => ({ type: 'stdio', ...stdioEntry() }),
	},
	{
		name: 'Cursor',
		file: path.join(cwd, '.cursor', 'mcp.json'),
		key: 'mcpServers',
		entry: stdioEntry,
	},
	{
		name: 'VS Code (Copilot)',
		file: path.join(cwd, '.vscode', 'mcp.json'),
		key: 'servers',
		entry: () => ({ type: 'stdio', ...stdioEntry() }),
	},
	{
		name: 'Windsurf',
		file: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'),
		global: true,
		key: 'mcpServers',
		entry: stdioEntry,
	},
	{
		name: 'Gemini CLI',
		file: path.join(cwd, '.gemini', 'settings.json'),
		key: 'mcpServers',
		entry: stdioEntry,
	},
];

function init() {
	console.log(`\n${violet('◆')} ${bold('Marmo UI')} — connecting your agents\n`);
	const staleGlobal = [];
	for (const t of targets) {
		if (t.global && !flags.has('--global')) {
			const existing = readJsonFile(t.file);
			if (existing && existing[t.key] && isHostedEntry(existing[t.key][SERVER_NAME])) staleGlobal.push(t);
			continue;
		}
		const result = mergeJsonFile(t.file, t.key, t.entry());
		if (result === 'skipped') continue;
		const shown = path.relative(cwd, t.file);
		const where = shown && !shown.startsWith('..') ? shown : t.file;
		const note = result === 'replaced' ? ` ${dim('(replaced the retired hosted entry)')}` : '';
		console.log(`  ${green('✓')} ${t.name.padEnd(18)} ${dim(where)}${note}`);
	}
	const run = `${MCP_COMMAND} ${MCP_ARGS.join(' ')}`;
	console.log(`\n  ${dim('Codex:')}  codex mcp add ${SERVER_NAME} -- ${run}`);
	console.log(`  ${dim('(if Codex already has a marmo-ui entry: codex mcp remove marmo-ui first)')}`);
	if (!flags.has('--global')) console.log(`  ${dim('Windsurf (user-level): rerun with --global')}`);
	for (const t of staleGlobal) {
		console.log(`  ${bold('!')} ${t.name} still points at the retired hosted server in ${t.file}`);
		console.log(`    ${dim('rerun with --global to replace it')}`);
	}
	console.log(`\n  ${dim(`Each client now starts the server locally with: ${run}`)}`);
	console.log(`  ${dim('No account or token is needed. The server itself makes no network requests.')}`);
	if (hadToken || process.env.MARMO_MCP_TOKEN) {
		console.log(`\n  ${bold('Note')}: tokens are no longer used — the hosted server is retired, so the token was ignored.`);
	}
	console.log(`\n  ${bold('Claude Code users')} ${dim('— the plugin adds skills + /marmo-ui:* commands on top:')}`);
	console.log(dim('    /plugin marketplace add mahmoudilyan/marmoui'));
	console.log(dim('    /plugin install marmo-ui@marmoui-plugins'));
	const hookInstalled = initDriftGate();
	for (const line of nextSteps({ hookInstalled })) console.log(line);
	console.log('');
}

/**
 * The "Next" block printed at the end of `init`: restart the agent, then the
 * Drift Gate commands. Plain lines, no prompts. The hook line is left out
 * when `--drift-hook` just installed it.
 */
function nextSteps({ hookInstalled = false } = {}) {
	const lines = [
		`\n${bold('Next')}:`,
		`  1. Restart your agent, then try ${dim('"Build a billing dashboard with Marmo UI."')}`,
		`  2. ${bold('npx marmoui drift')}          ${dim('score design drift now, writes DRIFT.md for your agent')}`,
	];
	if (!hookInstalled) lines.push(`  3. ${bold('npx marmoui hook install')}   ${dim('check every file Claude Code edits for drift')}`);
	return lines;
}

/**
 * Drift Gate part of `init`: offer the Claude Code hook and the GitHub Action.
 * Non-interactive: the hook is installed only with --drift-hook (it edits
 * .claude/settings.json); otherwise the commands are printed (see nextSteps).
 * Returns true when the hook was installed.
 */
function initDriftGate() {
	console.log(`\n  ${bold('Drift Gate')} ${dim('— catch hard-coded colors, off-scale values and raw controls:')}`);
	let installed = false;
	if (flags.has('--drift-hook')) {
		const code = require('../src/hook.js').runHookCommand(['install', ...(flags.has('--global') ? ['--global'] : [])]);
		if (code !== 0) console.log(`  ${bold('!')} could not install the drift hook (see above)`);
		else installed = true;
	} else {
		console.log(dim('    Claude Code hook: rerun init with --drift-hook, or run npx marmoui hook install'));
		console.log(dim('    (the Claude Code plugin includes it)'));
	}
	console.log(dim('    GitHub Action (.github/workflows/drift.yml):'));
	for (const line of ACTION_SNIPPET.split('\n')) console.log(dim(`      ${line}`));
	return installed;
}

/** Minimal workflow step list for the Drift Gate Action. */
const ACTION_SNIPPET = [
	'on: pull_request',
	'jobs:',
	'  drift:',
	'    runs-on: ubuntu-latest',
	'    steps:',
	'      - uses: actions/checkout@v5',
	'      - uses: mahmoudilyan/marmo-drift-action@v1',
	'        with:',
	'          fail-on: error',
].join('\n');

/**
 * Run the bundled MCP server in this process. The server owns stdin/stdout
 * (JSON-RPC over stdio), so this path must never print to stdout — diagnostics
 * go to stderr only.
 */
function mcp() {
	if (!fs.existsSync(MCP_BUNDLE)) {
		console.error(`marmoui: bundled MCP server not found at ${MCP_BUNDLE} — reinstall the marmoui package.`);
		process.exit(1);
	}
	import(pathToFileURL(MCP_BUNDLE).href).catch(error => {
		console.error('marmoui: MCP server failed to start:', error instanceof Error ? error.message : error);
		process.exit(1);
	});
}

function help() {
	console.log(`
${violet('◆')} ${bold('marmoui')} — set up Marmo UI for your AI agent

Usage:
  npx marmoui init              write the marmo-ui MCP entry into this project's
                                client configs (Claude Code, Cursor, VS Code,
                                Gemini CLI)
  npx marmoui init --global     also write user-level configs (Windsurf)
  npx marmoui init --drift-hook also install the Drift Gate Claude Code hook
                                (init always prints the hook and Action setup)
  npx marmoui mcp               run the Marmo UI MCP server on stdio
                                (this is what the configs written by init run)
  npx marmoui drift [paths]     scan for design drift (hard-coded colors,
                                arbitrary values, raw controls), print a score
                                and write DRIFT.md. Offline, no account.
                                See: npx marmoui drift --help
  npx marmoui hook install      add a Claude Code PostToolUse hook that checks
                                every file the agent edits for drift
                                (--global: ~/.claude/settings.json;
                                uninstall / status also available)
  npx marmoui license activate <key>
                                store a Marmo Pro / Team key (baseline ratchet,
                                your own rules, PR comment). Also: status,
                                refresh, deactivate. See: npx marmoui license

The MCP server is bundled with this package and runs locally: no account,
no token. The server makes no network requests; npx contacts the npm
registry to fetch the package.

Docs: https://www.marmoui.com/docs/introduction/install-agent
`);
}

if (command === 'drift') {
	// Everything after "drift" belongs to the drift command (its own --help too).
	require('../src/drift/cli.js').main(args.slice(args.indexOf('drift') + 1));
} else if (command === 'license') {
	require('../src/license.js')
		.runLicenseCommand(args.slice(args.indexOf('license') + 1))
		.then(
			code => {
				process.exitCode = code;
			},
			error => {
				console.error(`marmoui license: ${error && error.message ? error.message : error}`);
				process.exitCode = 1;
			},
		);
} else if (command === 'hook') {
	process.exitCode = require('../src/hook.js').runHookCommand(args.slice(args.indexOf('hook') + 1));
} else if (command === 'mcp') mcp();
else if (command === 'init' || command === 'add') init();
else if (command === 'help' || flags.has('--help')) help();
else {
	console.error(`Unknown command: ${command}\nRun "npx marmoui --help" for usage.`);
	process.exit(1);
}
