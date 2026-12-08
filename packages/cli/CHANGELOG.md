# marmoui

## 0.3.0

### Minor Changes

- d84b03e: Add Drift Gate. The new `marmoui drift` command scans a project for design drift: hard-coded colors, Tailwind palette literals, arbitrary spacing, type, radius, shadow and duration values, and raw controls where the project has components. It prints a 0-100 score and writes an agent-readable `DRIFT.md`, plus `--json` and `--sarif` output. `--fail-on error|warn` gates CI. The free engine is MIT, runs offline and makes no network calls.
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

## 0.2.0

### Minor Changes

- ede7c23: Ship the Marmo UI MCP server inside the CLI and run it locally.
  - New `marmoui mcp` command starts the bundled MCP server on stdio. It runs
    on your machine and needs no account or token. The server makes no network requests (npx still
    contacts the npm registry to fetch the package).
  - `marmoui init` now writes a local stdio entry (`npx -y marmoui@latest mcp`)
    for Claude Code, Cursor, VS Code, Gemini CLI and Windsurf instead of the
    hosted URL. An existing `marmo-ui` entry that points at the hosted server is
    replaced.
  - The hosted server at `mcp.marmoui.com` is retired. `--token` and
    `MARMO_MCP_TOKEN` are no longer used and are ignored.

## 0.1.0

### Minor Changes

- Initial release. `npx marmoui init` writes the Marmo UI MCP server entry
  into every detected client config — Claude Code (`.mcp.json`), Cursor
  (`.cursor/mcp.json`), VS Code (`.vscode/mcp.json`), Gemini CLI
  (`.gemini/settings.json`) — merging into existing files without touching
  anything else. `--global` adds user-level configs (Windsurf); `--token`
  wires a Pro bearer token.
