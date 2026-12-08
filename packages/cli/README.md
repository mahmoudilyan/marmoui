# marmoui

Set up Marmo UI for your AI agent, run the Marmo UI MCP server locally, and
catch design drift in your code and CI.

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

## Drift Gate: `marmoui drift`

Find design drift (hard-coded hex and `rgb()` colors, Tailwind palette
literals, arbitrary `p-[13px]` / `text-[15px]` values, literal radii, shadows
and durations, raw `<button>`/`<input>` where your project has components) and
get a 0-100 score plus an agent-readable `DRIFT.md`:

```bash
npx marmoui drift                 # table + DRIFT.md
npx marmoui drift --fail-on error # CI gate: exit 2 on errors
npx marmoui drift --json          # or --sarif drift.sarif
```

Free (MIT): runs offline with no account and no network calls. It includes
all built-in rules, token auto-detection, JSON/SARIF/DRIFT.md, and
`--fail-on`. Configure it in `marmo.drift.json`
(`{"rules": {"color/hex": "warn"}, "ignore": ["legacy/**"]}`), and silence a
single line with `// marmo-drift-ignore-next-line`.
Docs: https://www.marmoui.com/docs/tools/drift

### Claude Code hook

```bash
npx marmoui hook install          # .claude/settings.json (--global: ~/.claude/settings.json)
npx marmoui hook uninstall
```

This adds a `PostToolUse` hook (matcher `Edit|Write|MultiEdit`) that runs
`npx -y marmoui@latest drift --hook` on each file the agent edits. When the file
has drift, the findings go back to the agent (exit code 2) so it fixes them
before it finishes. Other hooks in the file are left untouched.

### Marmo Pro and Team

A license key unlocks:

- **Baseline ratchet**: `--update-baseline` records today's findings in
  `.marmo/drift-baseline.json`. `--baseline` then fails only on new drift, and
  the summary reads "N new, M baselined, K fixed since baseline". Findings are
  keyed by file, rule, value and a hash of the line, so code that moves up or
  down still matches.
- **Your rules** in `marmo.drift.json`: a `componentMap`
  (`{"button": "@acme/ui#Button"}`), `customRules`
  (`[{"id": "acme/no-legacy-card", "pattern": "<LegacyCard\\b", "message": "Use <Card>", "severity": "error"}]`)
  and value allow-lists (`{"allow": {"spacing": ["13px"], "colors": ["#0a0a0a"]}}`).
- **Sticky PR comment** Markdown: `--comment=.marmo/drift-comment.md`, used by
  the GitHub Action.
- **Unused ignore comments**: `--report-unused-ignores` (or
  `"reportUnusedIgnores": true`) reports `marmo-drift-ignore-*` comments that
  suppressed nothing as `meta/unused-ignore` warnings.
- **Team**: shared configs through `"extends": "./path/to/shared.json"`.

```bash
npx marmoui license activate MARMO-…   # stores ~/.config/marmoui/license (mode 600)
npx marmoui license status             # plan, GitHub owner, expiry, source
npx marmoui license refresh            # renew from api.marmoui.com
npx marmoui license deactivate
```

In CI, set `MARMO_LICENSE` from a secret. Keys are verified offline
(Ed25519) against the repo's GitHub owner (`GITHUB_REPOSITORY_OWNER`, or the
`origin` remote). The CLI contacts `api.marmoui.com` only when a key is within
10 days of expiry, or when you run `license refresh`. Set `MARMO_OFFLINE=1` to
skip that. With no key it never makes a network call.
Pricing: https://www.marmoui.com/pricing

## License

MIT, except `pro/`, which is under the Elastic License 2.0. See `LICENSE` and
`pro/LICENSE`.

## Requirements

Node.js 18 or newer.
