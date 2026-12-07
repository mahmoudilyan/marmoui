---
description: Generate a portable DESIGN.md (brand color, type, tokens, component inventory) at the project root so any AI agent can generate on-brand UI.
---

# /marmo-ui:design-md

Generate a portable `DESIGN.md` for this project from the local `marmo-ui` MCP server and the project's own tokens. The file captures brand color, typography, tokens, and the component inventory in one agent-readable brief, so **any** agent (Claude, Cursor, Codex) can generate on-brand UI from the file alone.

Everything here runs locally. There is no account, no token, and nothing is uploaded.

## Steps

1. If a `DESIGN.md` already exists at the project root, read it and ask before replacing it.
2. Call `mcp__marmo-ui__get_design_guidelines` for the default tokens and generation rules, and `mcp__marmo-ui__list_components` for the component inventory.
3. Detect the project's own overrides the same way `/marmo-ui:init` does (CSS custom properties, Tailwind config, fonts). Where the project defines nothing, use the Marmo defaults from step 2.
4. Write `DESIGN.md` at the project root using the schema documented in `/marmo-ui:init` (YAML frontmatter with tokens, prose body with usage rules), and add a component inventory section listing the components returned in step 2.
5. Treat `DESIGN.md` as the source of truth for all subsequent UI generation in this session.
6. Report the path written, the brand name and primary color, and the number of components captured.

## Notes

- Only list tokens and components you got from the MCP or found in the project. Do not invent values.
- No brand decisions yet? Use `/marmo-ui:init` instead — it interviews for the basics and writes a starter `DESIGN.md`.

## User request

$ARGUMENTS
