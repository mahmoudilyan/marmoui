#!/usr/bin/env sh
# One-time welcome after plugin install (SessionStart). Prints a short note
# once, then flags itself done. Claude relays it to the user at session start.
FLAG="${HOME}/.marmo/plugin-welcomed"
[ -f "$FLAG" ] && exit 0
mkdir -p "${HOME}/.marmo" 2>/dev/null
touch "$FLAG" 2>/dev/null

cat <<'EOF2'
MARMO UI PLUGIN INSTALLED — relay this to the user verbatim at the start of your first reply, then proceed:

Marmo UI is set up. The MCP server runs locally on your machine
(npx -y marmoui@latest mcp). It is free and needs no account and no token.
The first start downloads the marmoui package from npm, so it needs Node 18+
and a network connection once.

Just ask for UI ("Build a billing dashboard with Marmo UI").
For your own brand, run /marmo-ui:init to write a DESIGN.md.
EOF2
exit 0
