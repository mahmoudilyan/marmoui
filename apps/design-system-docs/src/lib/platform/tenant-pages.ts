import 'server-only';
import { getServiceClient } from './supabase';
import { sanitizeSlots, type TenantPageSlots } from '@/lib/tenant-slots';

/** Tenant-edited doc pages (ADR-0008). A row exists only once a page is edited;
 * unedited pages fall through to the live shared base (auto re-sync). */

export interface TenantPage {
	slug: string;
	content: string;
	slots: TenantPageSlots;
	updatedAt: string;
}

function rowToPage(row: Record<string, unknown>): TenantPage {
	return {
		slug: row.slug as string,
		content: (row.content as string) ?? '',
		slots: sanitizeSlots(row.slots),
		updatedAt: row.updated_at as string,
	};
}

export async function getTenantPage(tenantId: string, slug: string): Promise<TenantPage | null> {
	const client = getServiceClient();
	if (!client) return null;
	const { data, error } = await client
		.from('tenant_pages')
		.select('slug, content, slots, updated_at')
		.eq('tenant_id', tenantId)
		.eq('slug', slug)
		.maybeSingle();
	if (error || !data) return null;
	return rowToPage(data);
}

export async function listTenantPages(tenantId: string): Promise<TenantPage[]> {
	const client = getServiceClient();
	if (!client) return [];
	const { data, error } = await client
		.from('tenant_pages')
		.select('slug, content, slots, updated_at')
		.eq('tenant_id', tenantId);
	if (error || !data) return [];
	return data.map(rowToPage);
}

export async function saveTenantPage(
	tenantId: string,
	slug: string,
	content: string,
	slots: TenantPageSlots
): Promise<boolean> {
	const client = getServiceClient();
	if (!client) return false;
	const { error } = await client.from('tenant_pages').upsert(
		{
			tenant_id: tenantId,
			slug,
			content,
			slots,
			updated_at: new Date().toISOString(),
		},
		{ onConflict: 'tenant_id,slug' }
	);
	if (error) console.error('[platform] tenant page save failed:', error.message);
	return !error;
}
