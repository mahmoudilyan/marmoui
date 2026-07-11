import 'server-only';
import { cache } from 'react';
import { NextResponse } from 'next/server';
import { getEntitlement } from '@/lib/entitlement';
import { upsertAccount } from '@/lib/platform/entitlements';
import { getTenantBySlug, getTenantForAccount, type Tenant } from '@/lib/platform/tenants';

/** Members-only resolution (ADR-0006 access rule, unchanged by ADR-0008):
 * session account must own the tenant; everyone else sees a 404. */
export const resolveAuthorizedTenant = cache(async (slug: string): Promise<Tenant | null> => {
	const tenant = await getTenantBySlug(slug);
	if (!tenant) return null;
	if (process.env.MARMO_DEV_PRO === 'true') return tenant;
	const { authenticated, email } = await getEntitlement();
	if (!authenticated || !email) return null;
	const account = await upsertAccount(email);
	if (!account || account.id !== tenant.accountId) return null;
	return tenant;
});

/** For API routes: the signed-in Pro account's own tenant, or an error response. */
export async function requireOwnedTenant(): Promise<{ tenant: Tenant } | { error: NextResponse }> {
	const { authenticated, plan, email } = await getEntitlement();
	if (!authenticated || !email) {
		return { error: NextResponse.json({ error: 'Sign in first.' }, { status: 401 }) };
	}
	if (plan !== 'pro' && process.env.MARMO_DEV_PRO !== 'true') {
		return { error: NextResponse.json({ error: 'Pro required.' }, { status: 403 }) };
	}
	const account = await upsertAccount(email);
	if (!account) {
		return { error: NextResponse.json({ error: 'Platform not configured.' }, { status: 503 }) };
	}
	const tenant = await getTenantForAccount(account.id);
	if (!tenant) {
		return { error: NextResponse.json({ error: 'No tenant yet.' }, { status: 404 }) };
	}
	return { tenant };
}
