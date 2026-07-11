import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnedTenant } from '@/lib/platform/tenant-auth';
import { getTenantPage, saveTenantPage } from '@/lib/platform/tenant-pages';
import { isValidPageSlug, sanitizeSlots } from '@/lib/tenant-slots';
import { source } from '@/lib/source';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_CONTENT = 100_000;

type Params = { pageSlug: string[] };

function slugFrom(params: Params): string | null {
	const slug = params.pageSlug.join('/');
	if (!isValidPageSlug(slug)) return null;
	// Only pages that exist in the shared doc tree can be overridden
	// (structural split: the tree itself is not tenant-editable).
	if (!source.getPage(params.pageSlug)) return null;
	return slug;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<Params> }) {
	const auth = await requireOwnedTenant();
	if ('error' in auth) return auth.error;
	const slug = slugFrom(await ctx.params);
	if (!slug) return NextResponse.json({ error: 'Unknown page.' }, { status: 404 });
	const page = await getTenantPage(auth.tenant.id, slug);
	if (!page) return NextResponse.json({ error: 'Not edited yet.' }, { status: 404 });
	return NextResponse.json(page);
}

export async function PUT(req: NextRequest, ctx: { params: Promise<Params> }) {
	const auth = await requireOwnedTenant();
	if ('error' in auth) return auth.error;
	const slug = slugFrom(await ctx.params);
	if (!slug) return NextResponse.json({ error: 'Unknown page.' }, { status: 404 });

	let body: { content?: unknown; slots?: unknown };
	try {
		body = await req.json();
	} catch {
		return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
	}
	if (typeof body.content !== 'string' || body.content.length > MAX_CONTENT) {
		return NextResponse.json({ error: 'content must be a string ≤ 100kB.' }, { status: 400 });
	}
	const ok = await saveTenantPage(auth.tenant.id, slug, body.content, sanitizeSlots(body.slots));
	if (!ok) return NextResponse.json({ error: 'Save failed.' }, { status: 500 });
	return NextResponse.json({ ok: true });
}
