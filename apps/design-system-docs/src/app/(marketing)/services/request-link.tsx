'use client';

import { AUDIT, AUDIT_CHECKOUT_URL, serviceRequestUrl } from './constants';

/**
 * CTA link to the prefilled request email (mailto:). Fires a GA4 event on click;
 * `window.gtag` only exists in production (see components/analytics.tsx)
 * and its type is declared in components/buy-pro-button.tsx.
 */
export function ServiceRequestLink({
	serviceId,
	serviceName,
	price,
	location,
	className,
	children,
}: {
	serviceId: string;
	serviceName: string;
	price: number;
	location: string;
	className?: string;
	children: React.ReactNode;
}) {
	// The audit can be bought directly when its Payment Link is configured.
	const checkoutUrl = serviceId === AUDIT.id ? AUDIT_CHECKOUT_URL : '';
	const track = () => {
		window.gtag?.('event', checkoutUrl ? 'begin_checkout' : 'generate_lead', {
			currency: 'USD',
			value: price,
			service_id: serviceId,
			service_name: serviceName,
			cta_location: location,
			page_path: window.location.pathname,
		});
	};

	return (
		<a
			href={checkoutUrl || serviceRequestUrl(serviceName)}
			onClick={track}
			className={className}
		>
			{children}
		</a>
	);
}
