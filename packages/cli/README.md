# marmoui

Set up Marmo UI for your AI agent, and run the Marmo UI MCP server locally.

```bash
npx marmoui init
```

`init` writes a `marmo-ui` MCP server entry into each client config in the
current project, merging into existing files without touching anything else:

| Client | File |
|---|---|
| Claude Code | `.mcp.json` |
| Cursor | `.cursor/mcp.json` |
| VS Code (Copilot) | `.vscode/mcp.json` |
| Gemini CLI | `.gemini/settings.json` |
| Windsurf (with `--global`) | `~/.codeium/windsurf/mcp_config.json` |

The entry is a stdio server that each client starts on demand:

```json
{
	"mcpServers": {
		"marmo-ui": {
			"command": "npx",
			"args": ["-y", "marmoui@latest", "mcp"]
		}
	}
}
```

(VS Code uses a `servers` key, and Claude Code and VS Code also get
`"type": "stdio"`.)

For Codex, add it yourself:

```bash
codex mcp add marmo-ui -- npx -y marmoui@latest mcp
```

Then restart your agent and prompt: *"Build a billing dashboard with Marmo UI."*

## The MCP server

```bash
npx marmoui mcp
```

Starts the Marmo UI MCP server on stdio. It is bundled in this package
(`mcp/marmo-mcp.mjs` plus `mcp/knowledge.json`), runs entirely on your machine,
and needs no account or token. The server makes no network requests; `npx` contacts the npm registry to fetch the package (install `marmoui` globally to start it offline). It serves the component
knowledge for `@marmoui/ui` (props, examples, public exports), the design
guidelines, and a validator for generated code.

You normally do not run this by hand: the configs written by `init` run it for
you. stdout carries the MCP protocol; diagnostics go to stderr.

Composition patterns are not part of the local server.

## Migrating from the hosted server

The hosted server at `mcp.marmoui.com` has been retired. Run `npx marmoui init`
again in each project: any existing `marmo-ui` entry that points at the hosted
URL is replaced with the local stdio entry. For Windsurf, run
`npx marmoui init --global`. For Codex, run `codex mcp remove marmo-ui` and
then the `codex mcp add` command above.

`--token` and `MARMO_MCP_TOKEN` are no longer used and are ignored.

## Requirements

Node.js 18 or newer.
