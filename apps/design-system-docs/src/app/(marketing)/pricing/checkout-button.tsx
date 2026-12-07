'use client';

import { Button } from '@marmoui/ui';
import { checkoutHref, type CheckoutPlan } from './checkout-links';

/**
 * Checkout CTA for one Drift Gate plan. Links to the Stripe Payment Link when
 * one is configured at build time, otherwise to a `mailto:` "Request access"
 * fallback so the page is never broken.
 *
 * Fires GA4 `begin_checkout` on click, following the same pattern as the
 * services `generate_lead` event: `window.gtag` only exists in production
 * (components/analytics.tsx) and its type is declared in
 * components/buy-pro-button.tsx.
 */
export function CheckoutButton({
	plan,
	planName,
	price,
	location,
	variant = 'primary',
	className,
	children,
}: {
	plan: CheckoutPlan;
	/** Human name used in the mailto subject and the GA4 item, e.g. "Pro annual". */
	planName: string;
	price: number;
	location: string;
	variant?: 'primary' | 'secondary';
	className?: string;
	children: React.ReactNode;
}) {
	const { href, live } = checkoutHref(plan, planName);

	const track = () => {
		window.gtag?.('event', live ? 'begin_checkout' : 'generate_lead', {
			currency: 'USD',
			value: price,
			items: [{ item_id: `marmo-drift-${plan}`, item_name: `Marmo Drift Gate ${planName}`, price }],
			cta_location: location,
			page_path: window.location.pathname,
		});
	};

	return (
		<Button asChild variant={variant} size="lg" className={className}>
			<a href={href} onClick={track}>
				{live ? children : 'Request access'}
			</a>
		</Button>
	);
}
