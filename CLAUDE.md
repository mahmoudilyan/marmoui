# Marmo UI — Claude Code Project Memory

Auto-loaded by Claude Code for every session in this repo. Stack, layout, and the required workflow for generating UI that matches the design system.

> Non-Claude agents: [AGENTS.md](AGENTS.md) carries the same conventions.

## Stack

- **React 19**, **Next.js 16** (App Router), **TypeScript**, **Tailwind CSS 4**.
- **UI library:** [`@marmoui/ui`](packages/ui) — published to the public npm registry (MIT).
- **Icons:** user-selected library, default [`@phosphor-icons/react`](https://phosphoricons.com/). Also supported: `react-icons/md`, `lucide-react`, `@tabler/icons-react`, `@heroicons/react`, `react-icons/fi`.
- **Tables:** TanStack Table v8 (via `DataTable` from `@marmoui/ui`).
- **State:** Zustand for shared client state.
- **Tooling:** pnpm workspaces, Turborepo, Changesets (semver), husky + commitlint (Conventional Commits).

## Where things live

| What | Where |
|---|---|
| Component source | [packages/ui/src/components/](packages/ui/src/components/) |
| Component docs (MDX) | [apps/design-system-docs/content/components/](apps/design-system-docs/content/components/) |
| Generated props JSON | [apps/design-system-docs/src/data/component-props.json](apps/design-system-docs/src/data/component-props.json) |
| `marmoui` CLI (`npx marmoui init`) | [packages/cli/](packages/cli/) |
| Claude Code plugin + marketplace | [tools/claude-plugin/](tools/claude-plugin/) · [.claude-plugin/marketplace.json](.claude-plugin/marketplace.json) |

The MCP server runs locally over stdio from the `marmoui` npm package (`npx -y marmoui@latest mcp`) — free, no account, no token. Composition patterns are not part of it.

## Source of truth

The **Marmo UI MCP** is the source of truth for component APIs, props, and generation rules. It is a local stdio server started with `npx -y marmoui@latest mcp` (set up by `npx marmoui init` or the plugin); nothing is hosted and no token is needed.

Its tools: `get_knowledge_version`, `get_design_guidelines`, `list_components`, `search_components`, `get_component_info`, `review_generated_code`, `validate_component_usage`. `get_pattern` exists but returns "not available" — composition patterns are not part of the free local server.

If the MCP is not running, read the same facts from [packages/ui/src/components/](packages/ui/src/components/) and use only props you can see there.

**Never guess prop names, variants, imports, or composition shapes.** If you didn't get it from the MCP or the component source, you don't know it.

## Required workflow for UI code

When writing or editing UI built with `@marmoui/ui` (the `marmo-ui` skill auto-triggers this if the plugin is installed):

1. **Verify freshness.** `mcp__marmo-ui__get_knowledge_version` once per session.
2. **Read the rules.** `mcp__marmo-ui__get_design_guidelines` once per session.
3. **Find the right primitive.** `mcp__marmo-ui__search_components` + `mcp__marmo-ui__get_component_info` for every component you use. Do not call `get_pattern` for layouts. There is no public app-shell docs page; for full pages start with `get_component_info("AppLayout")` and read the [Layout](apps/design-system-docs/content/components/layout.mdx) and [SidebarPanel](apps/design-system-docs/content/components/sidebar-panel.mdx) component docs.
4. **Write the code.** Imports only from `@marmoui/ui` and the chosen icon library.
5. **Validate.** `mcp__marmo-ui__review_generated_code` on the final output; fix every error and warning before reporting done.

## Hard rules (never violate)

- **Imports:** only `@marmoui/ui` (components) and the chosen icon library. Never `@chakra-ui/react`, `@radix-ui/*`, or `@/components/ui/*`. Pass `iconLibrary` to `get_design_guidelines` and `review_generated_code`.
- **No namespace sub-components.** `Tabs.List`, `Dialog.Content`, `Select.Item` don't exist — use flat exports: `TabsList`, `DialogContent`, `SelectItem`.
- **`PageSection` is self-closing.** Sticky toolbar/header, not a wrapper.
- **Full pages need `SidebarProvider`.** No single `<Sidebar>` export; look up `SidebarProvider` and `SidebarPanel` with `get_component_info`.
- **No invented props.** If `get_component_info` doesn't list it, it doesn't exist.

## Contributing mechanics

- Conventional Commits enforced by the commit-msg hook (see [CONTRIBUTING.md](CONTRIBUTING.md)).
- Changes to `packages/ui` or `packages/cli` need a changeset (`pnpm changeset`).
- The pre-commit hook regenerates `component-props.json` when component source changes — stage the regenerated file.
- Component docs MDX is the MCP's knowledge source: keep `## Patterns` / `## Common Mistakes` sections accurate. Authoring rules: [apps/design-system-docs/CONTRIBUTING-MDX.md](apps/design-system-docs/CONTRIBUTING-MDX.md).

## When the design system changes

MCP knowledge ships inside the `marmoui` npm package, so it updates when the package is published — not on every merge. Merged component or MDX changes reach agents with the next `marmoui` release; `npx -y marmoui@latest mcp` picks up the newest published version. Use `get_knowledge_version` to see what the running server has. Inside this repo, component source is always the newest truth.
