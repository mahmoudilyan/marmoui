# Drift engine ↔ pro module contract

The free drift engine (`src/drift/`, MIT) never checks a license and never
makes a network call. Paid features live in `packages/cli/pro/` (Elastic
License 2.0) and plug in through **one module and two extension points**.

## 1. CLI hook: `pro/index.js`

`src/drift/cli.js` looks for `packages/cli/pro/index.js`. If the file exists it
is `require`d and its `prepare` export is called once per run, **before** the
scan:

```js
// packages/cli/pro/index.js (CommonJS)
module.exports.prepare = async function prepare({ root, config, flags, argv }) {
  return {
    pro,          // optional, passed to scan({ pro })            — see §2
    postProcess,  // optional, async (result, {notices}) => result — see §3
    notices,      // optional, string[] shown to the user (stderr / DRIFT.md / table)
    config,       // optional, replaces the loaded config for the scan (Team `extends` merge)
  };
};
```

Arguments:

| Name | Type | Meaning |
|---|---|---|
| `root` | `string` | Absolute project root (`--root`, default cwd). |
| `config` | `object` | Parsed `marmo.drift.json` (`{}` when absent). Pro keys (`componentMap`, `customRules`, `allow`, `extends`, …) are left untouched for the pro module to read. |
| `flags` | `object` | Parsed CLI flags: `{json, sarif, md, failOn, files, quiet, maxFindings, root, color, extra}`. Flags the free CLI does not know are in `flags.extra` (`--baseline .marmo/b.json` → `flags.extra.baseline === ".marmo/b.json"`; `--update-baseline` → `true`; `--report-unused-ignores` → `true`). Flags that take a separate value must be in `PRO_VALUE_FLAGS` in `cli.js` (`baseline`, `license-key`, `html`, `config`) or be written as `--flag=value`. |
| `argv` | `string[]` | Raw arguments after `drift`. |

Failure handling (all keep the run in free mode):

- `pro/index.js` missing → silently free.
- `require` throws → notice `Pro module failed to load (…)`.
- `prepare` throws/rejects → notice `Pro features unavailable (…)`.
- `prepare` returns nothing → free.
- `postProcess` throws → notice, and the unprocessed free result is used.

Set `MARMO_DRIFT_NO_PRO=1` to skip loading the pro module entirely (tests,
debugging). Programmatic callers and tests can also inject a module with
`run(argv, { proModule })` from `src/drift/cli.js` (`proModule: null` forces
free mode).

The pro module owns licensing: verify the key, decide what to enable, and
return a notice such as `"Marmo Pro: license expired, running free rules only"`
when it falls back.

## 2. Scan extension: `scan({ ..., pro })`

```js
pro = {
  extraRules: [
    {
      id: 'custom/no-legacy-card',          // rule id shown in reports; config.rules overrides apply
      severity: 'error' | 'warn' | 'info',  // default severity (config.rules[id] wins)
      message: 'Use <Card> from @acme/ui',  // default message for hits
      test(line, ctx) {                     // called per non-blank, comment-blanked line
        // ctx = {file, ext, lineNumber (1-based), rawLine, tokens, componentMap}
        return [{ col /* 1-based */, value, suggestion /* string|null */, message? }];
      },
    },
  ],
  componentMap: { button: '@acme/ui#Button', input: '@acme/ui#TextField' },
  reportUnusedIgnores: true, // optional, see below
};
```

- `extraRules` run on every scanned file (code and CSS). Inline ignores
  (`marmo-drift-ignore-next-line [rule/id]`, `marmo-drift-ignore-file`) and
  `config.rules` overrides (`"off"`, severities) apply to them exactly like
  built-in rules. Filtering by `files` glob is the rule's job (check `ctx.file`).
- `componentMap` replaces auto-detection for `element/raw-control`. Keys are
  lowercase tags (`button|input|select|textarea|dialog`), values
  `"package#Export"`. Files inside the package named on the left of `#` are
  treated as the component implementation and not flagged.
- A throwing `test()` is caught and treated as "no hits".
- `reportUnusedIgnores: true` makes the engine track which inline ignore
  directives suppressed a finding and report the rest as
  `meta/unused-ignore` findings (default severity `warn`, overridable in
  `config.rules`) at the directive's line and column. A next-line directive
  with rule ids is also reported when some of its ids matched nothing. A
  `marmo-drift-ignore-file` file is still scanned: when it has findings they
  are dropped (the directive is used), otherwise the directive is reported.
  `scanText(text, { reportUnusedIgnores: true })` does the same per file. A
  directive for a rule turned `"off"` counts as unused. The pro module sets
  it for `--report-unused-ignores` / `"reportUnusedIgnores": true` with a
  valid license.

## 3. Result post-processing (baseline ratchet, allow-lists)

`postProcess(result, { notices })` receives the full ScanResult (contract v1)
and returns a ScanResult. `notices` is the CLI's live notice array: push
run-time messages (e.g. the baseline summary) into it. Use `require('../src/drift/scan.js').buildResult(...)` to recompute
`score`, `byRule` and `byFile` after filtering findings, e.g.:

```js
const { buildResult } = require('../src/drift/scan.js');
const kept = result.findings.filter(f => !baseline.has(key(f)));
return buildResult({
  root: result.root,
  tokens: result.tokens,
  findings: kept,
  filesScanned: result.filesScanned,
  linesScanned: result.linesScanned,
  componentMap: null,
});
```

`--fail-on`, the table, `--json`, `--sarif` and `DRIFT.md` all use the
post-processed result.

### Baseline marks

The pro baseline ratchet keeps every finding but sets `baseline: true` on the
ones already recorded in the baseline, and adds an enumerable summary
`result.baseline = {file, new, baselined, fixed, score}` (score = baseline
score, for deltas). Consumers must treat `baseline: true` findings as known:

- `failOn()` ignores them (only new drift fails the gate);
- the terminal table lists new findings first and marks the rest "(baselined)";
- the agent hook (`drift --hook`) reports only non-baseline findings;
- the GitHub Action should annotate only `!f.baseline` findings.

## 4. Agent hook mode: `drift --hook`

`--hook` hands the run to `src/hook.js` `runHookMode()`: it reads the Claude
Code PostToolUse JSON on stdin, scans only `tool_input.file_path`, calls the
pro module's `prepare()` with `flags.hook = true` (no auto-refresh, the default
baseline file is applied when it exists) and exits 2 with a short list on
stderr when new warn/error findings exist, else 0. It never throws.

## 5. Stable engine API (`src/drift/index.js`)

`scan`, `scanText`, `buildResult`, `loadConfig`, `toSarif`, `toMarkdown`,
`toTable`, `failOn`, `computeScore`, `SCORE_FORMULA`, `SCORE_D`, `RULES`.
Finding shape: `{file, line, col, rule, severity, value, message, suggestion}`.
