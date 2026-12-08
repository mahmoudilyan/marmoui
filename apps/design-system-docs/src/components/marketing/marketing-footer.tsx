import Link from 'next/link';
import Image from 'next/image';
import siteConfig from '@/../site.config';

const DRIFT_ACTION_URL = 'https://github.com/mahmoudilyan/marmo-drift-action';

const columns = [
	{
		heading: 'Product',
		links: [
			{ label: 'How it works', href: '/#how-it-works' },
			{ label: 'Drift score', href: '/drift' },
			{ label: 'Agent Drift Audit', href: '/services' },
			{ label: 'Pricing', href: siteConfig.pricingUrl },
			{ label: 'React components', href: siteConfig.componentsUrl },
			{ label: 'Updates', href: siteConfig.updatesUrl },
			{ label: 'Blog', href: '/blog' },
			{ label: 'Roadmap', href: '/docs/introduction/roadmap' },
		],
	},
	{
		heading: 'Docs',
		links: [
			{ label: 'Get started', href: siteConfig.docsUrl },
			{ label: 'Drift Gate docs', href: '/docs/tools/drift' },
			{ label: 'Connect your agent (MCP)', href: siteConfig.connectUrl },
			{ label: 'Install the agent', href: '/docs/introduction/install-agent' },
			{ label: 'DESIGN.md for AI agents', href: '/docs/tools/design-md' },
			{ label: 'Design tokens & colors', href: '/docs/foundation/colors' },
		],
	},
	{
		heading: 'Open source',
		links: [
			{ label: 'FAQ', href: '/#faq' },
			{ label: 'GitHub', href: siteConfig.githubMainUrl },
			{ label: 'Drift Gate Action', href: DRIFT_ACTION_URL },
			{ label: 'Figma library', href: siteConfig.figmaUrl },
			{ label: 'MIT license', href: `${siteConfig.githubMainUrl}/blob/main/LICENSE` },
		],
	},
];

export function MarketingFooter() {
	return (
		<footer className="border-t border-border-secondary bg-panel text-ink">
			<div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-[1.6fr_1fr_1fr_1fr] md:px-6 md:py-20">
				<div>
					<div className="mb-4 flex items-center gap-2">
						<Image src="/marmo-icon.svg" alt="" width={34} height={34} className="size-9" />
						<span className="text-lg font-bold tracking-tight text-ink-dark">Marmo</span>
					</div>
					<p className="max-w-xs text-base font-semibold leading-relaxed text-ink-dark">
						Make your AI-built app look like one product.
					</p>
					<p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-light">
						A free drift score lists every off-system line in your React + Tailwind code. The $290 audit
						ranks the fixes for you. A local MCP, a Claude Code hook and a CI check keep the agent on your
						design system.
					</p>
				</div>

				{columns.map(col => (
					<nav key={col.heading} aria-label={col.heading}>
						<p className="mb-4 text-xs font-bold uppercase tracking-wide text-ink-light">{col.heading}</p>
						<ul className="flex flex-col gap-3">
							{col.links.map(link => (
								<li key={link.label}>
									<Link href={link.href} className="text-sm text-ink transition-colors hover:text-ink-dark">
										{link.label}
									</Link>
								</li>
							))}
						</ul>
					</nav>
				))}
			</div>

			<div className="border-t border-border-secondary">
				<div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 md:px-6">
					<span className="text-sm text-ink-light">© {new Date().getFullYear()} Marmo</span>
					<div className="flex items-center gap-5">
						<a
							href={`${siteConfig.githubMainUrl}/blob/main/LICENSE`}
							target="_blank"
							rel="noreferrer"
							className="text-sm text-ink-light transition-colors hover:text-ink-dark"
						>
							License
						</a>
						<a
							href="https://x.com/marmoui"
							target="_blank"
							rel="noreferrer"
							className="text-ink-light transition-colors hover:text-ink-dark"
							aria-label="Marmo on X"
						>
							<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
								<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
							</svg>
						</a>
					</div>
				</div>
			</div>
		</footer>
	);
}
