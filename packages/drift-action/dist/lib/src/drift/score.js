'use strict';
/**
 * Drift score.
 *
 *   weighted = 3 × errors + 1 × warnings        (info findings weigh 0)
 *   per1k    = weighted / max(linesScanned, 1) × 1000
 *   score    = round(100 × exp(−per1k / D))
 *
 * D = 150. An exponential curve instead of a straight line so real repos
 * spread out instead of bunching at 91-100: every extra D weighted findings
 * per 1k lines cuts the score by a factor of e, and it never goes below 0.
 * Reference points: per1k 8 → 95, 12 → 92, 27 → 84, 36 → 79, 47 → 73,
 * 217 → 24.
 *
 * Calibrated on real code (December 2026, `marmoui drift --no-md`):
 *   - Marmo UI packages/ui/src            ≈ 12 weighted findings / 1k lines → 92
 *   - Marmo docs app (apps/…/src)         ≈ 42 / 1k lines                  → 76
 *   - both together                       ≈ 28 / 1k lines                  → 83
 *   - v0-style export fixture (test/fixtures/sloppy-app, page + shadcn
 *     primitives + helpers)               ≈ 217 / 1k lines                 → 24
 * So a maintained design-system codebase lands around 75-92 and a fresh
 * generated export lands around 25. The formula is published on
 * https://www.marmoui.com/docs/tools/drift so a score is reproducible from
 * the JSON output.
 */

const WEIGHTS = { error: 3, warn: 1, info: 0 };
const D = 150;

const SCORE_FORMULA = `score = round(100 * exp(-per1k / ${D})), per1k = (3 * errors + 1 * warnings) / max(lines, 1) * 1000; info findings weigh 0`;

/**
 * @param {{findings: Array<{severity:string}>, linesScanned: number}} input
 * @returns {{score:number, weighted:number, per1k:number, d:number, errors:number, warnings:number, infos:number}}
 */
function computeScore({ findings, linesScanned }) {
	let errors = 0;
	let warnings = 0;
	let infos = 0;
	for (const f of findings || []) {
		if (f.severity === 'error') errors++;
		else if (f.severity === 'warn') warnings++;
		else infos++;
	}
	const weighted = errors * WEIGHTS.error + warnings * WEIGHTS.warn;
	const per1k = (weighted / Math.max(linesScanned || 0, 1)) * 1000;
	const score = Math.round(100 * Math.exp(-per1k / D));
	return { score, weighted, per1k: Math.round(per1k * 100) / 100, d: D, errors, warnings, infos };
}

/**
 * Human label for a score. Bands on the exponential curve (D = 150):
 * ≥ 90 is under ~16 weighted findings per 1k lines, ≥ 75 under ~43,
 * ≥ 50 under ~104; below 50 is generated-export territory.
 */
function scoreGrade(score) {
	if (score >= 90) return 'excellent';
	if (score >= 75) return 'good';
	if (score >= 50) return 'drifting';
	return 'heavy drift';
}

module.exports = { computeScore, scoreGrade, SCORE_FORMULA, SCORE_D: D, WEIGHTS };
