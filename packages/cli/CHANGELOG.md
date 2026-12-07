# marmoui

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
