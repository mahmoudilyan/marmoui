'use strict';
/**
 * Entry for `node --test test/` on Node >= 21.
 *
 * Since Node 21, `node --test <arg>` treats arguments as glob patterns, and a
 * bare directory pattern resolves to the directory itself, which Node then
 * loads as a module: test/index.js (this file). Here we load every
 * *.test.js file so the command runs the whole suite.
 *
 * On Node 18/20, `node --test test/` discovers the test files itself and runs
 * this file as one more module, with process.argv[1] pointing at this file
 * rather than at the directory, so it does nothing there and nothing runs
 * twice. `npm test` (node --test test/*.test.js) never loads this file.
 */
const fs = require('node:fs');
const path = require('node:path');

if (process.argv[1] && path.resolve(process.argv[1]) === __dirname) {
	for (const name of fs.readdirSync(__dirname).sort()) {
		if (name.endsWith('.test.js')) require(path.join(__dirname, name));
	}
}
