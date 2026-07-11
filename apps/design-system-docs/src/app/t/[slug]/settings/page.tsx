import { notFound } from 'next/navigation';
import { resolveAuthorizedTenant } from '@/lib/platform/tenant-auth';
import { tenantCssVars } from '@/lib/tenant-theme';
import { SiteHeader } from '@/components/site-header';
import { SettingsForm } from './settings-form';

export const dynamic = 'force-dynamic';

export default async function TenantSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = await params;
	const tenant = await resolveAuthorizedTenant(slug);
	if (!tenant) notFound();
	const cssVars = tenantCssVars(tenant.tokens);
	return (
		<div style={cssVars as React.CSSProperties} className="flex min-h-screen flex-col bg-bg">
			<SiteHeader />
			<main className="mx-auto w-full max-w-2xl flex-1 px-5 py-12">
				<h1 className="font-heading text-2xl font-bold text-ink-dark">Design system settings</h1>
				<SettingsForm
					slug={tenant.slug}
					initialName={tenant.name}
					initialScope={tenant.mcpScope}
					initialLogoUrl={tenant.logoUrl}
				/>
			</main>
		</div>
	);
}
