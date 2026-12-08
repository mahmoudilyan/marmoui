# Marmo Drift Gate

A GitHub Action that catches design drift in React and Tailwind pull requests: hard-coded colors, off-scale spacing and type, arbitrary radii and shadows, and raw `<button>`/`<input>` elements where your component library has a component. It annotates the changed lines, writes a job summary with a 0–100 drift score, and can fail the check.

Deterministic regex rules, no LLM, no account. Your code never leaves the runner.

The same engine runs locally as `npx marmoui drift` (writes `DRIFT.md` for your coding agent) and as a Claude Code hook (`npx marmoui hook install`).

## Usage

### Free

```yaml
# .github/workflows/drift.yml
name: Design drift
on:
  pull_request:

permissions:
  contents: read

jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # lets the action diff the PR locally (see below)
      - uses: mahmoudilyan/marmo-drift-action@v1
        with:
          fail-on: error # error | warn | none
```

On a pull request the action scans only the files the PR adds or changes. On other events (`push`, `schedule`, `workflow_dispatch`) it scans the repository.

### Pro (baseline ratchet, your rules, PR comment)

```yaml
name: Design drift
on:
  pull_request:

permissions:
  contents: read
  pull-requests: write # sticky PR comment

jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: mahmoudilyan/marmo-drift-action@v1
        with:
          license-key: ${{ secrets.MARMO_LICENSE }}
          fail-on: error
          baseline: .marmo/drift-baseline.json
```

With a valid key the action adds:

- **Baseline ratchet.** Findings already recorded in the baseline are known debt. They are not annotated and do not fail the gate, so you can turn the gate on in a repo that already has hundreds of findings. Create the baseline locally and commit it:

  ```sh
  npx marmoui license activate <key>
  npx marmoui drift --update-baseline   # writes .marmo/drift-baseline.json
  ```

  The baseline matches findings by file, rule, value and line content, so moving code around does not create new findings.

- **Your design system.** `componentMap`, `customRules` and `allow` in `marmo.drift.json` (and `extends` on Team).
- **One sticky PR comment** with the score, new findings and how many baselined findings were fixed. It is updated on every push instead of adding a new comment.
- **Drift history.** Every run writes one JSON entry (commit, date, score, counts, new findings) to `history-file`. Upload it as a workflow artifact, see [Drift history](#drift-history-pro).
- **Unused ignore comments.** `report-unused-ignores: true` (or `"reportUnusedIgnores": true` in `marmo.drift.json`) reports `marmo-drift-ignore-*` comments that suppressed nothing as `meta/unused-ignore` warnings.

Add the key as a repository or organization secret named `MARMO_LICENSE`. Keys are verified offline against the repository owner (`GITHUB_REPOSITORY_OWNER`). A key for another owner, or an expired key, runs the free rules with a warning; the job does not fail because of the license.

Plans: [marmoui.com/pricing](https://www.marmoui.com/pricing).

## Inputs

| Input          | Default                      | Description                                                                                                                                                                                       |
| -------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `license-key`  | `''`                         | Marmo Pro/Team license key. Pass it from a secret. Empty runs the free built-in rules.                                                                                                            |
| `fail-on`      | `error`                      | Fail the job when findings at this level exist: `error`, `warn` (warnings and errors), or `none` (never fail). With an active baseline, only new findings count.                                  |
| `baseline`     | `.marmo/drift-baseline.json` | Baseline file (Pro). Used only with a valid license and when the file exists. `none` disables it.                                                                                                 |
| `paths`        | `''`                         | Directories, files or globs to scan, separated by newlines or commas (for example `apps/web/src` or `packages/*/src/**`). Empty uses the project's default source folders and `marmo.drift.json`. |
| `max-files`    | `500`                        | Maximum files to scan. `0` means no limit. Extra files are skipped with a warning.                                                                                                                |
| `sarif`        | `''`                         | Write a SARIF 2.1.0 file to this path.                                                                                                                                                            |
| `comment`      | `true`                       | Post or update the sticky PR comment (Pro only, `pull_request` events only).                                                                                                                      |
| `github-token` | `${{ github.token }}`        | Token for the PR files API fallback and the PR comment.                                                                                                                                           |
| `changed-only` | `true`                       | On `pull_request` events, scan only changed files. Set `false` to scan the repository on PRs too.                                                                                                 |
| `report-unused-ignores` | `false`             | Report ignore comments that suppressed nothing as `meta/unused-ignore` warnings (Pro).                                                                                                            |
| `history-file` | `''`                         | Drift history JSON path (Pro). Empty writes `$RUNNER_TEMP/marmo-drift-history.json`; relative paths resolve against the workspace; `none` disables it.                                           |

## Outputs

| Output         | Description                                                                    |
| -------------- | ------------------------------------------------------------------------------ |
| `score`        | Drift score, 0–100 (100 = no drift).                                           |
| `findings`     | All findings, including baselined ones.                                        |
| `new-findings` | Findings not covered by the baseline (equal to `findings` without a baseline). |
| `sarif-file`   | Absolute path of the SARIF file, or empty when `sarif` is not set.             |
| `history-file` | Absolute path of the drift history JSON (Pro), or empty when none was written. |

## What you get on every run

- **Annotations** on the changed lines: up to 50, new findings only, errors first. The rest are in the job summary and in `npx marmoui drift` locally.
- **Job summary**: score, counts by severity, new vs baselined, findings by rule (linked to the rule docs) and the top files.
- **Exit code**: the step fails when `fail-on` triggers. Problems posting the PR comment never fail the job.

## Permissions

| Feature                                | Permission                                                          |
| -------------------------------------- | ------------------------------------------------------------------- |
| Scan, annotations, summary, SARIF file | `contents: read`                                                    |
| PR files API fallback (shallow clones) | `pull-requests: read` (included in the default token on most repos) |
| Sticky PR comment (Pro)                | `pull-requests: write`                                              |

If the comment cannot be posted (HTTP 403), the action prints a notice and carries on.

## Changed files and `fetch-depth`

On a pull request the action runs `git diff --name-only --diff-filter=ACMR <base>...<head>`, which needs both commits in the local history. `actions/checkout` fetches a single commit by default, so either set `fetch-depth: 0` (recommended) or let the action fall back to the GitHub API (`GET /repos/{owner}/{repo}/pulls/{number}/files`, paginated, up to 3,000 files). If both fail it scans the repository instead.

The sticky PR comment and the job summary show a score delta: the changed files are scored again as they were on the PR's base commit (same config, rules and theme), and the comment shows the difference, for example `▲ +4 vs base branch 88`. With a shallow clone the action fetches only that one commit (`git fetch --depth=1 origin <base sha>`); if that fails there is no delta, and everything else still runs.

## Pull requests from forks

GitHub does not pass secrets to workflows triggered by pull requests from forks, and the token is read-only. Fork PRs therefore always run in **free mode**: built-in rules, no baseline, no PR comment, with a notice in the log. In a repository with existing drift, a fork PR that touches a drifted file can fail `fail-on: error` on findings the baseline would have absorbed. If that is a problem, relax the gate for fork PRs only:

```yaml
- uses: mahmoudilyan/marmo-drift-action@v1
  with:
    license-key: ${{ secrets.MARMO_LICENSE }}
    fail-on: ${{ github.event.pull_request.head.repo.full_name == github.repository && 'error' || 'none' }}
```

## SARIF and code scanning

`sarif: drift.sarif` writes a SARIF file with the new (non-baselined) findings. You can upload it to GitHub code scanning:

```yaml
- uses: mahmoudilyan/marmo-drift-action@v1
  id: drift
  with:
    sarif: drift.sarif
    fail-on: none
- uses: github/codeql-action/upload-sarif@v3
  if: always()
  with:
    sarif_file: ${{ steps.drift.outputs.sarif-file }}
    category: marmo-drift
```

Uploading needs `security-events: write`. Code scanning is free on public repositories only; private repositories need a GitHub Code Security license ([docs](https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning)). For code scanning, prefer `changed-only: false` on a `push` to the default branch, so alerts reflect the whole repository.

## Drift history (Pro)

With a valid key, every run writes a history entry to `history-file` (default `$RUNNER_TEMP/marmo-drift-history.json`). The action never commits it to the repository; upload it as an artifact:

```yaml
- uses: mahmoudilyan/marmo-drift-action@v1
  id: drift
  with:
    license-key: ${{ secrets.MARMO_LICENSE }}
- uses: actions/upload-artifact@v4
  if: always() && steps.drift.outputs.history-file != ''
  with:
    name: marmo-drift-history-${{ github.run_id }}
    path: ${{ steps.drift.outputs.history-file }}
    retention-days: 90
```

The file is `{"version": 1, "entries": [...]}`. Each entry has `sha` (PR head or pushed commit), `ref`, `pr`, `event`, `date` (that commit's date), `score`, `scope`, `filesScanned`, `counts` (`error`, `warn`, `info`, `total`, `baselined`), `newFindings`, `byRule` and `runId`. On pull requests the score covers the changed files; for a repository-wide trend also run on `push` to the default branch with `changed-only: false`. If the file already exists (for example a previous artifact downloaded to the same path), the entry is appended and a re-run of the same commit replaces its entry. Free runs write no history.

## Configuration

The action reads `marmo.drift.json` at the repository root, the same file as the CLI:

```json
{
	"rules": { "color/tw-palette": "off", "spacing/arbitrary-px": "error" },
	"ignore": ["legacy/**", "**/*.stories.tsx"],
	"include": ["src/**", "app/**"]
}
```

Ignore a single line with `// marmo-drift-ignore-next-line [rule/id]` (any comment syntax), or a whole file with `marmo-drift-ignore-file`. Rules reference: [marmoui.com/docs/tools/drift](https://www.marmoui.com/docs/tools/drift).

## License key renewal

Subscription keys carry an expiry date (the paid period plus a grace period). When a key has fewer than 10 days left, the action asks `api.marmoui.com` for a renewed key, uses it for the run, and prints `Renewed key available: update your MARMO_LICENSE secret`. Both keys are masked in the log before anything else is printed. Lifetime keys never expire. With no key, the action makes no request to Marmo servers.

## Development

This action is developed in the [Marmo UI monorepo](https://github.com/mahmoudilyan/marmoui) under `packages/drift-action` and published to `mahmoudilyan/marmo-drift-action`. It has no dependencies.

```sh
npm run build   # bundles src/ and copies ../cli/src and ../cli/pro into dist/
npm test        # node --test, simulated runner (temp git repo, event payload, mocked API)
```

`dist/` is committed: the runner executes `dist/index.js` directly (`runs.using: node24`). A test fails when `dist/` is out of date with `src/` or the CLI.

## License

The action code, `dist/index.js` and the drift engine in `dist/lib/src/` are MIT. `dist/lib/pro/` (the Pro features) is under the Elastic License 2.0: you may use it with a valid Marmo license key, and you may not move, change, disable or circumvent the license key functionality. See [LICENSE](LICENSE) and `dist/lib/pro/LICENSE`.
