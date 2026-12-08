'use strict';
/**
 * Locate the drift engine, license and pro modules.
 *
 * Two layouts are supported:
 *   - built action (dist/):  dist/index.js + dist/lib/{src,pro}   (self-contained, no node_modules)
 *   - development (monorepo): packages/drift-action/src/*.js + packages/cli/{src,pro}
 *   - standalone action repo:  src/*.js + the committed dist/lib/{src,pro}
 *
 * In the built bundle every module shares dist/index.js's __dirname, so the
 * first candidate resolves to dist/lib. In development __dirname is
 * packages/drift-action/src and the second candidate resolves to packages/cli.
 */

const fs = require('node:fs');
const path = require('node:path');

let cached = null;

/** Absolute directory that contains `src/` and `pro/` of the marmoui CLI. */
function libRoot() {
	if (cached) return cached;
	const candidates = [
		path.join(__dirname, 'lib'), // built bundle: dist/lib
		path.join(__dirname, '..', '..', 'cli'), // monorepo: packages/cli
		path.join(__dirname, '..', 'dist', 'lib'), // standalone action repo: src/ next to dist/
	];
	for (const dir of candidates) {
		if (fs.existsSync(path.join(dir, 'src', 'drift', 'index.js'))) {
			cached = dir;
			return dir;
		}
	}
	throw new Error(
		`Marmo drift engine not found (looked in ${candidates.join(', ')}). Run "npm run build" in the action package.`
	);
}

const engine = () => require(path.join(libRoot(), 'src', 'drift', 'index.js'));
const walk = () => require(path.join(libRoot(), 'src', 'drift', 'walk.js'));
const glob = () => require(path.join(libRoot(), 'src', 'drift', 'glob.js'));
const license = () => require(path.join(libRoot(), 'src', 'license.js'));

/** The Elastic-licensed pro module, or null when it is not shipped. */
function pro() {
	const file = path.join(libRoot(), 'pro', 'index.js');
	return fs.existsSync(file) ? require(file) : null;
}

/** Sticky PR comment formatter from the pro module, or null. */
function proComment() {
	const file = path.join(libRoot(), 'pro', 'comment.js');
	return fs.existsSync(file) ? require(file) : null;
}

module.exports = { libRoot, engine, walk, glob, license, pro, proComment };
