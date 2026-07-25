import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { MdArrowBack, MdArrowForward } from 'react-icons/md';
import { findNeighbour } from 'fumadocs-core/page-tree';
import { source } from '@/lib/source';
import { useMDXComponents } from '@/mdx-components';
import { getEntitlement } from '@/lib/entitlement';
import { resolveAuthorizedTenant } from '@/lib/platform/tenant-auth';
import { getTenantPage } from '@/lib/platform/tenant-pages';
import { TenantMarkdown } from '@/components/tenant-markdown';
import { ComponentPageHeader } from '@/components/mdx/component-page';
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
	const hasTenantProse = !!override && override.content.trim().length > 0;
	const neighbours = findNeighbour(source.pageTree, basePage.url);
	// The dev bypass (MARMO_DEV_PRO) can render this page without a session —
	// and even reports authenticated without an email — but saves resolve the
	// account by email. Only offer the editor when a save can actually succeed.
	const { authenticated, email } = await getEntitlement();
	const canEdit = authenticated && !!email;
	const prefix = `/t/${tenant.slug}`;

	return (
		<main className="flex min-w-0 flex-1 flex-col">
			<div className="bg-bg">
				<div className="mx-auto flex w-full max-w-[64rem] items-start justify-between gap-4 px-4 py-8 md:px-6">
					<div className="min-w-0">
						<ComponentPageHeader
							title={doc.title || ''}
							description={doc.description || ''}
							status={doc.status as 'stable' | 'beta' | 'alpha' | 'deprecated'}
							category={doc.category as string}
						/>
						{hasTenantProse ? (
							<p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-primary">
								Customized — this page shows your version, not the Marmo original
							</p>
						) : null}
					</div>
					<div className="flex shrink-0 items-center gap-3 pt-1">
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
			<div className="mx-auto w-full max-w-[64rem] px-4 pb-8 md:px-6">
				{hasTenantProse ? (
					<TenantMarkdown content={override!.content} />
				) : (
					<div className="docs-prose w-full flex-1 min-w-0 [&>:first-child]:mt-0">
						<MDX components={components} />
					</div>
				)}
			</div>
			{(neighbours.previous || neighbours.next) && (
				<div className="mx-auto mb-12 mt-auto grid w-full max-w-[64rem] grid-cols-2 gap-4 px-4 md:px-6">
					{neighbours.previous ? (
						<Link
							href={`${prefix}${neighbours.previous.url}`}
							className="group flex flex-col items-start gap-1 rounded-xl border border-border bg-panel/60 p-4 transition-colors hover:border-ink/30 hover:bg-panel"
						>
							<span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-light">
								<MdArrowBack className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
								Previous
							</span>
							<span className="text-sm font-medium text-ink">{neighbours.previous.name}</span>
						</Link>
					) : (
						<span />
					)}
					{neighbours.next ? (
						<Link
							href={`${prefix}${neighbours.next.url}`}
							className="group flex flex-col items-end gap-1 rounded-xl border border-border bg-panel/60 p-4 text-right transition-colors hover:border-ink/30 hover:bg-panel"
						>
							<span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-light">
								Next
								<MdArrowForward className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
							</span>
							<span className="text-sm font-medium text-ink">{neighbours.next.name}</span>
						</Link>
					) : (
						<span />
					)}
				</div>
			)}
		</main>
	);
}
