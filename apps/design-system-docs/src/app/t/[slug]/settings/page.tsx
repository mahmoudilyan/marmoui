import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getEntitlement } from '@/lib/entitlement';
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
	// The dev bypass (MARMO_DEV_PRO) can render this page without a session —
	// and even reports authenticated without an email — but every save resolves
	// the account by email. Show a sign-in prompt instead of a form whose saves
	// can only fail.
	const { authenticated, email } = await getEntitlement();
	const canSave = authenticated && !!email;
	return (
		<div style={cssVars as React.CSSProperties} className="flex min-h-screen flex-col bg-bg">
			<SiteHeader />
			<main className="mx-auto w-full max-w-2xl flex-1 px-5 py-12">
				<h1 className="font-heading text-2xl font-bold text-ink-dark">Design system settings</h1>
				{canSave ? (
					<SettingsForm
						slug={tenant.slug}
						initialName={tenant.name}
						initialScope={tenant.mcpScope}
						initialLogoUrl={tenant.logoUrl}
					/>
				) : (
					<div className="mt-8 rounded-lg border border-border-secondary bg-panel p-6">
						<p className="text-sm text-ink">You're not signed in.</p>
						<p className="mt-1 text-xs text-ink-light">
							Changing these settings requires your Marmo account session.
						</p>
						<Link
							href="/signin"
							className="mt-4 inline-block rounded-md bg-primary-600 px-4 py-2 text-xs font-semibold text-white"
						>
							Sign in
						</Link>
					</div>
				)}
			</main>
		</div>
	);
}
