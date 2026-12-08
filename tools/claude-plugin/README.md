# Marmo Claude Plugins

Claude Code [plugin marketplace](https://docs.claude.com/en/docs/claude-code/plugin-marketplaces) for Marmo UI. The marketplace catalog lives at [`/.claude-plugin/marketplace.json`](../../.claude-plugin/marketplace.json) at the monorepo root; this folder holds the plugin source(s) it ships.

Currently one plugin: `marmo-ui`. Add more as sibling folders under `plugins/`.

## What's where

```
mahmoudilyan/marmoui/                          # this monorepo (= the marketplace repo)
├── .claude-plugin/
│   └── marketplace.json                        # marketplace catalog (lists plugins)
└── tools/claude-plugin/                        # ← you are here
    ├── README.md                                # this file
    ├── CHANGELOG.md
    └── plugins/
        └── marmo-ui/                           # the plugin
            ├── .claude-plugin/
            │   └── plugin.json                  # manifest
            ├── .mcp.json                        # local stdio MCP server (npx -y marmoui@latest mcp)
            ├── hooks/                           # welcome note + Drift Gate PostToolUse hook
            ├── skills/
            │   ├── marmo-ui/SKILL.md           # model-invoked workflow
            │   └── prototype/SKILL.md          # prototype scaffolding workflow
            └── commands/
                ├── init.md                      # /marmo-ui:init — detect/interview brand, write DESIGN.md
                ├── marmo-build.md              # explicit /marmo-ui:marmo-build slash command
                ├── override.md                  # /marmo-ui:override — local ui/ wrapper: override or add components
                ├── design-md.md                 # /marmo-ui:design-md — portable DESIGN.md generator
                └── prototype.md                 # /marmo-ui:prototype — shareable Netlify prototype
```

## Install (per developer, one time)

In Claude Code, in any repo:

```
/plugin marketplace add mahmoudilyan/marmoui
/plugin install marmo-ui@marmoui-plugins
```

The plugin starts the `marmo-ui` MCP locally over stdio:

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

It is free and needs no account and no token. The workflow skill is registered and the `/marmo-ui:*` commands become available. The first start downloads the `marmoui` package from npm, so it needs Node 18+ and a network connection once.

**No env vars, no shell config, no per-repo `.mcp.json`.**

## Verify

In any repo:

```
/plugin                       # list plugins → confirm marmo-ui is enabled
/mcp                          # confirm marmo-ui MCP is connected
```

Then ask Claude:

> Build a settings page with @marmoui/ui

The skill should auto-load and walk Claude through `get_knowledge_version` → `get_design_guidelines` → `search_components` + `get_component_info` → write code → `review_generated_code`.

Local tools: `get_knowledge_version`, `get_design_guidelines`, `list_components`, `search_components`, `get_component_info`, `review_generated_code`, `validate_component_usage`. `get_pattern` exists but returns "not available" — composition patterns are not part of the free local server.

## Update

Because the plugin uses git-SHA versioning (no `version` field in `plugin.json`), every push to this monorepo's default branch is a new version. To pull updates:

```
/plugin marketplace update marmoui-plugins
/plugin update marmo-ui@marmoui-plugins
```

Component knowledge is separate from the plugin: it ships inside the `marmoui` npm package and updates when that package is published. Because the plugin runs `marmoui@latest`, a new server start picks up the newest published knowledge. Plugin updates are only needed when the **skill, command, or `.mcp.json` itself** changes.

## Troubleshooting

- **`/mcp` shows marmo-ui as failed** — check `node --version` (18+) and that `npx -y marmoui@latest mcp` starts in a terminal. A blocked npm registry or offline machine stops the first download.
- **Tools missing** — run `/plugin` and confirm `marmo-ui` is enabled, then restart Claude Code.

## Add a second plugin later

1. Create `plugins/<new-plugin>/.claude-plugin/plugin.json`
2. Add the components (`skills/`, `commands/`, `agents/`, `.mcp.json`, `hooks/`, etc.)
3. Add an entry to `plugins` in [`/.claude-plugin/marketplace.json`](../../.claude-plugin/marketplace.json) — `source` is relative to the monorepo root, so use `./tools/claude-plugin/plugins/<new-plugin>`.
4. Push. Devs run `/plugin marketplace update marmoui-plugins && /plugin install <new-plugin>@marmoui-plugins`.

## Local development

To iterate on the plugin without going through the marketplace round-trip:

```bash
cd /path/to/some/repo
claude --plugin-dir /Users/<you>/Sites/marmo-ui/tools/claude-plugin/plugins/marmo-ui
```

Then `/reload-plugins` after each edit. See [Test your plugins locally](https://docs.claude.com/en/docs/claude-code/plugins#test-your-plugins-locally).

## Why use this monorepo as the marketplace?

Marketplaces are just git repos with a `.claude-plugin/marketplace.json` at the root. Co-locating the plugin with the design-system source it describes means:

- **Atomic commits.** A component change in `packages/ui/`, the MDX update in `apps/design-system-docs/`, and any matching tweak to the skill/command all land in one PR.
- **Single source of truth.** The skill, the CLI that runs the MCP server (`packages/cli/`), and the docs it is built from live in one repo.
- **No second repo to maintain.** One CI, one access model, one place for issues.

`/plugin marketplace add` clones once and `git pull`s incrementally on `/plugin marketplace update`.

## Related

- Local MCP server + `npx marmoui init`: [`packages/cli/`](../../packages/cli/)
- Component source of truth: [`packages/ui/`](../../packages/ui/)
- Claude Code plugin docs: <https://docs.claude.com/en/docs/claude-code/plugins>
