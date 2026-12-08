'use strict';
/**
 * Marmo Drift Gate: GitHub Action entry logic.
 *
 * Flow:
 *   1. Read inputs (INPUT_*), the event payload and the PR context.
 *   2. License (optional): verify `license-key` offline against
 *      GITHUB_REPOSITORY_OWNER; renew it when it expires in < 10 days.
 *      Fork PRs get no secrets and run in free mode.
 *   3. Pick files: the PR's changed files (git diff, API fallback) or the repo.
 *   4. Scan with the drift engine; with a valid license the pro module adds
 *      custom rules, the component map, allow-lists and the baseline ratchet.
 *   5. Report: annotations (max 50, new findings, errors first), job summary,
 *      outputs, optional SARIF file, and (Pro) one sticky PR comment and a
 *      drift history entry (history-file, uploaded with actions/upload-artifact).
 *   6. Gate: exit code 1 when `fail-on` triggers (new findings only when a
 *      baseline is active). Comment-posting problems never fail the job.
 *
 * Zero dependencies. The engine (MIT) and pro module (Elastic License 2.0)
 * are loaded through ./lib.js.
 */

const fs = require('node:fs');
const path = require('node:path');
const gh = require('./github.js');
const lib = require('./lib.js');
const history = require('./history.js');
const {
	formatSummary,
	selectAnnotations,
	annotationLevel,
	annotationMessage,
	UPSELL,
	PRICING_URL,
} = require('./summary.js');

const FAIL_ON = ['error', 'warn', 'none'];
const DEFAULT_MAX_FILES = 500;
const DEFAULT_BASELINE = '.marmo/drift-baseline.json';
const COMMENT_MARKER = '<!-- marmo-drift -->';
const GLOB_CHARS = /[*?[\]{}!]/;

/** Read and validate every input. Problems become warnings, never failures. */
function readInputs(env, warn) {
	const failOnRaw = gh.getInput('fail-on', env).toLowerCase() || 'error';
	let failOn = failOnRaw;
	if (!FAIL_ON.includes(failOnRaw)) {
		warn(`Input fail-on must be one of ${FAIL_ON.join(', ')} (got "${failOnRaw}"); using "error".`);
		failOn = 'error';
	}

	const maxRaw = gh.getInput('max-files', env);
	let maxFiles = DEFAULT_MAX_FILES;
	if (maxRaw !== '') {
		const n = Number(maxRaw);
		if (Number.isInteger(n) && n >= 0) maxFiles = n;
		else
			warn(
				`Input max-files must be a non-negative integer (got "${maxRaw}"); using ${DEFAULT_MAX_FILES}.`
			);
	}

	const bool = (name, fallback) => {
		const raw = gh.getInput(name, env);
		const v = gh.parseBoolean(raw, fallback);
		if (v === null) {
			warn(`Input ${name} must be true or false (got "${raw}"); using ${fallback}.`);
			return fallback;
		}
		return v;
	};

	return {
		licenseKey: gh.getInput('license-key', env),
		failOn,
		baseline: gh.getInput('baseline', env) || DEFAULT_BASELINE,
		paths: gh.parseList(gh.getInput('paths', env)),
		maxFiles,
		sarif: gh.getInput('sarif', env),
		comment: bool('comment', true),
		token: gh.getInput('github-token', env) || env.GITHUB_TOKEN || '',
		changedOnly: bool('changed-only', true),
		reportUnusedIgnores: bool('report-unused-ignores', false),
		historyFile: gh.getInput('history-file', env),
	};
}

/** Predicate for the `paths` input: directories/files by prefix, globs via the engine matcher. */
function pathsMatcher(list) {
	if (!list.length) return null;
	const { createMatcher, toPosix } = lib.glob();
	const globs = list.filter(p => GLOB_CHARS.test(p)).map(toPosix);
	const plain = list
		.filter(p => !GLOB_CHARS.test(p))
		.map(p => toPosix(p).replace(/\/+$/, ''))
		.map(p => (p === '.' ? '' : p));
	const globMatch = createMatcher(globs);
	return file =>
		plain.some(p => p === '' || file === p || file.startsWith(`${p}/`)) || globMatch(file);
}

/**
 * Decide which files to scan.
 * @returns {Promise<{files: string[]|null, scope: string}>} files=null → engine default discovery
 */
async function selectFiles({ workspace, config, pr, inputs, env, api, log, notices }) {
	const walk = lib.walk();
	const { createMatcher, toPosix } = lib.glob();
	const ignored = createMatcher(config.ignore);
	const included =
		Array.isArray(config.include) && config.include.length ? createMatcher(config.include) : null;
	const inPaths = pathsMatcher(inputs.paths);
	const eligible = rel =>
		walk.hasScannableExtension(rel) &&
		!walk.isSkippedPath(rel, workspace) &&
		!ignored(rel) &&
		(!included || included(rel)) &&
		(!inPaths || inPaths(rel));

	const cap = (files, what) => {
		if (inputs.maxFiles > 0 && files.length > inputs.maxFiles) {
			notices.push({
				level: 'warning',
				text: `${files.length} ${what} match; scanning the first ${inputs.maxFiles} (max-files). Raise max-files or narrow paths to scan more.`,
			});
			return files.slice(0, inputs.maxFiles);
		}
		return files;
	};

	if (pr && inputs.changedOnly) {
		let changed = null;
		if (pr.baseSha && pr.headSha) {
			try {
				changed = gh.changedFilesFromGit(workspace, pr.baseSha, pr.headSha);
			} catch {
				notices.push({
					level: 'notice',
					text: 'The PR base commit is not in the local git history (shallow clone), so changed files come from the GitHub API. Set `fetch-depth: 0` on actions/checkout to avoid the API call.',
				});
			}
		}
		if (!changed && pr.number && env.GITHUB_REPOSITORY) {
			try {
				changed = await gh.changedFilesFromApi(api, env.GITHUB_REPOSITORY, pr.number);
			} catch (e) {
				notices.push({
					level: 'warning',
					text: `Could not list the PR's changed files (${e.message}); scanning the whole repository instead.`,
				});
			}
		}
		if (changed) {
			// safeRelativeFile normalises "..", and rejects symlinks and anything
			// that resolves outside the workspace: a PR could otherwise commit
			// `src/x.css -> ../.git/config` and have its contents echoed back in
			// annotations and the PR comment.
			const files = cap(
				Array.from(new Set(changed.map(f => walk.safeRelativeFile(workspace, toPosix(f))).filter(Boolean)))
					.filter(eligible)
					.sort(),
				'changed files'
			);
			// baseSha is set only when the base commit is available locally (fetched
			// on demand for shallow clones), so the changed files can also be scored
			// there for the score delta in the PR comment and job summary.
			const baseSha =
				pr.baseSha && (gh.hasCommit(workspace, pr.baseSha) || gh.fetchCommit(workspace, pr.baseSha))
					? pr.baseSha
					: null;
			return { files, scope: `${files.length} changed file(s) in PR #${pr.number}`, baseSha };
		}
	}

	// Whole repository (push, schedule, workflow_dispatch, or changed-only: false).
	let all;
	if (inputs.paths.length) {
		const plain = inputs.paths.filter(p => !GLOB_CHARS.test(p));
		const globs = inputs.paths.filter(p => GLOB_CHARS.test(p));
		const found = new Set();
		if (plain.length)
			for (const f of walk.discoverFiles({ root: workspace, paths: plain, ignore: config.ignore }))
				found.add(f);
		if (globs.length)
			for (const f of walk.discoverFiles({
				root: workspace,
				include: globs,
				ignore: config.ignore,
			}))
				if (inPaths(f)) found.add(f);
		all = [...found].sort();
		return { files: cap(all, 'files'), scope: `paths: ${inputs.paths.join(', ')}` };
	}
	all = walk.discoverFiles({ root: workspace, include: config.include, ignore: config.ignore });
	if (inputs.maxFiles > 0 && all.length > inputs.maxFiles)
		return { files: cap(all, 'files'), scope: 'repository' };
	return { files: null, scope: 'repository' };
}

/**
 * License for this run. Never throws.
 * @returns {Promise<{mode: "free"|"pro", key: string|null, plan: string|null}>}
 */
async function resolveLicense({ inputs, env, workspace, pr, log, notices, fetchImpl, now }) {
	const license = lib.license();
	const key = (inputs.licenseKey || env.MARMO_LICENSE || '').trim();
	if (!key) {
		if (pr && pr.fork) {
			notices.push({
				level: 'notice',
				text: 'Pull requests from forks get no secrets, so this run uses the free built-in rules (no baseline, custom rules or PR comment).',
			});
		}
		return { mode: 'free', key: null, plan: null };
	}
	log.mask(key);

	// Only the action input counts: ignore .marmo/license and ~/.config in CI.
	const licEnv = { ...env, XDG_CONFIG_HOME: '/nonexistent-marmo-config' };
	delete licEnv.MARMO_LICENSE;
	let lic;
	try {
		lic = await license.requireLicense({
			root: workspace,
			flagValue: key,
			env: licEnv,
			fetchImpl,
			now,
			autoRefresh: true,
		});
	} catch (e) {
		notices.push({
			level: 'warning',
			text: `Marmo Pro: license check failed (${e.message}); running in free mode.`,
		});
		return { mode: 'free', key: null, plan: null };
	}

	const renewed = typeof lic.key === 'string' && lic.key !== key;
	if (renewed) log.mask(lic.key); // before anything else is printed
	for (const n of lic.notices) {
		if (/^Renewed Marmo key available/.test(n)) continue; // replaced by the message below
		notices.push({ level: 'notice', text: n });
	}
	if (renewed) {
		notices.push({
			level: 'warning',
			text: 'Renewed key available: update your MARMO_LICENSE secret (run `npx marmoui license refresh` locally, then copy ~/.config/marmoui/license into the secret). This run uses the renewed key.',
		});
	}
	if (lic.status !== 'valid') {
		notices.push({
			level: 'warning',
			text: `Marmo Pro: ${lic.reason}; running in free mode (built-in rules, no baseline).`,
		});
		return { mode: 'free', key: null, plan: null };
	}
	return { mode: 'pro', key: lic.key, plan: lic.verification.plan };
}

/**
 * Run the action.
 * @param {object} [opts]
 * @param {object} [opts.env=process.env]
 * @param {(s: string) => void} [opts.write]  stdout writer (workflow commands)
 * @param {Function} [opts.fetchImpl]         defaults to globalThis.fetch at call time
 * @param {number} [opts.now]                 ms since epoch (tests)
 * @returns {Promise<number>} process exit code (0 pass, 1 gate failed or fatal error)
 */
async function run(opts = {}) {
	const env = opts.env || process.env;
	const log = gh.createLogger(opts.write);
	const { fetchImpl, now } = opts;
	const notices = []; // {level: notice|warning, text}
	const warn = text => notices.push({ level: 'warning', text });

	let engine;
	try {
		engine = lib.engine();
	} catch (e) {
		log.error(`Marmo drift: ${e.message}`);
		return 1;
	}

	const inputs = readInputs(env, warn);
	const workspace = path.resolve(env.GITHUB_WORKSPACE || process.cwd());
	const event = gh.readEvent(env);
	const pr = gh.pullRequestContext(env, event);
	const api = gh.createApi({ token: inputs.token, env, fetchImpl });

	let config;
	try {
		config = engine.loadConfig(workspace);
	} catch (e) {
		log.error(`Marmo drift: ${e.message}`, { title: 'marmo.drift.json' });
		return 1;
	}

	const lic = await resolveLicense({ inputs, env, workspace, pr, log, notices, fetchImpl, now });

	let selection;
	try {
		selection = await selectFiles({ workspace, config, pr, inputs, env, api, log, notices });
	} catch (e) {
		log.error(`Marmo drift: could not list files to scan (${e.message})`);
		return 1;
	}

	// Pro preparation (license already verified above).
	let prepared = null;
	let baselineActive = false;
	if (lic.mode === 'pro') {
		const extra = { 'license-key': lic.key };
		if (inputs.reportUnusedIgnores) extra['report-unused-ignores'] = true;
		const baselineOff = ['none', 'false', 'off'].includes(inputs.baseline.toLowerCase());
		if (!baselineOff) {
			const abs = path.resolve(workspace, inputs.baseline);
			if (fs.existsSync(abs)) {
				extra.baseline = path.relative(workspace, abs);
				baselineActive = true;
			} else {
				notices.push({
					level: 'notice',
					text: `No baseline at ${inputs.baseline}: every finding counts as new. Create one with \`npx marmoui drift --update-baseline\` and commit it.`,
				});
			}
		}
		const proEnv = { ...env, MARMO_OFFLINE: '1', XDG_CONFIG_HOME: '/nonexistent-marmo-config' }; // already refreshed above
		delete proEnv.MARMO_LICENSE;
		try {
			const mod = lib.pro();
			if (!mod) throw new Error('pro module not bundled');
			prepared = await mod.prepare({
				root: workspace,
				config,
				flags: {
					failOn: inputs.failOn === 'none' ? null : inputs.failOn,
					files: selection.files,
					extra,
					hook: false,
					quiet: true,
				},
				argv: [],
				env: proEnv,
				fetchImpl,
				now,
			});
			if (prepared && prepared.config && typeof prepared.config === 'object')
				config = prepared.config;
			for (const n of (prepared && prepared.notices) || [])
				notices.push({ level: 'notice', text: n });
		} catch (e) {
			notices.push({
				level: 'warning',
				text: `Marmo Pro features unavailable (${e.message}); running in free mode.`,
			});
			prepared = null;
			baselineActive = false;
		}
	} else {
		if (
			!['none', 'false', 'off'].includes(inputs.baseline.toLowerCase()) &&
			fs.existsSync(path.resolve(workspace, inputs.baseline))
		) {
			notices.push({
				level: 'notice',
				text: `Baseline ${inputs.baseline} is ignored without a valid Marmo Pro license: the gate applies to every finding in the scanned files.`,
			});
		}
		if (inputs.reportUnusedIgnores || config.reportUnusedIgnores === true) {
			notices.push({
				level: 'notice',
				text: `Reporting unused ignore comments (report-unused-ignores) needs Marmo Pro: ${PRICING_URL}`,
			});
		}
		if (inputs.historyFile && !['none', 'false', 'off'].includes(inputs.historyFile.toLowerCase())) {
			notices.push({
				level: 'notice',
				text: `Drift history (history-file) needs Marmo Pro: ${PRICING_URL}`,
			});
		}
	}

	// Scan.
	let result;
	try {
		if (Array.isArray(selection.files) && selection.files.length === 0) {
			// scan({files: []}) would fall back to a full scan: build the empty result directly.
			result = engine.buildResult({
				root: workspace,
				tokens: { mode: 'generic', colors: [], sources: [] },
				findings: [],
				filesScanned: 0,
				linesScanned: 0,
				componentMap: null,
			});
		} else {
			result = await engine.scan({
				root: workspace,
				files: selection.files || undefined,
				config,
				pro: prepared && prepared.pro,
			});
		}
	} catch (e) {
		log.error(`Marmo drift: scan failed (${e && e.message ? e.message : e})`);
		return 1;
	}
	// With nothing scanned there is nothing to ratchet (and an empty --files
	// list would make the baseline count every entry as "fixed").
	const nothingScanned = Array.isArray(selection.files) && selection.files.length === 0;
	if (prepared && typeof prepared.postProcess === 'function' && !nothingScanned) {
		const live = [];
		try {
			const next = await prepared.postProcess(result, { notices: live });
			if (next && Array.isArray(next.findings)) result = next;
		} catch (e) {
			live.push(`Marmo Pro post-processing failed (${e.message}); using the full free result.`);
			baselineActive = false;
		}
		for (const n of live) notices.push({ level: 'notice', text: n });
	}
	if (!result.baseline) baselineActive = false;
	// The baseline score covers the whole repo; a score over a subset of files
	// (changed files, paths, max-files) is not comparable to it. For a PR's
	// changed files, compare against the same files scored at the base commit
	// instead (same rules, config and theme), which is the delta reviewers want.
	const partial = Array.isArray(selection.files);
	const reported =
		partial && result.baseline
			? { ...result, baseline: { ...result.baseline, score: null } }
			: result;
	let compare = null;
	if (partial && selection.baseSha && selection.files.length) {
		compare = await scoreAtBase({ engine, workspace, files: selection.files, baseSha: selection.baseSha, config, pro: prepared && prepared.pro, log });
	}

	// De-duplicate notices (the license and pro module may repeat one).
	const seen = new Set();
	const uniqueNotices = notices.filter(n => (seen.has(n.text) ? false : seen.add(n.text)));

	for (const n of uniqueNotices) (n.level === 'warning' ? log.warning : log.notice)(n.text);

	// Gate.
	const failed = inputs.failOn !== 'none' && engine.failOn(result, inputs.failOn);
	const fresh = result.findings.filter(f => !f.baseline);

	// Log table.
	log.group(`Marmo drift: score ${result.score}/100, ${fresh.length} new finding(s)`);
	log.info(engine.toTable(result, { color: false, maxFindings: 30, notices: [] }));
	log.endGroup();

	// Annotations.
	const ann = selectAnnotations(result.findings);
	for (const f of ann.shown) {
		log[annotationLevel(f.severity)](annotationMessage(f), {
			file: f.file,
			line: f.line,
			col: f.col,
			title: `Marmo drift: ${f.rule}`,
		});
	}
	if (ann.total > ann.shown.length)
		log.notice(
			`${ann.total - ann.shown.length} more finding(s) are not annotated (limit ${ann.shown.length}). See the job summary or run npx marmoui drift locally.`
		);

	// SARIF (new findings only, so code scanning matches the gate).
	let sarifFile = '';
	if (inputs.sarif) {
		try {
			sarifFile = path.resolve(workspace, inputs.sarif);
			fs.mkdirSync(path.dirname(sarifFile), { recursive: true });
			fs.writeFileSync(
				sarifFile,
				`${JSON.stringify(engine.toSarif({ ...result, findings: fresh }), null, 2)}\n`
			);
		} catch (e) {
			log.warning(`Could not write SARIF to ${inputs.sarif} (${e.message}).`);
			sarifFile = '';
		}
	}

	// Sticky PR comment (Pro). Never fails the job.
	if (lic.mode === 'pro' && pr && pr.number && inputs.comment) {
		if (!inputs.token) {
			log.notice('No github-token: skipping the PR comment.');
		} else if (!env.GITHUB_REPOSITORY) {
			log.notice('GITHUB_REPOSITORY is not set: skipping the PR comment.');
		} else {
			try {
				const commentMod = lib.proComment();
				if (!commentMod) throw new Error('pro comment module not bundled');
				const marker = (commentMod && commentMod.COMMENT_MARKER) || COMMENT_MARKER;
				const body = commentMod.formatComment(reported, { env, compare });
				const r = await gh.upsertStickyComment(api, env.GITHUB_REPOSITORY, pr.number, body, marker);
				log.info(`Marmo drift: PR comment ${r.action}.`);
			} catch (e) {
				if (e && e.status === 403) {
					log.notice(
						'Could not post the PR comment (403). Give the job `permissions: pull-requests: write` (fork PRs always get a read-only token).'
					);
				} else {
					log.warning(`Could not post the PR comment (${e && e.message ? e.message : e}).`);
				}
			}
		}
	}

	// Job summary and outputs.
	try {
		const { scoreGrade } = engine;
		gh.appendSummary(
			formatSummary({
				result: reported,
				mode: lic.mode,
				plan: lic.plan,
				scope: selection.scope,
				failOn: inputs.failOn,
				failed,
				notices: uniqueNotices.map(n => n.text),
				ruleHelpUri: engine.ruleHelpUri,
				grade: typeof scoreGrade === 'function' ? scoreGrade(result.score) : null,
				compare,
			}),
			env
		);
	} catch (e) {
		log.warning(`Could not write the job summary (${e.message}).`);
	}
	gh.setOutput('score', result.score, env);
	gh.setOutput('findings', result.findings.length, env);
	gh.setOutput('new-findings', fresh.length, env);
	gh.setOutput('sarif-file', sarifFile, env);

	// Drift history (Pro): one entry per run, for actions/upload-artifact. Never fails the job.
	let historyFile = '';
	if (lic.mode === 'pro') {
		const file = history.resolveHistoryPath(inputs.historyFile, env, workspace);
		if (file) {
			try {
				const entry = history.historyEntry({ result, pr, env, event, workspace, scope: selection.scope, now });
				const doc = history.writeHistory(file, entry);
				historyFile = file;
				log.info(`Marmo drift: history entry written to ${file} (${doc.entries.length} entr${doc.entries.length === 1 ? 'y' : 'ies'}).`);
			} catch (e) {
				log.warning(`Could not write the drift history to ${file} (${e.message}).`);
			}
		}
	}
	gh.setOutput('history-file', historyFile, env);

	if (lic.mode !== 'pro') log.info(UPSELL);

	if (failed) {
		const n = fresh.filter(
			f => f.severity === 'error' || (inputs.failOn === 'warn' && f.severity === 'warn')
		).length;
		log.error(
			`Marmo drift gate failed: ${n} ${baselineActive ? 'new ' : ''}finding(s) at level "${inputs.failOn}" or above (fail-on: ${inputs.failOn}).`
		);
		return 1;
	}
	log.info(
		`Marmo drift: score ${result.score}/100, gate ${inputs.failOn === 'none' ? 'not enforced' : 'passed'}.`
	);
	return 0;
}

/**
 * Score the PR's changed files as they were at the base commit, with the same
 * config, rules and theme. Files added by the PR do not exist there and add
 * nothing. Returns {score, label} or null when it cannot be computed.
 */
async function scoreAtBase({ engine, workspace, files, baseSha, config, pro, log }) {
	try {
		const base = await engine.scan({
			root: workspace,
			files,
			config,
			pro,
			readFile: rel => gh.fileAtCommit(workspace, baseSha, rel),
		});
		return { score: base.score, label: 'base branch' };
	} catch (e) {
		log.info(`Marmo drift: no score delta (could not score the base commit: ${e && e.message ? e.message : e}).`);
		return null;
	}
}

/** Process entry point: run and set the exit code. Never throws. */
function main() {
	run().then(
		code => {
			process.exitCode = code;
		},
		e => {
			process.stdout.write(
				`${gh.formatCommand('error', {}, `Marmo drift: internal error: ${e && e.stack ? e.stack : e}`)}\n`
			);
			process.exitCode = 1;
		}
	);
}

module.exports = {
	run,
	main,
	readInputs,
	selectFiles,
	pathsMatcher,
	resolveLicense,
	DEFAULT_BASELINE,
	COMMENT_MARKER,
};
