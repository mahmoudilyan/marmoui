'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Routes where analytics and ad pixels must never load.
 *
 * /claim carries the Stripe Checkout session id (a bearer credential for the
 * license key) and renders the key itself. GA4, the Meta and Reddit pixels and
 * the affiliate script all read location.href directly, so `referrer` policies
 * do not help: the scripts must simply not run there.
 */
const EXCLUDED_PREFIXES = ['/claim'];

export function isAnalyticsExcluded(pathname: string | null): boolean {
	if (!pathname) return false;
	return EXCLUDED_PREFIXES.some(p => pathname === p || pathname.startsWith(`${p}/`));
}

/** Renders its children (the analytics scripts) everywhere except the excluded routes. */
export function AnalyticsGate({ children }: { children: ReactNode }) {
	const pathname = usePathname();
	if (isAnalyticsExcluded(pathname)) return null;
	return <>{children}</>;
}
