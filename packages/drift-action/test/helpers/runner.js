'use strict';
/**
 * Simulated GitHub Actions runner for tests: a temp git repo with base/head
 * commits, an event payload, INPUT_* variables, and GITHUB_OUTPUT /
 * GITHUB_STEP_SUMMARY files.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function git(cwd, ...args) {
	return execFileSync(
		'git',
		[
			'-c',
			'user.name=Test',
			'-c',
			'user.email=test@example.com',
			'-c',
			'commit.gpgsign=false',
			'-c',
			'init.defaultBranch=main',
			...args,
		],
		{
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe'],
			env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
		}
	).trim();
}

function writeFiles(dir, files) {
	for (const [rel, text] of Object.entries(files)) {
		const abs = path.join(dir, rel);
		if (text === null) {
			fs.rmSync(abs, { force: true });
			continue;
		}
		fs.mkdirSync(path.dirname(abs), { recursive: true });
		fs.writeFileSync(abs, text);
	}
}

/**
 * Create a repo with a base commit and a head commit.
 * @param {{base: object, head?: object, beforeHead?: (dir: string) => void}} spec
 * @returns {Promise<{dir, baseSha, headSha, tmp}>}
 */
async function makeRepo({ base, head = {}, beforeHead } = {}) {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marmo-action-'));
	const dir = path.join(tmp, 'repo');
	fs.mkdirSync(dir);
	git(dir, 'init', '-q');
	writeFiles(dir, base);
	git(dir, 'add', '-A');
	git(dir, 'commit', '-q', '-m', 'base');
	if (beforeHead) {
		// e.g. write and commit a baseline on the base branch
		await beforeHead(dir);
		git(dir, 'add', '-A');
		git(dir, 'commit', '-q', '-m', 'baseline', '--allow-empty');
	}
	const baseSha = git(dir, 'rev-parse', 'HEAD');
	git(dir, 'checkout', '-q', '-b', 'feature');
	writeFiles(dir, head);
	git(dir, 'add', '-A');
	git(dir, 'commit', '-q', '-m', 'head', '--allow-empty');
	const headSha = git(dir, 'rev-parse', 'HEAD');
	return { dir, baseSha, headSha, tmp };
}

/**
 * Runner environment for a pull_request event.
 * @param {object} repo     from makeRepo
 * @param {object} [opts]   {inputs, fork, number, eventName, baseSha, extraEnv}
 */
function runnerEnv(repo, opts = {}) {
	const number = opts.number || 7;
	const eventName = opts.eventName || 'pull_request';
	const event =
		eventName === 'push'
			? { ref: 'refs/heads/main', after: repo.headSha }
			: {
					number,
					pull_request: {
						number,
						base: { sha: opts.baseSha || repo.baseSha, repo: { full_name: 'acme/web' } },
						head: {
							sha: repo.headSha,
							repo: opts.fork ? { full_name: 'stranger/web' } : { full_name: 'acme/web' },
						},
					},
				};
	const eventPath = path.join(repo.tmp, 'event.json');
	fs.writeFileSync(eventPath, JSON.stringify(event));
	const outputFile = path.join(repo.tmp, 'output.txt');
	const summaryFile = path.join(repo.tmp, 'summary.md');
	fs.writeFileSync(outputFile, '');
	fs.writeFileSync(summaryFile, '');
	const inputs = {
		'fail-on': 'error',
		baseline: '.marmo/drift-baseline.json',
		'max-files': '500',
		comment: 'true',
		'github-token': 'ghs_testtoken',
		'changed-only': 'true',
		...(opts.inputs || {}),
	};
	const env = {
		PATH: process.env.PATH,
		HOME: repo.tmp,
		GITHUB_ACTIONS: 'true',
		GITHUB_WORKSPACE: repo.dir,
		GITHUB_EVENT_NAME: eventName,
		GITHUB_EVENT_PATH: eventPath,
		GITHUB_REPOSITORY: 'acme/web',
		GITHUB_REPOSITORY_OWNER: 'acme',
		GITHUB_SHA: repo.headSha,
		GITHUB_SERVER_URL: 'https://github.com',
		GITHUB_API_URL: 'https://api.github.test',
		GITHUB_OUTPUT: outputFile,
		GITHUB_STEP_SUMMARY: summaryFile,
		MARMO_API_URL: 'https://api.marmo.test',
		RUNNER_TEMP: repo.tmp,
		GITHUB_REF: eventName === 'push' ? 'refs/heads/main' : `refs/pull/${number}/merge`,
		GITHUB_RUN_ID: '1001',
		...(opts.extraEnv || {}),
	};
	for (const [k, v] of Object.entries(inputs)) env[`INPUT_${k.toUpperCase()}`] = v;
	return { env, outputFile, summaryFile };
}

/** Parse the heredoc-format GITHUB_OUTPUT file into {name: value}. */
function readOutputs(file) {
	const text = fs.readFileSync(file, 'utf8');
	const out = {};
	const re = /^([\w-]+)<<(\S+)\n([\s\S]*?)\n\2\n/gm;
	let m;
	while ((m = re.exec(text))) out[m[1]] = m[3];
	return out;
}

module.exports = { git, makeRepo, runnerEnv, readOutputs, writeFiles };
