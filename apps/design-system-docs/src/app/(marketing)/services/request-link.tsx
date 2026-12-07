'use client';

import { serviceRequestUrl } from './constants';

/**
 * CTA link to the prefilled request issue. Fires a GA4 event on click;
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
	const track = () => {
		window.gtag?.('event', 'generate_lead', {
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
			href={serviceRequestUrl(serviceName)}
			target="_blank"
			rel="noreferrer"
			onClick={track}
			className={className}
		>
			{children}
		</a>
	);
}
