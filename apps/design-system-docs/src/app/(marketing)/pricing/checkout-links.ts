/**
 * Stripe Payment Link URLs for Drift Gate plans.
 *
 * Read from NEXT_PUBLIC_* env vars at build time (the site is a static export,
 * so they are inlined into the HTML/JS). Each `process.env.NEXT_PUBLIC_…`
 * reference must stay literal for Next to inline it — do not build the names
 * dynamically.
 *
 * Anything that is not an https:// URL is treated as "not configured" and the
 * button falls back to a mailto: request, so a missing or malformed env var
 * never ships a broken (or javascript:) link.
 */

export type CheckoutPlan = 'proMonthly' | 'proAnnual' | 'teamMonthly' | 'teamAnnual' | 'lifetime';

function httpsOnly(value: string | undefined): string {
	const v = (value ?? '').trim();
	return v.startsWith('https://') ? v : '';
}

export const CHECKOUT: Record<CheckoutPlan, string> = {
	proMonthly: httpsOnly(process.env.NEXT_PUBLIC_CHECKOUT_PRO_MONTHLY),
	proAnnual: httpsOnly(process.env.NEXT_PUBLIC_CHECKOUT_PRO_ANNUAL),
	teamMonthly: httpsOnly(process.env.NEXT_PUBLIC_CHECKOUT_TEAM_MONTHLY),
	teamAnnual: httpsOnly(process.env.NEXT_PUBLIC_CHECKOUT_TEAM_ANNUAL),
	lifetime: httpsOnly(process.env.NEXT_PUBLIC_CHECKOUT_LIFETIME),
};

/** Stripe no-code customer portal login link (`https://billing.stripe.com/p/login/…`). */
export const STRIPE_PORTAL_LOGIN_URL = httpsOnly(process.env.NEXT_PUBLIC_STRIPE_PORTAL_URL);

export const SUPPORT_EMAIL = 'hello@marmoui.com';

/** `mailto:` fallback used whenever a checkout link is not configured. */
export function requestAccessMailto(planName: string): string {
	return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Marmo ${planName}`)}`;
}

/** Resolved href for a plan: the Payment Link, or the mailto fallback. */
export function checkoutHref(plan: CheckoutPlan, planName: string): { href: string; live: boolean } {
	const url = CHECKOUT[plan];
	return url ? { href: url, live: true } : { href: requestAccessMailto(planName), live: false };
}
