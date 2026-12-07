'use strict';
/**
 * Marmo Pro for `marmoui drift` (see src/drift/PRO_CONTRACT.md).
 *
 * The free CLI calls prepare() once per run. Every paid feature sits behind
 * requireLicense(): with no key or an invalid one, prepare() returns only
 * notices and the run stays in free mode (built-in rules, free --fail-on).
 *
 * With a valid license:
 *   - marmo.drift.json `componentMap`, `customRules`, `allow`, and `extends`
 *     (Team plan) become engine options / a findings filter;
 *   - `--baseline [file]` marks findings already recorded in the baseline
 *     (`baseline: true`), so --fail-on only fails on new drift;
 *     `--update-baseline` writes the baseline from this run;
 *   - `--comment [file]` writes the sticky PR comment Markdown;
 *   - `--report-unused-ignores` (or `"reportUnusedIgnores": true` in
 *     marmo.drift.json) reports ignore comments that suppressed nothing as
 *     `meta/unused-ignore` warnings.
 *
 * Licensed under the Elastic License 2.0 (see ./LICENSE). You may not move,
 * change, disable, or circumvent the license key functionality.
 */

const fs = require('node:fs');
const path = require('node:path');
const license = require('../src/license.js');
const { buildResult } = require('../src/drift/scan.js');
const { toPosix } = require('../src/drift/glob.js');
const { resolveExtends, compileCustomRules, normalizeComponentMap, buildAllowFilter } = require('./config.js');
const baseline = require('./baseline.js');
const { formatComment } = require('./comment.js');

const PRICING_URL = license.PRICING_URL;
const DEFAULT_COMMENT_FILE = '.marmo/drift-comment.md';
const PRO_CONFIG_KEYS = ['componentMap', 'customRules', 'allow', 'extends'];

/**
 * --report-unused-ignores: the flag wins (`--report-unused-ignores=false`
 * turns it off), else `"reportUnusedIgnores": true` in marmo.drift.json.
 * @returns {{on: boolean, source: string|null}}
 */
function unusedIgnoresRequest(config, extra) {
	const flag = extra['report-unused-ignores'];
	if (flag !== undefined) {
		const off = typeof flag === 'string' && /^(false|0|no|off)$/i.test(flag.trim());
		return { on: !off, source: off ? null : '--report-unused-ignores' };
	}
	if (config && config.reportUnusedIgnores === true) return { on: true, source: '"reportUnusedIgnores" in marmo.drift.json' };
	return { on: false, source: null };
}

/** Which paid features this run asks for, as user-facing labels. */
function requestedFeatures(config, extra) {
	const out = [];
	if (extra.baseline !== undefined) out.push('--baseline');
	if (extra['update-baseline'] !== undefined) out.push('--update-baseline');
	if (extra.comment !== undefined) out.push('--comment');
	const unused = unusedIgnoresRequest(config, extra);
	if (unused.on) out.push(unused.source);
	for (const k of PRO_CONFIG_KEYS) {
		if (config && config[k] != null && !(Array.isArray(config[k]) && !config[k].length)) out.push(`"${k}" in marmo.drift.json`);
	}
	return out;
}

/** Predicate for files a partial run scanned (--files or explicit paths), or null for a full scan. */
function scopeOf(flags, argv, root) {
	if (Array.isArray(flags.files) && flags.files.length) {
		const set = new Set(flags.files.map(f => toPosix(path.isAbsolute(f) ? path.relative(root, f) : f)));
		return file => set.has(file);
	}
	let paths = [];
	try {
		paths = require('../src/drift/cli.js').parseArgs(argv || []).paths;
	} catch {
		paths = [];
	}
	if (!paths.length) return null;
	const rels = paths.map(p => toPosix(path.relative(root, path.resolve(p))));
	if (rels.some(r => r === '' || r === '.')) return null;
	return file => rels.some(r => file === r || file.startsWith(`${r}/`));
}

/**
 * PRO_CONTRACT §1. Extra (non-contract) options for programmatic callers and
 * tests: env, fetchImpl, now.
 */
async function prepare({ root, config = {}, flags = {}, argv = [], env = process.env, fetchImpl, now } = {}) {
	const extra = flags.extra || {};
	const requested = requestedFeatures(config, extra);
	const lic = await license.requireLicense({
		root,
		flagValue: typeof extra['license-key'] === 'string' ? extra['license-key'] : typeof extra.license === 'string' ? extra.license : undefined,
		env,
		now,
		fetchImpl,
		autoRefresh: !flags.hook, // the agent hook must stay fast and silent
	});

	if (lic.status !== 'valid') {
		const notices = [...lic.notices];
		if (lic.status === 'invalid') notices.push(`Marmo Pro: ${lic.reason}; running in free mode.`);
		for (const r of requested) notices.push(`${r} needs Marmo Pro: ${PRICING_URL}`);
		if (requested.length && lic.status === 'none') notices.push('Running the free built-in rules.');
		if ((extra.baseline !== undefined || extra['update-baseline'] !== undefined) && flags.failOn) {
			notices.push(`No baseline without a license: --fail-on ${flags.failOn} applies to all findings.`);
		}
		return { notices };
	}

	const v = lic.verification;
	const notices = [...lic.notices];
	const planName = v.plan === 'team' ? 'Team' : v.plan === 'lifetime' ? 'Lifetime Pro' : 'Pro';
	notices.unshift(`Marmo ${planName} active for "${v.org}".`);

	// extends: Team only.
	let effective = config;
	let configChanged = false;
	if (config.extends != null) {
		if (v.plan === 'team') {
			const r = resolveExtends(config, root);
			notices.push(...r.notices);
			effective = r.config;
			configChanged = true;
		} else {
			notices.push(`"extends" in marmo.drift.json needs Marmo Team (shared configs): ${PRICING_URL}. Ignoring it.`);
			effective = { ...config };
			delete effective.extends;
			configChanged = true;
		}
	}

	const custom = compileCustomRules(effective.customRules);
	notices.push(...custom.notices);
	const componentMap = normalizeComponentMap(effective.componentMap);
	const allow = buildAllowFilter(effective.allow);
	notices.push(...allow.notices);

	// Baseline options.
	const wantsBaseline = extra.baseline !== undefined || extra['update-baseline'] !== undefined;
	const baselineFile = wantsBaseline ? path.resolve(root, typeof extra.baseline === 'string' ? extra.baseline : baseline.DEFAULT_BASELINE) : null;
	const updateBaseline = extra['update-baseline'] !== undefined && extra['update-baseline'] !== 'false';
	const commentFile = extra.comment !== undefined ? path.resolve(root, typeof extra.comment === 'string' ? extra.comment : DEFAULT_COMMENT_FILE) : null;
	const inScope = scopeOf(flags, argv, root);

	/**
	 * Allow-lists, then the baseline ratchet, then the PR comment.
	 * `ctx.notices` (when the CLI passes it) receives run-time notices.
	 */
	async function postProcess(result, ctx = {}) {
		const live = Array.isArray(ctx.notices) ? ctx.notices : notices;
		let findings = result.findings;
		if (allow.size) findings = findings.filter(f => !allow.allowed(f));

		let summary = null;
		if (baselineFile) {
			const rel = toPosix(path.relative(root, baselineFile));
			let previous = null;
			try {
				previous = baseline.readBaseline(baselineFile);
			} catch (e) {
				if (!updateBaseline) throw e;
				live.push(`Replacing unreadable baseline (${e.message}).`);
			}
			if (updateBaseline) {
				const fixed = previous ? baseline.applyBaseline(findings, previous, { root, inScope }).fixedCount : 0;
				const provisional = rebuild(result, findings);
				const doc = baseline.mergeBaseline(previous, baseline.createBaseline(findings, { root, score: provisional.score }), inScope);
				baseline.writeBaseline(baselineFile, doc);
				findings = findings.map(f => ({ ...f, baseline: true }));
				summary = { file: rel, new: 0, baselined: findings.length, fixed, score: doc.score };
				live.push(`Baseline written to ${rel} (${doc.total} finding(s)).`);
			} else if (previous) {
				const r = baseline.applyBaseline(findings, previous, { root, inScope });
				findings = r.findings;
				summary = { file: rel, new: r.newCount, baselined: r.baselinedCount, fixed: r.fixedCount, score: Number.isFinite(previous.score) ? previous.score : null };
				live.push(`Baseline ${rel}: ${r.newCount} new, ${r.baselinedCount} baselined, ${r.fixedCount} fixed since baseline.`);
			} else {
				live.push(`Baseline ${rel} not found: every finding counts as new. Create it with --update-baseline.`);
			}
		}

		const next = findings === result.findings ? result : rebuild(result, findings);
		if (summary) next.baseline = summary;
		if (commentFile) {
			fs.mkdirSync(path.dirname(commentFile), { recursive: true });
			fs.writeFileSync(commentFile, formatComment(next, { env }));
		}
		return next;
	}

	const out = {
		pro: { extraRules: custom.rules, componentMap: componentMap || undefined, reportUnusedIgnores: unusedIgnoresRequest(effective, extra).on },
		postProcess,
		notices,
		license: { plan: v.plan, org: v.org, exp: v.exp },
	};
	if (configChanged) out.config = effective;
	return out;
}

/** Rebuild a ScanResult after filtering, keeping the engine metadata. */
function rebuild(result, findings) {
	const meta = result.meta || {};
	return buildResult({
		root: result.root,
		tokens: result.tokens,
		findings,
		filesScanned: result.filesScanned,
		linesScanned: result.linesScanned,
		componentMap: meta.componentLibrary ? { source: meta.componentLibrary } : null,
	});
}

module.exports = { prepare, requestedFeatures, unusedIgnoresRequest, PRO_CONFIG_KEYS, DEFAULT_COMMENT_FILE };
