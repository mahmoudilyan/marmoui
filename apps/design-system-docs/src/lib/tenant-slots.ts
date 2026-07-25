/**
 * Structured slots (ADR-0008, Q5-B): the only tenant-authored blocks that feed
 * MCP generation. Free prose never reaches the MCP; these slots do.
 * Pure module — no server deps — so it stays unit-testable.
 */

export interface TenantPageSlots {
	usageRules?: string;
	do?: string[];
	dont?: string[];
	propDefaults?: Record<string, string>;
}

const SLUG_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;

export function isValidPageSlug(slug: string): boolean {
	return (
		slug.length > 0 &&
		slug.length <= 120 &&
		SLUG_PATTERN.test(slug) &&
		slug.split('/').length <= 5
	);
}

const MAX_RULES = 4000;
const MAX_ITEM = 300;
const MAX_ITEMS = 20;
const MAX_DEFAULTS = 30;

function cleanList(v: unknown): string[] | undefined {
	if (!Array.isArray(v)) return undefined;
	const items = v
		.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
		.slice(0, MAX_ITEMS)
		.map(x => x.slice(0, MAX_ITEM));
	return items.length > 0 ? items : undefined;
}

export function sanitizeSlots(input: unknown): TenantPageSlots {
	if (typeof input !== 'object' || input === null) return {};
	const raw = input as Record<string, unknown>;
	const out: TenantPageSlots = {};

	if (typeof raw.usageRules === 'string' && raw.usageRules.trim()) {
		out.usageRules = raw.usageRules.slice(0, MAX_RULES);
	}
	const doList = cleanList(raw.do);
	if (doList) out.do = doList;
	const dontList = cleanList(raw.dont);
	if (dontList) out.dont = dontList;

	if (typeof raw.propDefaults === 'object' && raw.propDefaults !== null && !Array.isArray(raw.propDefaults)) {
		const entries = (Object.entries(raw.propDefaults as Record<string, unknown>)
			.filter(([, v]) => typeof v === 'string')
			.slice(0, MAX_DEFAULTS) as Array<[string, string]>)
			.map(([k, v]) => [k.slice(0, 60), v.slice(0, 300)] as [string, string]);
		if (entries.length > 0) out.propDefaults = Object.fromEntries(entries);
	}
	return out;
}

/** Deterministic text block served to the MCP as a component override. */
export function slotsToOverrideText(slots: TenantPageSlots): string | null {
	const parts: string[] = [];
	if (slots.usageRules) parts.push(`Usage rules: ${slots.usageRules}`);
	if (slots.do?.length) parts.push(`Do:\n${slots.do.map(d => `- ${d}`).join('\n')}`);
	if (slots.dont?.length) parts.push(`Don't:\n${slots.dont.map(d => `- ${d}`).join('\n')}`);
	if (slots.propDefaults && Object.keys(slots.propDefaults).length > 0) {
		parts.push(
			`Prop defaults:\n${Object.entries(slots.propDefaults)
				.map(([k, v]) => `- ${k}: ${v}`)
				.join('\n')}`
		);
	}
	return parts.length > 0 ? parts.join('\n') : null;
}
