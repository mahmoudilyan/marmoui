---
description: Build UI with @marmoui/ui following the full MCP-backed workflow. Use for explicit "build this Marmo way" requests.
---

# /marmo-ui:marmo-ui-build

Build UI using `@marmoui/ui` and the local `marmo-ui` MCP server this plugin starts (`npx -y marmoui@latest mcp`). Run the full validated workflow regardless of how simple the request looks. Works in any repo that uses `@marmoui/ui`.

## Steps

1. Call `mcp__marmo-ui__get_knowledge_version` and log the result.
2. **Ask the user which icon library they want** (default: `phosphor` / Phosphor Icons; also `material`, `lucide`, `tabler`, `heroicons`, `feather`). Then call `mcp__marmo-ui__get_design_guidelines` with that `iconLibrary`.
3. Call `mcp__marmo-ui__search_components` with relevant keywords, then `mcp__marmo-ui__get_component_info` for each component selected. Do not call `get_pattern` — composition patterns are not part of the free local server. For a full page, look up `SidebarProvider`, `SidebarPanel`, and `PageSection`.
4. Write the code. UI imports only from `@marmoui/ui`; icons only from the chosen library (use the icon name map returned by `get_design_guidelines`).
5. Call `mcp__marmo-ui__review_generated_code` on the final output with the same `iconLibrary`. Fix all errors (wrong-library icon imports are errors). Re-run until `valid: true`.
6. Return the code with a one-line note describing which components and icon library were used.

## User request

$ARGUMENTS
