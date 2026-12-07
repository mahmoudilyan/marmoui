# Changelog

All notable changes to plugins in this marketplace are tracked here. The marketplace itself uses git-SHA versioning, so every commit on `main` is automatically a new version for installers.

## marmo-ui

### Unreleased (git-SHA)
- Drift Gate hook: a `PostToolUse` hook (`Edit|Write|MultiEdit`) runs `npx -y marmoui@latest drift --hook` on the file Claude just edited. New hard-coded colors, off-scale values or raw controls are returned to Claude (exit 2) so it fixes them before finishing; clean files stay silent. Uses the project's `marmo.drift.json` and, with a Pro license, its baseline and custom rules. If you also ran `npx marmoui hook install` in a project, remove one of the two (`npx marmoui hook uninstall`) so the scan does not run twice.
- MCP server is now local: the plugin starts `npx -y marmoui@latest mcp` over stdio. The hosted HTTP server is shut down. Removed the `marmo_mcp_token` and `mcp_url` user config; no account or token is needed.
- Composition patterns are not part of the local server; the skill and commands no longer call `get_pattern`.
- `/marmo-ui:design-md` now builds the file locally from `get_design_guidelines` + `list_components` and the project's own tokens.

### Earlier (git-SHA)
- Initial release.
- Marketplace catalog lives at [`/.claude-plugin/marketplace.json`](../../.claude-plugin/marketplace.json) at the monorepo root; install via `/plugin marketplace add mahmoudilyan/marmoui`.
- Skill: `marmo-ui` — model-invoked workflow for building UI with `@marmoui/ui`.
- Slash command: `/marmo-ui:marmo-build` — explicit invocation of the same workflow.
- Skill: `prototype` — model-invoked workflow for scaffolding a shareable prototype outside the monorepo with the comments + AI-edit overlay pre-wired.
- Slash command: `/marmo-ui:prototype` — explicit prototype scaffolding 
- MCP server: `marmo-ui` (HTTP) — auto-starts when the plugin is enabled. Configurable via `marmo_mcp_token` and `mcp_url` (default points to the Hetzner-hosted server). Token persists in `~/.claude/settings.json` after first prompt — no re-prompt on subsequent sessions. Removed root `.mcp.json` to avoid duplicate prompts; the plugin owns the server registration.
