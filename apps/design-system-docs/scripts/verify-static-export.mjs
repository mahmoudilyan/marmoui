#!/usr/bin/env node
// Post-build check for the static export in `out/`.
//
//   1. Private content (content/patterns) must not have shipped in any form.
//   2. The pages the site promises must exist.
//   3. Routes that needed a server must be gone.
//   4. /claim must not load analytics or ad pixels.
//
// Exits non-zero on any failure. Run from apps/design-system-docs:
//   node scripts/verify-static-export.mjs
// Set ALLOW_EMPTY_CMS=1 to skip the blog/updates check (build without Sanity).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(appDir, 'out');
const failures = [];
const fail = msg => failures.push(msg);
const exists = rel => fs.existsSync(path.join(outDir, rel));
const read = rel => fs.readFileSync(path.join(outDir, rel), 'utf8');

if (!fs.existsSync(outDir)) {
	console.error(`verify-static-export: ${outDir} does not exist. Run the build first.`);
	process.exit(1);
}

function walk(dir, acc = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, acc);
		else acc.push(full);
	}
	return acc;
}
const files = walk(outDir);
const rel = f => path.relative(outDir, f).split(path.sep).join('/');

// 1. Private patterns content -------------------------------------------------
for (const p of ['docs/patterns', 'docs/patterns.html', 'docs/patterns.txt', 'markdown/patterns']) {
	if (exists(p)) fail(`PRIVATE LEAK: out/${p} exists`);
}
for (const f of files) {
	const r = rel(f);
	if (/^(docs|markdown)\/patterns(\/|\.|$)/.test(r)) fail(`PRIVATE LEAK: out/${r}`);
}
if (exists('search-index.json')) {
	const index = JSON.parse(read('search-index.json'));
	if (!Array.isArray(index) || index.length === 0) fail('search-index.json is empty');
	for (const item of Array.isArray(index) ? index : []) {
		if (String(item.path).startsWith('patterns')) {
			fail(`PRIVATE LEAK: search index contains ${item.path}`);
		}
	}
}
if (exists('sitemap.xml') && read('sitemap.xml').includes('/docs/patterns')) {
	fail('PRIVATE LEAK: sitemap.xml lists /docs/patterns');
}
// Links to a patterns page from any HTML/RSC payload (nav, search, prev/next).
// Titles of the local private files, when the folder exists on this machine,
// are also checked against page <title>s.
const privateTitles = [];
const privateDir = path.join(appDir, 'content', 'patterns');
if (fs.existsSync(privateDir)) {
	for (const name of fs.readdirSync(privateDir)) {
		if (!/\.mdx?$/.test(name)) continue;
		const m = fs.readFileSync(path.join(privateDir, name), 'utf8').match(/^title:\s*(.+)$/m);
		if (m) privateTitles.push(m[1].trim().replace(/^['"]|['"]$/g, ''));
	}
}
for (const f of files) {
	if (!/\.(html|txt|json|xml|md)$/.test(f)) continue;
	const text = fs.readFileSync(f, 'utf8');
	if (text.includes('/docs/patterns')) fail(`PRIVATE LEAK: out/${rel(f)} references /docs/patterns`);
	if (f.endsWith('.html')) {
		const title = text.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
		for (const t of privateTitles) {
			if (title === `${t} | Marmo UI`) fail(`PRIVATE LEAK: out/${rel(f)} has pattern title "${t}"`);
		}
	}
}

// 2. Required output ----------------------------------------------------------
const required = [
	'index.html',
	'pricing.html',
	'drift.html',
	'claim.html',
	'manage.html',
	'docs/tools/drift.html',
	'services.html',
	'components.html',
	'connect.html',
	'blog.html',
	'updates.html',
	'404.html',
	'robots.txt',
	'sitemap.xml',
	'search-index.json',
	'_redirects',
	'docs/introduction/get-started.html',
	'docs/components/button.html',
	'markdown/components/button.md',
];
for (const p of required) if (!exists(p)) fail(`missing out/${p}`);

const htmlIn = dir =>
	fs.existsSync(path.join(outDir, dir))
		? fs.readdirSync(path.join(outDir, dir)).filter(n => n.endsWith('.html'))
		: [];
if (process.env.ALLOW_EMPTY_CMS !== '1') {
	if (htmlIn('blog').length === 0) {
		fail('no blog articles in out/blog (is NEXT_PUBLIC_SANITY_PROJECT_ID set and Sanity reachable?)');
	}
	if (htmlIn('updates').length === 0) {
		fail('no posts in out/updates (is NEXT_PUBLIC_SANITY_PROJECT_ID set and Sanity reachable?)');
	}
}

// 3. Server-only routes must be gone -------------------------------------------
for (const p of ['signin.html', 'account.html', 'unlock.html', 'welcome.html', 't', 'api', 'oauth', 'auth']) {
	if (exists(p)) fail(`dead route shipped: out/${p}`);
}

// 4. No analytics or ad pixels on /claim ----------------------------------------
// The page handles a Stripe session id (a bearer credential) and shows the
// license key; third-party scripts that read location.href must not load.
// next/script emits beforeInteractive scripts as `self.__next_s` pushes and
// afterInteractive ones from the client, so the check looks for executable
// markers (the inert RSC payload may still mention the URLs). drift.html is
// the positive control: it must carry the analytics bootstrap.
const THIRD_PARTY = /<script[^>]+src="[^"]*(?:googletagmanager\.com|connect\.facebook\.net|redditstatic\.com|lmsqueezy\.com)/;
if (exists('claim.html')) {
	const claim = read('claim.html');
	if (claim.includes('__next_s')) fail('out/claim.html runs a beforeInteractive analytics script (__next_s)');
	if (THIRD_PARTY.test(claim)) fail('out/claim.html has a third-party <script src>');
	if (exists('drift.html') && !read('drift.html').includes('__next_s')) {
		fail('out/drift.html has no analytics bootstrap: the /claim check above proves nothing');
	}
}

if (failures.length > 0) {
	console.error(`verify-static-export: FAILED (${failures.length})`);
	for (const f of failures.slice(0, 50)) console.error(`  - ${f}`);
	process.exit(1);
}
const docsCount = files.filter(f => /^docs\/.*\.html$/.test(rel(f))).length;
console.log(
	`verify-static-export: OK — ${files.length} files, ${docsCount} docs pages, ` +
		`${htmlIn('blog').length} blog articles, ${htmlIn('updates').length} update posts, no private content.`
);
