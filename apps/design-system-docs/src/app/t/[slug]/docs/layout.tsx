import Link from 'next/link';
import { notFound } from 'next/navigation';
import { source } from '@/lib/source';
import { resolveAuthorizedTenant } from '@/lib/platform/tenant-auth';
import { tenantCssVars } from '@/lib/tenant-theme';
import { SiteHeader } from '@/components/site-header';
import { DocsSidebar } from '@/components/docs-sidebar';

export const dynamic = 'force-dynamic';

/**
 * Shared frame for the tenant docs mirror: tenant tokens on the root, the
 * same doc tree as the public docs (structural split — the tree is never
 * tenant-editable) prefixed onto /t/<slug>, and a persistent way back to
 * the tenant landing page.
 */
export default async function TenantDocsLayout({
	params,
	children,
}: {
	params: Promise<{ slug: string }>;
	children: React.ReactNode;
}) {
	const { slug } = await params;
	const tenant = await resolveAuthorizedTenant(slug);
	if (!tenant) notFound();

	const cssVars = tenantCssVars(tenant.tokens);

	return (
		<div style={cssVars as React.CSSProperties} className="flex min-h-screen flex-col bg-bg">
			<SiteHeader />
			<div className="border-b border-border-secondary bg-panel">
				<div className="mx-auto flex max-w-[1680px] items-center gap-3 px-5 py-2 sm:px-8">
					{tenant.logoUrl ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img src={tenant.logoUrl} alt="" className="h-5 w-auto" aria-hidden />
					) : null}
					<Link
						href={`/t/${tenant.slug}`}
						className="text-xs font-semibold text-ink hover:text-primary-600"
					>
						{tenant.name}
					</Link>
					<span className="text-xs text-ink-muted">/ Design system docs</span>
					<Link
						href={`/t/${tenant.slug}/settings`}
						className="ml-auto text-xs font-medium text-ink-light hover:text-ink"
					>
						Settings
					</Link>
				</div>
			</div>
			<div className="flex flex-1 gap-0">
				<DocsSidebar tree={source.pageTree} urlPrefix={`/t/${tenant.slug}`} />
				{children}
			</div>
		</div>
	);
}
