import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { source } from '@/lib/source';
import { useMDXComponents } from '@/mdx-components';
import { getEntitlement } from '@/lib/entitlement';
import { resolveAuthorizedTenant } from '@/lib/platform/tenant-auth';
import { getTenantPage } from '@/lib/platform/tenant-pages';
import { tenantCssVars } from '@/lib/tenant-theme';
import { TenantMarkdown } from '@/components/tenant-markdown';
import { ComponentPageHeader } from '@/components/mdx/component-page';
import { SiteHeader } from '@/components/site-header';
import { TenantPageEditor } from './editor';

export const dynamic = 'force-dynamic';

type Params = { slug: string; docsSlug?: string[] };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
	const { slug } = await params;
	return { title: `${slug} — Design system`, robots: { index: false, follow: false } };
}

export default async function TenantDocPage({ params }: { params: Promise<Params> }) {
	const { slug, docsSlug } = await params;
	const tenant = await resolveAuthorizedTenant(slug);
	if (!tenant) notFound();

	const basePage = source.getPage(docsSlug);
	if (!basePage) notFound();

	const pageSlug = (docsSlug ?? []).join('/');
	const override = pageSlug ? await getTenantPage(tenant.id, pageSlug) : null;

	const doc = basePage.data as any;
	const MDX = doc.body as any;
	const components = useMDXComponents({});
	const cssVars = tenantCssVars(tenant.tokens);
	const hasTenantProse = !!override && override.content.trim().length > 0;
	// The dev bypass (MARMO_DEV_PRO) can render this page without a session —
	// and even reports authenticated without an email — but saves resolve the
	// account by email. Only offer the editor when a save can actually succeed.
	const { authenticated, email } = await getEntitlement();
	const canEdit = authenticated && !!email;

	return (
		<div style={cssVars as React.CSSProperties} className="flex min-h-screen flex-col bg-bg">
			<SiteHeader />
			<main className="flex-1">
				<div className="bg-bg">
					<div className="mx-auto flex max-w-[64rem] items-start justify-between py-8">
						<ComponentPageHeader
							title={doc.title || ''}
							description={doc.description || ''}
							status={doc.status as 'stable' | 'beta' | 'alpha' | 'deprecated'}
							category={doc.category as string}
						/>
						<div className="flex items-center gap-3">
							<Link
								href={`/t/${tenant.slug}`}
								className="text-xs font-medium text-ink-light hover:text-ink"
							>
								← {tenant.name}
							</Link>
							{canEdit ? (
								<TenantPageEditor
									pageSlug={pageSlug}
									initialContent={override?.content ?? null}
									initialSlots={override?.slots ?? {}}
								/>
							) : (
								<Link
									href="/signin"
									className="rounded-md border border-border-secondary bg-panel px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/30"
								>
									Sign in to edit
								</Link>
							)}
						</div>
					</div>
				</div>
				<div className="mx-auto w-full max-w-[64rem] px-4 py-8 md:px-6 lg:py-12">
					{hasTenantProse ? (
						<TenantMarkdown content={override!.content} />
					) : (
						<div className="docs-prose w-full flex-1 min-w-0 [&>:first-child]:mt-0">
							<MDX components={components} />
						</div>
					)}
				</div>
			</main>
		</div>
	);
}
