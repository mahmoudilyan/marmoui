---
"marmoui": minor
---

Add Drift Gate. The new `marmoui drift` command scans a project for design drift: hard-coded colors, Tailwind palette literals, arbitrary spacing, type, radius, shadow and duration values, and raw controls where the project has components. It prints a 0-100 score and writes an agent-readable `DRIFT.md`, plus `--json` and `--sarif` output. `--fail-on error|warn` gates CI. The free engine is MIT, runs offline and makes no network calls.

- `marmoui hook install [--global]` / `uninstall` / `status` adds a Claude Code `PostToolUse` hook (`npx -y marmoui@latest drift --hook`). After each Edit, Write or MultiEdit it checks the edited file and sends any findings back to the agent (exit code 2).
- `marmoui license activate|status|refresh|deactivate` manages Marmo Pro and Team keys. Keys are Ed25519 and verified offline against the repo's GitHub owner. The CLI contacts the network only when a key is near expiry or you run `license refresh`, and never without a key.
- Pro features live in `pro/` under the Elastic License 2.0:
  - a baseline ratchet (`--baseline`, `--update-baseline`) so the gate fails only on new drift
  - `componentMap`, `customRules` and value allow-lists in `marmo.drift.json`
  - sticky PR comment Markdown (`--comment`)
  - `--report-unused-ignores` / `"reportUnusedIgnores": true`: ignore comments that suppressed nothing are reported as `meta/unused-ignore` warnings
  - Team only: shared configs through `extends`
- `marmoui init` ends with next steps that point at `npx marmoui drift` and `npx marmoui hook install`.
- The package license is now `SEE LICENSE IN LICENSE`: MIT for everything except `pro/`. The `src/` and `pro/` directories are now published.
