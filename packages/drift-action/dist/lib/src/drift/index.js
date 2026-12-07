'use strict';
/**
 * Marmo drift engine — public API (CommonJS, zero dependencies, MIT).
 *
 *   const drift = require('marmoui/src/drift');
 *   const result = await drift.scan({ root: process.cwd() });
 *   drift.failOn(result, 'error');   // -> boolean
 *   drift.toMarkdown(result);        // DRIFT.md text
 *   drift.toSarif(result);           // SARIF 2.1.0 object
 *   drift.toTable(result);           // terminal summary
 *
 * Pro extension point: scan({..., pro: {extraRules, componentMap}}). The
 * engine never checks a license; the pro module decides what to pass.
 */

const { scan, scanText, buildResult } = require('./scan.js');
const { loadConfig, ConfigError, CONFIG_FILE } = require('./config.js');
const { toSarif } = require('./sarif.js');
const { toMarkdown } = require('./report-md.js');
const { toTable } = require('./table.js');
const { failOn } = require('./fail-on.js');
const { computeScore, scoreGrade, SCORE_FORMULA, SCORE_D, WEIGHTS } = require('./score.js');
const { detectTokens } = require('./tokens.js');
const { RULE_META, ruleHelpUri } = require('./rules.js');

module.exports = {
	scan,
	scanText,
	buildResult,
	loadConfig,
	ConfigError,
	CONFIG_FILE,
	toSarif,
	toMarkdown,
	toTable,
	failOn,
	computeScore,
	scoreGrade,
	SCORE_FORMULA,
	SCORE_D,
	WEIGHTS,
	detectTokens,
	RULES: RULE_META,
	ruleHelpUri,
};
