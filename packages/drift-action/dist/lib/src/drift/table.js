'use strict';
/**
 * Compact terminal summary: score, top rules, worst files and the first N
 * findings. Colors only when writing to a TTY and NO_COLOR is unset.
 */

const { computeScore, scoreGrade } = require('./score.js');

function painter(enabled) {
	const wrap = (open, close) => s => (enabled ? `\u001b[${open}m${s}\u001b[${close}m` : String(s));
	return { bold: wrap(1, 22), dim: wrap(2, 22), red: wrap(31, 39), yellow: wrap(33, 39), green: wrap(32, 39), cyan: wrap(36, 39) };
}

function pad(s, n) {
	s = String(s);
	return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

function truncate(s, n) {
	s = String(s);
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/**
 * @param {object} result ScanResult
 * @param {{color?: boolean, maxFindings?: number, notices?: string[]}} [opts]
 * @returns {string}
 */
function toTable(result, opts = {}) {
	const c = painter(Boolean(opts.color));
	const findings = result.findings || [];
	const d = (result.meta && result.meta.scoreDetail) || computeScore({ findings, linesScanned: result.linesScanned });
	const scoreColor = result.score >= 75 ? c.green : result.score >= 50 ? c.yellow : c.red;
	// Pad before coloring so escape codes never break alignment.
	const sevColor = (s, width = 0) => {
		const t = pad(s, width);
		return s === 'error' ? c.red(t) : s === 'warn' ? c.yellow(t) : c.dim(t);
	};
	const lines = [];

	lines.push('');
	lines.push(`${c.bold('Drift score')} ${scoreColor(c.bold(`${result.score}/100`))} ${c.dim(`(${scoreGrade(result.score)})`)}`);
	lines.push(
		c.dim(
			`${result.filesScanned} files · ${result.linesScanned} lines · ${d.errors} error · ${d.warnings} warn · ${d.infos} info · tokens: ${result.tokens.mode}` +
				(result.tokens.mode === 'tokens' ? ` (${result.tokens.colors.length} colors)` : ''),
		),
	);

	if (!findings.length) {
		lines.push('', c.green('No drift found.'));
	} else {
		const sevByRule = {};
		for (const f of findings) {
			const cur = sevByRule[f.rule];
			if (!cur || f.severity === 'error' || (f.severity === 'warn' && cur === 'info')) sevByRule[f.rule] = f.severity;
		}
		const rules = Object.entries(result.byRule).sort((a, b) => b[1] - a[1]).slice(0, 8);
		lines.push('', c.bold('Top rules'));
		for (const [rule, n] of rules) lines.push(`  ${pad(n, 6)}${pad(rule, 26)}${sevColor(sevByRule[rule])}`);

		const files = Object.entries(result.byFile).sort((a, b) => b[1] - a[1]).slice(0, 5);
		lines.push('', c.bold('Worst files'));
		for (const [file, n] of files) lines.push(`  ${pad(n, 6)}${truncate(file, 70)}`);

		const max = Number.isFinite(opts.maxFindings) ? opts.maxFindings : 15;
		if (max > 0) {
			const order = { error: 0, warn: 1, info: 2 };
			// New findings first: with a pro baseline, baselined ones are listed last.
			const top = findings.slice().sort((a, b) => (a.baseline ? 1 : 0) - (b.baseline ? 1 : 0) || order[a.severity] - order[b.severity]).slice(0, max);
			lines.push('', c.bold(`Findings${findings.length > top.length ? ` (first ${top.length} of ${findings.length})` : ''}`));
			for (const f of top) {
				const loc = truncate(`${f.file}:${f.line}:${f.col}`, 48);
				const sugg = (f.suggestion ? c.cyan(` → ${f.suggestion}`) : '') + (f.baseline ? c.dim(' (baselined)') : '');
				lines.push(`  ${pad(loc, 50)}${sevColor(f.severity, 6)}${pad(f.rule, 24)}${truncate(f.value, 40)}${sugg}`);
			}
		}
	}
	for (const n of opts.notices || []) lines.push('', c.dim(n));
	lines.push('');
	return lines.join('\n');
}

module.exports = { toTable };
