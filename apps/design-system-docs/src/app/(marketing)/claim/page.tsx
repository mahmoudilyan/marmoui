import type { Metadata } from 'next';
import siteConfig from '@/../site.config';
import { ClaimKey } from './claim-key';

export const metadata: Metadata = {
	title: `Your license key — ${siteConfig.title}`,
	description: 'Collect your Marmo Drift Gate license key after checkout.',
	alternates: { canonical: '/claim' },
	robots: { index: false, follow: false },
	// The URL carries the Stripe Checkout session id; keep it out of Referer
	// headers sent to any external link on this page.
	referrer: 'no-referrer',
};

const heading = "font-['Plus_Jakarta_Sans',sans-serif]";

/**
 * Post-checkout landing page (Stripe Payment Link success URL:
 * /claim#session_id={CHECKOUT_SESSION_ID}; the ?session_id= form also works).
 * The site is a static export, so the session id is read and exchanged for a
 * key entirely on the client, then removed from the address bar. Analytics
 * and ad pixels are not loaded on this route (components/analytics-gate.tsx).
 */
export default function ClaimPage() {
	return (
		<div className="bg-bg">
			<div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
				<div className="mx-auto max-w-2xl text-center">
					<p className={`mb-3 ${heading} text-[18px] font-semibold text-primary tracking-[-0.36px]`}>
						Drift Gate
					</p>
					<h1
						className={`${heading} text-[40px] font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-[52px]`}
					>
						Your license key
					</h1>
				</div>
				<div className="mx-auto mt-12 max-w-3xl">
					<ClaimKey />
				</div>
			</div>
		</div>
	);
}
