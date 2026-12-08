'use strict';
/**
 * `--fail-on` gate (free). Free mode fails on built-in rules and
 * auto-detected tokens; the pro module may post-process findings first
 * (e.g. baseline ratchet) and the gate runs on what remains.
 */

const LEVELS = ['error', 'warn'];

/**
 * Findings marked `baseline: true` (pro baseline ratchet) never fail the gate:
 * they existed before and are tracked, not new.
 *
 * @param {{findings: Array<{severity:string, baseline?:boolean}>}} result
 * @param {"error"|"warn"|null|undefined} level
 * @returns {boolean} true when the run should fail
 */
function failOn(result, level) {
	if (!level) return false;
	if (!LEVELS.includes(level)) throw new Error(`--fail-on must be one of: ${LEVELS.join(', ')}`);
	const findings = ((result && result.findings) || []).filter(f => !f.baseline);
	if (level === 'error') return findings.some(f => f.severity === 'error');
	return findings.some(f => f.severity === 'error' || f.severity === 'warn');
}

module.exports = { failOn, FAIL_ON_LEVELS: LEVELS };
