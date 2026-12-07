'use strict';
/**
 * Marmo Pro: turns the pro keys of marmo.drift.json into engine options.
 *
 *   componentMap  {"button": "@acme/ui#Button"}         -> pro.componentMap
 *   customRules   [{id, pattern, flags?, message, severity, files?, suggestion?}]
 *                                                        -> pro.extraRules
 *   allow         {"colors": ["#0a0a0a"], "spacing": ["13px"], …}
 *                                                        -> findings filter (postProcess)
 *   extends       "./shared/marmo.drift.json" (Team)    -> merged config
 *
 * Licensed under the Elastic License 2.0 (see ./LICENSE).
 */

const fs = require('node:fs');
const path = require('node:path');
const { normalizeConfig } = require('../src/drift/config.js');
const { createMatcher, toPosix } = require('../src/drift/glob.js');

const SEVERITIES = new Set(['error', 'warn', 'info']);
const MAX_EXTENDS_DEPTH = 5;

/* ------------------------------------------------------------------ */
/* extends (Team)                                                      */
/* ------------------------------------------------------------------ */

/**
 * Merge `base` under `local` (local wins).
 *  rules / componentMap: key merge · ignore: concatenated · include: local
 *  replaces · customRules: concatenated, local wins on equal id · allow:
 *  per-category union.
 */
function mergeConfigs(base, local) {
	const out = { ...base, ...local };
	out.rules = { ...(base.rules || {}), ...(local.rules || {}) };
	out.componentMap = { ...(isObj(base.componentMap) ? base.componentMap : {}), ...(isObj(local.componentMap) ? local.componentMap : {}) };
	out.ignore = [...(base.ignore || []), ...(local.ignore || [])];
	if (local.include && local.include.length) out.include = local.include;
	else if (base.include) out.include = base.include;
	const byId = new Map();
	for (const r of [...arr(base.customRules), ...arr(local.customRules)]) if (r && r.id) byId.set(r.id, r);
	out.customRules = Array.from(byId.values());
	const allow = {};
	for (const src of [base.allow, local.allow]) {
		if (!isObj(src)) continue;
		for (const [k, v] of Object.entries(src)) allow[k] = Array.from(new Set([...(allow[k] || []), ...arr(v)]));
	}
	out.allow = allow;
	delete out.extends;
	for (const k of ['rules', 'componentMap', 'allow']) if (!Object.keys(out[k]).length) delete out[k];
	for (const k of ['ignore', 'customRules']) if (!out[k].length) delete out[k];
	return out;
}

/**
 * Resolve `extends` (local files only; URLs ship in v1.1).
 * @param {object} config  config from marmo.drift.json
 * @param {string} root
 * @returns {{config: object, notices: string[], files: string[]}}
 */
function resolveExtends(config, root) {
	const notices = [];
	const files = [];
	const visit = (cfg, baseDir, depth, seen) => {
		if (cfg.extends == null) return cfg;
		const list = arr(cfg.extends).filter(x => typeof x === 'string' && x.trim());
		let merged = {};
		for (const spec of list) {
			if (/^[a-z]+:\/\//i.test(spec)) {
				notices.push(`extends "${spec}": URL configs ship in a later release; only local files are supported.`);
				continue;
			}
			const file = path.resolve(baseDir, spec);
			if (seen.has(file)) {
				notices.push(`extends "${spec}": circular reference ignored.`);
				continue;
			}
			if (depth >= MAX_EXTENDS_DEPTH) {
				notices.push(`extends "${spec}": more than ${MAX_EXTENDS_DEPTH} levels deep, ignored.`);
				continue;
			}
			let data;
			try {
				data = JSON.parse(fs.readFileSync(file, 'utf8'));
			} catch (e) {
				notices.push(`extends "${spec}": could not read (${e.code === 'ENOENT' ? 'file not found' : e.message}).`);
				continue;
			}
			if (!isObj(data)) {
				notices.push(`extends "${spec}": expected a JSON object.`);
				continue;
			}
			files.push(toPosix(path.relative(root, file)));
			const resolved = visit(normalizeConfig(data), path.dirname(file), depth + 1, new Set([...seen, file]));
			merged = mergeConfigs(merged, resolved);
		}
		return mergeConfigs(merged, cfg);
	};
	const out = visit(config, root, 0, new Set([path.join(root, 'marmo.drift.json')]));
	return { config: out, notices, files };
}

/* ------------------------------------------------------------------ */
/* customRules -> engine extraRules                                    */
/* ------------------------------------------------------------------ */

/**
 * Compile custom regex rules into engine extra rules
 * (`{id, severity, message, test(line, ctx)}`, see PRO_CONTRACT.md §2).
 * Invalid rules are skipped with a notice.
 * @returns {{rules: object[], notices: string[]}}
 */
function compileCustomRules(list) {
	const rules = [];
	const notices = [];
	const seen = new Set();
	for (const [i, raw] of arr(list).entries()) {
		const label = raw && raw.id ? `customRules "${raw.id}"` : `customRules[${i}]`;
		if (!isObj(raw) || typeof raw.pattern !== 'string' || !raw.pattern) {
			notices.push(`${label}: needs a "pattern" (regular expression source); skipped.`);
			continue;
		}
		// Rule ids are "category/name" so inline ignores can target them.
		let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().toLowerCase() : `custom/rule-${i + 1}`;
		if (!id.includes('/')) id = `custom/${id}`;
		id = id.replace(/[^a-z0-9/-]+/g, '-');
		if (seen.has(id)) {
			notices.push(`${label}: duplicate id "${id}"; skipped.`);
			continue;
		}
		let flags = typeof raw.flags === 'string' ? raw.flags.replace(/[^dimsuv]/g, '') : '';
		flags = Array.from(new Set(`${flags}g`)).join('');
		let re;
		try {
			re = new RegExp(raw.pattern, flags);
		} catch (e) {
			notices.push(`${label}: invalid pattern (${e.message}); skipped.`);
			continue;
		}
		seen.add(id);
		const matchFile = raw.files ? createMatcher(arr(raw.files)) : null;
		const message = typeof raw.message === 'string' && raw.message ? raw.message : `Matches custom rule ${id}.`;
		const suggestion = typeof raw.suggestion === 'string' ? raw.suggestion : null;
		rules.push({
			id,
			severity: SEVERITIES.has(raw.severity) ? raw.severity : 'warn',
			message,
			test(line, ctx) {
				if (matchFile && !matchFile(ctx.file)) return [];
				const hits = [];
				for (const m of line.matchAll(re)) {
					if (!m[0]) continue; // zero-length matches carry no value
					hits.push({ col: m.index + 1, value: m[0], suggestion });
					if (hits.length >= 20) break;
				}
				return hits;
			},
		});
	}
	return { rules, notices };
}

/** Keep only well-formed componentMap entries ({"button": "@acme/ui#Button"}). */
function normalizeComponentMap(map) {
	if (!isObj(map)) return null;
	const out = {};
	for (const [tag, spec] of Object.entries(map)) if (typeof spec === 'string' && spec.trim()) out[tag.toLowerCase()] = spec.trim();
	return Object.keys(out).length ? out : null;
}

/* ------------------------------------------------------------------ */
/* allow-lists                                                         */
/* ------------------------------------------------------------------ */

/** allow-list key (singular or plural, a few aliases) -> category */
const ALLOW_ALIASES = {
	color: 'color',
	colors: 'color',
	spacing: 'spacing',
	space: 'spacing',
	type: 'type',
	text: 'type',
	fontsize: 'type',
	fontsizes: 'type',
	radius: 'radius',
	radii: 'radius',
	shadow: 'shadow',
	shadows: 'shadow',
	z: 'z',
	zindex: 'z',
	motion: 'motion',
	duration: 'motion',
	durations: 'motion',
	element: 'element',
	elements: 'element',
	values: '*',
	all: '*',
};

/** Rule id -> allow-list category. */
function categoryOf(rule) {
	switch (rule) {
		case 'css/font-size-px':
			return 'type';
		case 'css/radius-px':
			return 'radius';
		case 'css/box-shadow-literal':
			return 'shadow';
		default:
			return rule.split('/')[0];
	}
}

function normalizeValue(v) {
	let s = String(v).trim().toLowerCase().replace(/\s+/g, ' ');
	// #abc -> #aabbcc, #abcd -> #aabbccdd
	if (/^#[0-9a-f]{3,4}$/.test(s)) s = `#${s.slice(1).split('').map(c => c + c).join('')}`;
	return s;
}

/** Comparable forms of a finding value: the whole value, [arbitrary] content, CSS value, utility without prefix, tag name. */
function valueCandidates(value) {
	const v = String(value);
	const out = new Set([normalizeValue(v)]);
	for (const m of v.matchAll(/\[([^\]]+)\]/g)) out.add(normalizeValue(m[1].replace(/_/g, ' ')));
	const colon = /^[\w-]+\s*:\s*(.+)$/.exec(v);
	if (colon) out.add(normalizeValue(colon[1]));
	const util = /^-?[a-z]+(?:-[a-z]+)*?-((?:[a-z]+-)?\d+(?:\/\d+)?)$/.exec(v.trim());
	if (util) out.add(normalizeValue(util[1]));
	const tag = /^<\s*([a-z]+)\s*>?$/i.exec(v.trim());
	if (tag) out.add(tag[1].toLowerCase());
	return out;
}

/**
 * Build a predicate that returns true for findings covered by `allow`.
 * @returns {{allowed: (finding) => boolean, size: number, notices: string[]}}
 */
function buildAllowFilter(allow) {
	const notices = [];
	const byCat = new Map();
	let size = 0;
	if (isObj(allow)) {
		for (const [key, list] of Object.entries(allow)) {
			const cat = ALLOW_ALIASES[key.toLowerCase().replace(/[^a-z]/g, '')] || (key.includes('/') ? key.toLowerCase() : null);
			if (!cat) {
				notices.push(`allow.${key}: unknown category (use colors, spacing, type, radius, shadow, z, motion, elements, or a rule id).`);
				continue;
			}
			const set = byCat.get(cat) || new Set();
			for (const item of arr(list)) if (typeof item === 'string' || typeof item === 'number') set.add(normalizeValue(item));
			size += set.size;
			byCat.set(cat, set);
		}
	}
	const allowed = f => {
		if (!size) return false;
		const sets = [byCat.get(categoryOf(f.rule)), byCat.get(f.rule), byCat.get('*')].filter(Boolean);
		if (!sets.length) return false;
		for (const c of valueCandidates(f.value)) for (const s of sets) if (s.has(c)) return true;
		return false;
	};
	return { allowed, size, notices };
}

function isObj(x) {
	return x != null && typeof x === 'object' && !Array.isArray(x);
}

function arr(x) {
	return Array.isArray(x) ? x : x == null ? [] : [x];
}

module.exports = {
	resolveExtends,
	mergeConfigs,
	compileCustomRules,
	normalizeComponentMap,
	buildAllowFilter,
	valueCandidates,
	categoryOf,
};
