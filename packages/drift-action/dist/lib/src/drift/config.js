'use strict';
/**
 * marmo.drift.json loader.
 *
 * Free keys (always honored):
 *   rules:   {"rule/id": "off" | "error" | "warn" | "info"}
 *   ignore:  [globs]   files never scanned
 *   include: [globs]   replaces the default include globs
 *
 * Pro keys (componentMap, customRules, allow, extends, …) are kept on the
 * returned object untouched; the engine never reads them itself and only the
 * pro module (with a valid license) turns them into `pro` scan options.
 */

const fs = require('node:fs');
const path = require('node:path');
const { globToRegExp } = require('./glob.js');

const CONFIG_FILE = 'marmo.drift.json';

class ConfigError extends Error {}

/**
 * Load marmo.drift.json from `root`. Returns {} when the file does not exist.
 * Throws ConfigError when it exists but is not a JSON object.
 */
function loadConfig(root) {
	const file = path.join(path.resolve(root || process.cwd()), CONFIG_FILE);
	let text;
	try {
		text = fs.readFileSync(file, 'utf8');
	} catch {
		return {};
	}
	let data;
	try {
		data = JSON.parse(text);
	} catch (err) {
		throw new ConfigError(`${CONFIG_FILE}: invalid JSON (${err.message})`);
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ConfigError(`${CONFIG_FILE}: expected a JSON object`);
	return normalizeConfig(data);
}

/** Validate free keys; drop malformed values with no surprises. */
function normalizeConfig(data) {
	const out = { ...data };
	if (out.rules != null) {
		const rules = {};
		if (typeof out.rules === 'object' && !Array.isArray(out.rules)) {
			for (const [id, v] of Object.entries(out.rules)) {
				const level = typeof v === 'string' ? v : Array.isArray(v) ? v[0] : null;
				if (['off', 'error', 'warn', 'info'].includes(level)) rules[id] = level;
			}
		}
		out.rules = rules;
	}
	for (const key of ['ignore', 'include']) {
		if (out[key] == null) continue;
		out[key] = (Array.isArray(out[key]) ? out[key] : [out[key]]).filter(x => typeof x === 'string');
		// Compile every glob now so a typo is reported as a config error naming
		// the pattern, not as an internal regex error mid-scan.
		for (const pattern of out[key]) {
			if (!pattern.trim()) continue;
			try {
				globToRegExp(pattern);
			} catch (e) {
				throw new ConfigError(`${CONFIG_FILE}: "${key}" has an ${e.message}`);
			}
		}
	}
	return out;
}

module.exports = { loadConfig, normalizeConfig, ConfigError, CONFIG_FILE };
