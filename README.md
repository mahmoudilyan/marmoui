# Marmo UI

**The AI agentic designer.** Point the agent you already use — Claude Code, Codex, Cursor, Gemini CLI — at Marmo and it builds production dashboards and apps in minutes: real components, real props, your own style. No AI slop.

**Platform, docs & pricing → [marmoui.com](https://www.marmoui.com)**

```bash
npx marmoui init     # connect your agent (free, no account)
npm i @marmoui/ui    # the component library (MIT)
```

Then just ask your agent: *"Build a billing dashboard with Marmo UI."*

<!-- TODO: demo video goes here -->

![The Marmo UI component library — data tables, charts, KPI cards, badges and more, rendered live at marmoui.com/components](.github/assets/component-gallery.png)

## How it works

- **[`@marmoui/ui`](packages/ui)** — an open-source React 19 design system (MIT, public npm). Tables, charts, forms, app shells — everything a product UI needs, light + dark from one token set.
- **The Marmo MCP** — a local knowledge server your agent starts on your machine (`npx -y marmoui@latest mcp`, stdio). Free, no account, no token. Instead of guessing from training data, the agent reads component APIs and generation rules that ship inside the `marmoui` npm package, and validates its output (`review_generated_code`) before reporting done. Wrong imports and invented props get caught and fixed before you ever see them.
- **[Claude Code plugin](tools/claude-plugin)** — `/plugin marketplace add mahmoudilyan/marmoui` → `/plugin install marmo-ui@marmoui-plugins`. Starts the local MCP and adds the `marmo-ui` skill and `/marmo-ui:*` commands (`init`, `design-md`, `marmo-build`, `override`, `prototype`) that enforce the find → generate → validate workflow.

<p align="center">
  <img src=".github/assets/connect-agent.png" alt="One command — npx marmoui init — wires Claude Code, Codex, Cursor and Gemini CLI to the Marmo MCP" width="620">
</p>

## Light and dark from one token set

Every component ships both themes off the same semantic tokens (`bg`, `panel`, `ink`, `primary-*`) — no parallel dark stylesheet, no hardcoded hex.

| Light | Dark |
| --- | --- |
| <img src=".github/assets/docs-light.png" alt="Marmo UI docs, DataTable live preview in light theme"> | <img src=".github/assets/docs-dark.png" alt="The same DataTable preview in dark theme"> |

## Manual MCP setup

`npx marmoui init` writes this for every detected client. To add it by hand:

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

Claude Code: `claude mcp add marmo-ui -- npx -y marmoui@latest mcp`

Tools: `get_knowledge_version`, `get_design_guidelines`, `list_components`, `search_components`, `get_component_info`, `review_generated_code`, `validate_component_usage`. Composition patterns are not part of the free local server; `get_pattern` is registered but answers "not available".

## What is free

Everything in this repo is free and open source: the `@marmoui/ui` components (MIT), the docs, the `marmoui` CLI with its local MCP server, and the Claude Code plugin. Nothing needs an account.

To generate in your own brand, add a [`DESIGN.md`](https://www.marmoui.com/docs/tools/design-md) (colors, type, tokens, component overrides) to your repo — run `/marmo-ui:init` or write it by hand. Agents working in the repo read it directly. Generation always happens in **your** agent with **your** LLM tokens; the code lands in your repo and you own it fully.

## Monorepo structure

```
├── apps/
│   └── design-system-docs/    # marmoui.com — docs + marketing site
├── packages/
│   ├── ui/                    # @marmoui/ui — publishable component library
│   └── cli/                   # marmoui — npx marmoui init + local MCP server
└── tools/claude-plugin/       # Claude Code plugin + marketplace
```

The MCP server runs locally from the `marmoui` npm package (`npx -y marmoui@latest mcp`). Its knowledge ships inside the package, so it updates when the package updates. Composition patterns are not included.

## Using `@marmoui/ui` directly

Works as a regular component library too — no agent required:

```tsx
import '@marmoui/ui/style.css'; // once, in your app entry
import { Button, DataTable } from '@marmoui/ui';
```

React 19 + `react-dom` are peer dependencies. Component APIs and examples: [marmoui.com/docs](https://www.marmoui.com/docs/introduction/get-started).

## Development

Node 20+, pnpm 9.

```bash
git clone git@github.com:mahmoudilyan/marmoui.git
cd marmo-ui
pnpm install
pnpm dev            # UI package + docs site (localhost:3002)
```

| Command             | Description                    |
| ------------------- | ------------------------------ |
| `pnpm dev:ui`       | Develop the UI package only    |
| `pnpm build`        | Build all packages and apps    |
| `pnpm lint`         | Run ESLint across the monorepo |
| `pnpm type-check`   | Run TypeScript type checking   |
| `pnpm changeset`    | Add a semver changeset         |

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) — workflow, Conventional Commits (enforced by husky), and semver via [Changesets](https://github.com/changesets/changesets).

## License

MIT — see [LICENSE](./LICENSE).
