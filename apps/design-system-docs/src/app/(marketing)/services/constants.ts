import { SUPPORT_EMAIL } from '../pricing/checkout-links';

/**
 * Where service requests go: a private email to the owner (no checkout on the
 * site). Requests used to open a public GitHub issue; email keeps the fact
 * that a company asked, and any repository details, private.
 */
export const SERVICE_REQUEST_EMAIL = SUPPORT_EMAIL;

/**
 * Stripe Payment Link for the $290 audit, set at build time from the
 * NEXT_PUBLIC_CHECKOUT_AUDIT repository variable. Empty or non-https values
 * fall back to the request email, so the page never links somewhere broken.
 */
export const AUDIT_CHECKOUT_URL: string = (() => {
	const raw = (process.env.NEXT_PUBLIC_CHECKOUT_AUDIT ?? '').trim();
	return raw.startsWith('https://') ? raw : '';
})();

/** mailto: link with a prefilled subject and a short body template. */
export function serviceRequestUrl(serviceName: string): string {
	const subject = encodeURIComponent(`${serviceName} request`);
	const body = encodeURIComponent(
		'Stack (framework, styling, component library):\nRepository size or link (if shareable):\nWhat you want done:\nTimeline:\n'
	);
	return `mailto:${SERVICE_REQUEST_EMAIL}?subject=${subject}&body=${body}`;
}

/**
 * The Agent Drift Audit, the lead offer. Price, timeline, bundle and refund
 * are quoted on home, /pricing and /services, so they live here once and
 * every page says the same thing.
 */
export const AUDIT = {
	id: 'agent-drift-audit',
	name: 'Agent Drift Audit',
	price: 290,
	href: '/services#agent-drift-audit',
	timeline: '3 business days',
	bundle: '1 year of Drift Gate Pro',
	refund: 'Full refund if the report has no finding you can act on.',
	schemaDescription:
		'Written report listing where agent-generated UI in a React + Tailwind app drifts from its design system, with a file reference for every finding and a ranked fix list, plus a draft DESIGN.md for the codebase. Delivered in 3 business days. Includes 1 year of Marmo Drift Gate Pro.',
} as const;

/** The one-week setup sprint, sold as the upsell when the audit shows a lot to fix. */
export const SPRINT = {
	id: 'agent-ready-sprint',
	name: 'Agent-Ready Sprint',
	price: 1500,
	href: '/services#agent-ready-sprint',
} as const;
