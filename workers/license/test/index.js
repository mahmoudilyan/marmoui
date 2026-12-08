/**
 * Entry for `node --test test/` on Node >= 21.
 *
 * Since Node 21, `node --test <arg>` treats arguments as glob patterns, and a
 * bare directory resolves to the directory itself, which Node then loads as a
 * module: test/index.js (this file). Here we import every *.test.js file so
 * the command runs the whole suite.
 *
 * On Node 20, `node --test test/` discovers the test files itself and runs
 * this file as one more module with process.argv[1] pointing at this file,
 * so it does nothing there and nothing runs twice. `npm test` never loads it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

if (process.argv[1] && path.resolve(process.argv[1]) === here) {
  for (const name of fs.readdirSync(here).sort()) {
    if (name.endsWith('.test.js')) await import(pathToFileURL(path.join(here, name)).href);
  }
}
