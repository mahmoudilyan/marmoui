'use strict';
/**
 * SARIF 2.1.0 output (GitHub code scanning, VS Code SARIF viewer, …).
 * https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html
 */

const crypto = require('node:crypto');
const { RULE_META, RULE_BY_ID, ruleHelpUri } = require('./rules.js');

const SARIF_SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
const LEVEL = { error: 'error', warn: 'warning', info: 'note' };

function cliVersion() {
	try {
		return require('../../package.json').version;
	} catch {
		return '0.0.0';
	}
}

/**
 * @param {object} result ScanResult
 * @returns {object} SARIF log
 */
function toSarif(result) {
	const findings = result.findings || [];
	// Built-in rules first (stable indexes), then any extra (pro) rule ids seen.
	const ids = RULE_META.map(r => r.id);
	for (const f of findings) if (!ids.includes(f.rule)) ids.push(f.rule);
	const index = new Map(ids.map((id, i) => [id, i]));

	const rules = ids.map(id => {
		const meta = RULE_BY_ID.get(id);
		return {
			id,
			name: id.replace(/[^a-z0-9]+(.)/gi, (_, c) => c.toUpperCase()),
			shortDescription: { text: meta ? meta.title : id },
			fullDescription: { text: meta ? meta.description : `Custom drift rule ${id}.` },
			help: { text: meta ? meta.howToFix : 'See the project drift configuration.', markdown: meta ? meta.howToFix : 'See the project drift configuration.' },
			helpUri: ruleHelpUri(id),
			defaultConfiguration: { level: LEVEL[meta ? meta.severity : 'warn'] },
			properties: { tags: ['design-system', 'drift', id.split('/')[0]] },
		};
	});

	const occurrences = new Map();
	const results = findings.map(f => {
		const key = `${f.file}|${f.rule}|${f.value}`;
		const n = (occurrences.get(key) || 0) + 1;
		occurrences.set(key, n);
		const fingerprint = crypto.createHash('sha256').update(`${key}|${n}`).digest('hex').slice(0, 32);
		return {
			ruleId: f.rule,
			ruleIndex: index.get(f.rule),
			level: LEVEL[f.severity] || 'warning',
			message: { text: f.suggestion ? `${f.message}` : f.message },
			locations: [
				{
					physicalLocation: {
						artifactLocation: { uri: encodeURI(f.file), uriBaseId: '%SRCROOT%' },
						region: { startLine: f.line, startColumn: f.col, endColumn: f.col + String(f.value).length },
					},
				},
			],
			partialFingerprints: { 'marmoDrift/v1': fingerprint },
			properties: { severity: f.severity, value: f.value, suggestion: f.suggestion },
		};
	});

	return {
		$schema: SARIF_SCHEMA,
		version: '2.1.0',
		runs: [
			{
				tool: {
					driver: {
						name: 'marmoui drift',
						informationUri: 'https://www.marmoui.com/docs/tools/drift',
						version: cliVersion(),
						semanticVersion: cliVersion(),
						rules,
					},
				},
				results,
				properties: { score: result.score, filesScanned: result.filesScanned, linesScanned: result.linesScanned, tokenMode: result.tokens && result.tokens.mode },
			},
		],
	};
}

module.exports = { toSarif, SARIF_SCHEMA };
