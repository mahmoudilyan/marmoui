import { SUPPORT_EMAIL } from '../pricing/checkout-links';

/**
 * Where service requests go: a private email to the owner (no checkout on the
 * site). Requests used to open a public GitHub issue; email keeps the fact
 * that a company asked, and any repository details, private.
 */
export const SERVICE_REQUEST_EMAIL = SUPPORT_EMAIL;

/** mailto: link with a prefilled subject and a short body template. */
export function serviceRequestUrl(serviceName: string): string {
	const subject = encodeURIComponent(`${serviceName} request`);
	const body = encodeURIComponent(
		'Stack (framework, styling, component library):\nRepository size or link (if shareable):\nWhat you want done:\nTimeline:\n'
	);
	return `mailto:${SERVICE_REQUEST_EMAIL}?subject=${subject}&body=${body}`;
}
