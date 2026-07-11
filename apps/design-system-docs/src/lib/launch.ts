/**
 * Launch-phase entitlement unlock (amends ADR-0007, decided 2026-07-11).
 *
 * Standard-SaaS posture for launch: anyone can sign up, and a signed-up
 * account gets EVERY feature (published tenant site, page editing, on-brand
 * MCP generation, patterns). Anonymous visitors keep the free surface only
 * (public docs + Core MCP). Billing (LemonSqueezy) still records real plans;
 * flip this to false to start enforcing them.
 *
 * Consumed by getPlanForAccount — the single choke point both the web
 * session (getEntitlement) and MCP token resolution flow through.
 */
export const LAUNCH_UNLOCK = process.env.MARMO_ENFORCE_BILLING === 'true' ? false : true;
