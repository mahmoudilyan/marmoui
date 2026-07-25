# Marmo UI — Product Context

## Register

Mixed, page-dependent. Marketing/docs surfaces (`/`, `/docs`, `/pricing`, `/updates`) are **brand** register. Signed-in product surfaces (`/t/<slug>` tenant design systems, `/connect`, `/account`, `/signin`, settings, page editor) are **product** register — design serves the work.

## What it is

Open-core React design system (`@marmoui/ui`) with an AI-native paid layer: a hosted MCP server feeds component knowledge, patterns, and each customer's own brand tokens to AI coding agents (Claude, Cursor, Codex) so the agent generates on-brand UI. Paying customers get a **Tenant Design System** — the Marmo docs mirrored in their tokens/logo at `/t/<slug>`, with per-page editable prose and structured usage rules that feed their MCP generation.

## Users

- **Design-system owners / frontend leads** at small-to-mid product teams: publish their design system, edit pages, set usage rules.
- **Their teammates + AI agents**: browse the tenant design system; agents consume it via MCP.
- **Anonymous developers** (top of funnel): public docs + free Core MCP.

## Product purpose

One workspace where a team's design system lives: browsable by humans, executable by agents. The docs ARE the source of truth the AI generates from — editing a page changes what agents build.

## Brand personality

Precise, craft-proud, quietly technical. The docs app itself is the flagship demo of the design system — every surface must feel like it was built with the components it documents. Semantic tokens end-to-end (`bg`, `panel`, `ink`, `primary-*`), tenant pages re-skin via CSS custom properties at runtime.

## Anti-references

- Generic SaaS admin chrome (identical card grids, hero metrics).
- Anything that breaks under tenant re-theming — hardcoded hex is a bug, not a style choice.
- Marketing gloss inside product surfaces; signed-in pages are tools.

## Strategic design principles

1. **Tenant tokens win.** Every product surface must render correctly under arbitrary tenant primary colors, fonts, radii. Use semantic token classes only.
2. **Edit-in-place.** The design system is edited where it's read — no separate CMS mental model.
3. **State is always visible.** Signed-in/out, free/pro, published/unpublished, edited/base page — the UI states it plainly; raw API errors surfacing to users is a defect.
4. **Accessibility floor**: labeled controls, keyboard-closable overlays, visible focus, 4.5:1 body contrast — including under tenant themes.

## Accessibility

WCAG AA target. Tenant-supplied brand colors are mapped through a derived scale (`tenantCssVars`) — contrast guardrails on tenant colors are a known gap (Phase 2).
