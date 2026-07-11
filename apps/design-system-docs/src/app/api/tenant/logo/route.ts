import { NextResponse, type NextRequest } from 'next/server';
import { requireOwnedTenant } from '@/lib/platform/tenant-auth';
import { updateTenantSettings } from '@/lib/platform/tenants';
import { getServiceClient } from '@/lib/platform/supabase';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TYPES: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/svg+xml': 'svg',
	'image/webp': 'webp',
};
const MAX_BYTES = 512 * 1024;

export async function POST(req: NextRequest) {
	const auth = await requireOwnedTenant();
	if ('error' in auth) return auth.error;
	const client = getServiceClient();
	if (!client) return NextResponse.json({ error: 'Platform not configured.' }, { status: 503 });

	const form = await req.formData();
	const file = form.get('file');
	if (!(file instanceof File)) {
		return NextResponse.json({ error: 'file field required.' }, { status: 400 });
	}
	const ext = TYPES[file.type];
	if (!ext) return NextResponse.json({ error: 'png, jpeg, svg or webp only.' }, { status: 400 });
	if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Max 512kB.' }, { status: 400 });

	const path = `${auth.tenant.id}.${ext}`;
	const { error } = await client.storage
		.from('tenant-logos')
		.upload(path, file, { upsert: true, contentType: file.type });
	if (error) return NextResponse.json({ error: 'Upload failed.' }, { status: 500 });

	const { data } = client.storage.from('tenant-logos').getPublicUrl(path);
	const logoUrl = data.publicUrl;
	await updateTenantSettings(auth.tenant.id, { logoUrl });
	return NextResponse.json({ logoUrl });
}
