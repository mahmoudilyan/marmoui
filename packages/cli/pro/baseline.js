'use strict';
/**
 * Marmo Pro: baseline ratchet.
 *
 * A baseline records the findings that already exist so a gate only fails on
 * NEW drift. Each finding is keyed by
 *
 *   file + rule + normalized value + hash(trimmed source line)
 *
 * and deliberately not by line number, so code moving up or down keeps
 * matching. Identical keys (the same literal twice on identical lines) are
 * counted: a baseline with 2 occurrences absorbs at most 2 current findings.
 *
 * File format (stable, sorted, diff-friendly; no timestamps):
 *   {
 *     "version": 1,
 *     "tool": "marmoui drift",
 *     "score": 88,
 *     "total": 120,
 *     "findings": [{"file", "rule", "value", "hash", "count"}, …]
 *   }
 *
 * Licensed under the Elastic License 2.0 (see ./LICENSE).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BASELINE_VERSION = 1;
const DEFAULT_BASELINE = '.marmo/drift-baseline.json';

function normalizeValue(v) {
	return String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Short, stable hash of a line's trimmed content (whitespace-insensitive). */
function lineHash(text) {
	const t = String(text ?? '').trim().replace(/\s+/g, ' ');
	return crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);
}

function keyOf({ file, rule, value, hash }) {
	return `${file}\u0000${rule}\u0000${normalizeValue(value)}\u0000${hash}`;
}

/**
 * Returns a function (finding) -> line hash, reading each source file once.
 * Files that cannot be read hash to "" (still a stable key).
 */
function lineHasher(root) {
	const cache = new Map();
	return f => {
		if (!cache.has(f.file)) {
			let lines = null;
			try {
				lines = fs.readFileSync(path.join(root, f.file), 'utf8').replace(/\r\n?/g, '\n').split('\n');
			} catch {
				lines = null;
			}
			cache.set(f.file, lines);
		}
		const lines = cache.get(f.file);
		return lineHash(lines ? lines[f.line - 1] : '');
	};
}

/**
 * Baseline document for a set of findings.
 * @param {object[]} findings
 * @param {{root: string, score?: number}} opts
 */
function createBaseline(findings, { root, score }) {
	const hashOf = lineHasher(root);
	const counts = new Map();
	for (const f of findings) {
		const entry = { file: f.file, rule: f.rule, value: normalizeValue(f.value), hash: hashOf(f) };
		const k = keyOf(entry);
		const cur = counts.get(k);
		if (cur) cur.count++;
		else counts.set(k, { ...entry, count: 1 });
	}
	const entries = Array.from(counts.values()).sort((a, b) => cmp(a.file, b.file) || cmp(a.rule, b.rule) || cmp(a.value, b.value) || cmp(a.hash, b.hash));
	return {
		version: BASELINE_VERSION,
		tool: 'marmoui drift',
		score: Number.isFinite(score) ? score : null,
		total: findings.length,
		findings: entries,
	};
}

function cmp(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Stable JSON text (keys in a fixed order, one finding per line). */
function serializeBaseline(doc) {
	const head = { version: doc.version, tool: doc.tool, score: doc.score, total: doc.total };
	const lines = doc.findings.map(e => `    ${JSON.stringify({ file: e.file, rule: e.rule, value: e.value, hash: e.hash, count: e.count })}`);
	const headText = JSON.stringify(head, null, 2).slice(0, -2); // drop the closing "\n}"
	return `${headText},\n  "findings": [${lines.length ? `\n${lines.join(',\n')}\n  ` : ''}]\n}\n`;
}

function writeBaseline(file, doc) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, serializeBaseline(doc));
}

/**
 * Read a baseline file.
 * @returns {object|null} null when missing; throws on an unreadable/unsupported file
 */
function readBaseline(file) {
	let text;
	try {
		text = fs.readFileSync(file, 'utf8');
	} catch (e) {
		if (e.code === 'ENOENT') return null;
		throw e;
	}
	let doc;
	try {
		doc = JSON.parse(text);
	} catch (e) {
		throw new Error(`baseline ${path.basename(file)} is not valid JSON (${e.message})`);
	}
	if (!doc || doc.version !== BASELINE_VERSION || !Array.isArray(doc.findings)) {
		throw new Error(`baseline ${path.basename(file)} has an unsupported format (expected version ${BASELINE_VERSION})`);
	}
	return doc;
}

/**
 * Compare current findings with a baseline. Returns new finding objects with
 * `baseline: true` on the ones the baseline absorbs (order preserved).
 *
 * `inScope(file)` limits the "fixed" count to files this run actually
 * scanned (changed-files runs and the agent hook scan a subset).
 *
 * @returns {{findings: object[], newCount: number, baselinedCount: number, fixedCount: number}}
 */
function applyBaseline(findings, doc, { root, inScope = null }) {
	const remaining = new Map();
	for (const e of doc.findings) {
		if (!e || typeof e.file !== 'string') continue;
		if (inScope && !inScope(e.file)) continue;
		const k = keyOf(e);
		remaining.set(k, (remaining.get(k) || 0) + (Number.isInteger(e.count) && e.count > 0 ? e.count : 1));
	}
	const hashOf = lineHasher(root);
	let newCount = 0;
	let baselinedCount = 0;
	const out = findings.map(f => {
		const k = keyOf({ file: f.file, rule: f.rule, value: f.value, hash: hashOf(f) });
		const left = remaining.get(k) || 0;
		if (left > 0) {
			remaining.set(k, left - 1);
			baselinedCount++;
			return { ...f, baseline: true };
		}
		newCount++;
		const copy = { ...f };
		delete copy.baseline;
		return copy;
	});
	let fixedCount = 0;
	for (const n of remaining.values()) fixedCount += n;
	return { findings: out, newCount, baselinedCount, fixedCount };
}

/**
 * Update a baseline after a partial scan: entries for files outside the
 * scanned scope are kept, entries inside it are replaced by `fresh`.
 */
function mergeBaseline(previous, fresh, inScope) {
	if (!previous || !inScope) return fresh;
	const kept = previous.findings.filter(e => e && typeof e.file === 'string' && !inScope(e.file));
	const findings = [...kept, ...fresh.findings].sort((a, b) => cmp(a.file, b.file) || cmp(a.rule, b.rule) || cmp(a.value, b.value) || cmp(a.hash, b.hash));
	const total = findings.reduce((n, e) => n + (Number.isInteger(e.count) && e.count > 0 ? e.count : 1), 0);
	return { ...fresh, score: previous.score, total, findings };
}

module.exports = {
	mergeBaseline,
	BASELINE_VERSION,
	DEFAULT_BASELINE,
	lineHash,
	createBaseline,
	serializeBaseline,
	writeBaseline,
	readBaseline,
	applyBaseline,
};
