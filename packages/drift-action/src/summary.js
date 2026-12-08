'use strict';
/**
 * Job summary ($GITHUB_STEP_SUMMARY) and annotation selection for the Action.
 */

const PRICING_URL = 'https://www.marmoui.com/pricing';
const UPSELL = `Enforce your own components and ratchet legacy drift → ${PRICING_URL}`;
const SEV_ORDER = { error: 0, warn: 1, info: 2 };
const MAX_ANNOTATIONS = 50;
const TOP_FILES = 10;

/** Escape text for a Markdown table cell. */
function cell(s) {
	return String(s ?? '')
		.replace(/\|/g, '\\|')
		.replace(/\r?\n/g, ' ');
}

/** Inline code, safe for values that contain backticks. */
function code(s) {
	const str = cell(s);
	if (!str) return '';
	return str.includes('`') ? `\`\` ${str} \`\`` : `\`${str}\``;
}

function bySeverity(a, b) {
	return (
		(SEV_ORDER[a.severity] ?? 3) - (SEV_ORDER[b.severity] ?? 3) ||
		(a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.col - b.col)
	);
}

/** New (non-baseline) findings, errors first, capped for annotations. */
function selectAnnotations(findings, max = MAX_ANNOTATIONS) {
	const fresh = findings.filter(f => !f.baseline).sort(bySeverity);
	return { shown: fresh.slice(0, max), total: fresh.length };
}

/** Workflow command level for a finding severity. */
function annotationLevel(severity) {
	return severity === 'error' ? 'error' : severity === 'warn' ? 'warning' : 'notice';
}

/** Annotation message: the finding message plus its suggestion. */
function annotationMessage(f) {
	const msg = f.message || `${f.rule}: ${f.value}`;
	return f.suggestion && !msg.includes(f.suggestion) ? `${msg} Suggestion: ${f.suggestion}` : msg;
}

function count(findings, sev) {
	return findings.filter(f => f.severity === sev).length;
}

/**
 * Build the job summary Markdown.
 * @param {object} ctx
 * @param {object} ctx.result        post-processed ScanResult
 * @param {"free"|"pro"} ctx.mode
 * @param {string|null} ctx.plan     pro | team | lifetime
 * @param {string} ctx.scope         human description of what was scanned
 * @param {string} ctx.failOn        error | warn | none
 * @param {boolean} ctx.failed
 * @param {string[]} ctx.notices
 * @param {(id: string) => string} [ctx.ruleHelpUri]
 * @param {string|null} [ctx.grade]
 * @param {{score: number, label: string}|null} [ctx.compare]  score to show the delta against (e.g. the changed files at the base commit)
 */
function formatSummary(ctx) {
	const { result, mode, plan, scope, failOn, failed, notices = [], ruleHelpUri, grade, compare = null } = ctx;
	const findings = result.findings || [];
	const fresh = findings.filter(f => !f.baseline);
	const b = result.baseline || null;
	const out = ['## Marmo drift gate', ''];

	const planLabel =
		mode === 'pro'
			? `Marmo ${plan === 'team' ? 'Team' : plan === 'lifetime' ? 'Lifetime Pro' : 'Pro'}`
			: 'Free (built-in rules)';
	let scoreLine = `**Drift score: ${result.score}/100**${grade ? ` (${grade})` : ''}`;
	const ref =
		compare && Number.isFinite(compare.score)
			? { score: compare.score, label: String(compare.label || 'base') }
			: b && Number.isFinite(b.score)
				? { score: b.score, label: 'baseline' }
				: null;
	if (ref) {
		const d = result.score - ref.score;
		scoreLine +=
			d === 0
				? ` · unchanged vs ${ref.label} ${ref.score}`
				: ` · ${d > 0 ? '+' : ''}${d} vs ${ref.label} ${ref.score}`;
	}
	out.push(scoreLine, '');
	out.push(
		`${planLabel} · ${cell(scope)} · ${result.filesScanned} file(s), ${result.linesScanned} line(s) scanned`,
		''
	);

	out.push('| | Errors | Warnings | Info | Total |', '|---|---:|---:|---:|---:|');
	if (b) {
		out.push(
			`| New | ${count(fresh, 'error')} | ${count(fresh, 'warn')} | ${count(fresh, 'info')} | ${fresh.length} |`
		);
		const known = findings.filter(f => f.baseline);
		out.push(
			`| Baselined | ${count(known, 'error')} | ${count(known, 'warn')} | ${count(known, 'info')} | ${known.length} |`
		);
	} else {
		out.push(
			`| Findings | ${count(findings, 'error')} | ${count(findings, 'warn')} | ${count(findings, 'info')} | ${findings.length} |`
		);
	}
	out.push('');
	if (b)
		out.push(
			`Baseline \`${cell(b.file)}\`: ${b.new} new · ${b.baselined} baselined · ${b.fixed} fixed since baseline`,
			''
		);

	const gate =
		failOn === 'none'
			? 'not enforced (`fail-on: none`)'
			: failed
				? `:x: **failed** (\`fail-on: ${failOn}\`${b ? ', new findings only' : ''})`
				: `:white_check_mark: passed (\`fail-on: ${failOn}\`${b ? ', new findings only' : ''})`;
	out.push(`Gate: ${gate}`, '');

	if (findings.length) {
		const rules = new Map();
		for (const f of findings) {
			const r = rules.get(f.rule) || { total: 0, fresh: 0 };
			r.total++;
			if (!f.baseline) r.fresh++;
			rules.set(f.rule, r);
		}
		out.push(
			'### Findings by rule',
			'',
			b ? '| Rule | Findings | New |' : '| Rule | Findings |',
			b ? '|---|---:|---:|' : '|---|---:|'
		);
		for (const [rule, r] of [...rules].sort(
			(x, y) => y[1].total - x[1].total || (x[0] < y[0] ? -1 : 1)
		)) {
			const label = ruleHelpUri ? `[${code(rule)}](${ruleHelpUri(rule)})` : code(rule);
			out.push(b ? `| ${label} | ${r.total} | ${r.fresh} |` : `| ${label} | ${r.total} |`);
		}
		out.push('');

		const files = new Map();
		for (const f of findings) {
			const r = files.get(f.file) || { total: 0, fresh: 0 };
			r.total++;
			if (!f.baseline) r.fresh++;
			files.set(f.file, r);
		}
		const top = [...files]
			.sort((x, y) => y[1].total - x[1].total || (x[0] < y[0] ? -1 : 1))
			.slice(0, TOP_FILES);
		out.push(
			`### Top files${files.size > TOP_FILES ? ` (${TOP_FILES} of ${files.size})` : ''}`,
			'',
			b ? '| File | Findings | New |' : '| File | Findings |',
			b ? '|---|---:|---:|' : '|---|---:|'
		);
		for (const [file, r] of top)
			out.push(
				b ? `| ${code(file)} | ${r.total} | ${r.fresh} |` : `| ${code(file)} | ${r.total} |`
			);
		out.push('');
	} else {
		out.push('No drift found. :white_check_mark:', '');
	}

	if (notices.length) {
		out.push('### Notices', '');
		for (const n of notices) out.push(`> ${cell(n)}`, '>');
		out.pop();
		out.push('');
	}

	out.push('---', '');
	out.push('Run `npx marmoui drift` locally for DRIFT.md, a report your coding agent can fix.');
	if (mode !== 'pro') out.push('', UPSELL);
	out.push('');
	return out.join('\n');
}

module.exports = {
	formatSummary,
	selectAnnotations,
	annotationLevel,
	annotationMessage,
	UPSELL,
	PRICING_URL,
	MAX_ANNOTATIONS,
};
