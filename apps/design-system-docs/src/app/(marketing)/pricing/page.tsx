import type { Metadata } from 'next';
import Link from 'next/link';
import { MdCheck } from 'react-icons/md';
import siteConfig from '@/../site.config';

export const metadata: Metadata = {
	title: `Pricing — ${siteConfig.title}`,
	description:
		'Everything Marmo UI offers today is free and open source. No paid plan is for sale right now; fixed-price services are listed separately.',
	alternates: { canonical: '/pricing' },
};

const included = [
	'Every React component in @marmoui/ui, MIT licensed',
	'Component docs with props, examples, and usage guidance',
	'One-command agent setup: npx marmoui init',
	'DESIGN.md support, so agents in your repo follow your brand',
	'Storybook and the Figma library',
	'Light and dark mode from the same tokens',
	'Unlimited projects, commercial use',
];

const contactUrl = `${siteConfig.githubMainUrl}/issues`;

export default function PricingPage() {
	return (
		<div className="bg-bg">
			<div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
				{/* Head */}
				<div className="mx-auto max-w-2xl text-center">
					<p className="mb-3 font-['Plus_Jakarta_Sans',sans-serif] text-[18px] font-semibold text-primary tracking-[-0.36px]">
						Pricing
					</p>
					<h1 className="font-['Plus_Jakarta_Sans',sans-serif] text-[44px] font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-[52px]">
						Free and open source
					</h1>
					<p className="mt-5 text-[18px] leading-[1.5] text-ink-light">
						Everything listed here is free right now. There is nothing to buy and no account to
						create.
					</p>
				</div>

				{/* Free card */}
				<div className="mx-auto mt-14 max-w-xl">
					<div className="rounded-[16px] border border-[#f1e4f2] bg-white p-4">
						<div className="flex h-full flex-col gap-5 rounded-[8px] border border-[#e6d5e7] bg-white p-6 shadow-[0_1px_1.5px_rgba(0,0,0,0.05)]">
							<div className="flex flex-col gap-1">
								<h2 className="font-['Plus_Jakarta_Sans',sans-serif] text-[28px] font-semibold text-ink-dark tracking-[-0.84px]">
									Free
								</h2>
								<p className="text-[15px] text-ink-light">Open-source components and docs</p>
							</div>
							<p className="font-['Plus_Jakarta_Sans',sans-serif] text-[40px] font-semibold text-ink-dark tracking-[-1.2px]">
								$0
							</p>
							<Link
								href={siteConfig.docsUrl}
								className="inline-flex h-12 w-full items-center justify-center rounded-[6px] bg-[#141422] text-[16px] font-semibold text-white transition-opacity hover:opacity-90"
							>
								Start building
							</Link>
							<ul className="space-y-2.5">
								{included.map(f => (
									<li key={f} className="flex items-start gap-2.5 text-[14px] leading-[1.45] text-ink-dark">
										<MdCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
										{f}
									</li>
								))}
							</ul>
						</div>
					</div>
				</div>

				{/* Services */}
				<div className="mx-auto mt-14 max-w-2xl rounded-[12px] border border-border-secondary bg-white px-8 py-10 text-center">
					<h2 className="font-['Plus_Jakarta_Sans',sans-serif] text-[24px] font-bold text-ink-dark tracking-[-0.72px]">
						Fixed-price services
					</h2>
					<p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-light">
						If your AI coding agent produces off-brand UI, there are two fixed-price services: an
						Agent Drift Audit for $290 and a one-week Agent-Ready Sprint. Both work with your
						existing design system.
					</p>
					<div className="mt-6 flex flex-wrap items-center justify-center gap-3">
						<Link
							href="/services"
							className="inline-flex h-11 items-center rounded-[6px] border border-border-secondary bg-white px-5 text-[15px] font-medium text-ink transition-colors hover:bg-panel"
						>
							See services
						</Link>
					</div>
				</div>

				{/* Paid status */}
				<div className="mx-auto mt-14 max-w-2xl rounded-[12px] border border-border-secondary bg-panel px-8 py-10 text-center">
					<h2 className="font-['Plus_Jakarta_Sans',sans-serif] text-[24px] font-bold text-ink-dark tracking-[-0.72px]">
						Paid plans are being reworked
					</h2>
					<p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-light">
						No paid plan is for sale at the moment, and accounts and sign-in are switched off. If you
						have a question, or want to tell us what you would pay for, open an issue on GitHub.
					</p>
					<div className="mt-6 flex flex-wrap items-center justify-center gap-3">
						<a
							href={contactUrl}
							target="_blank"
							rel="noreferrer"
							className="inline-flex h-11 items-center rounded-[6px] border border-border-secondary bg-white px-5 text-[15px] font-medium text-ink transition-colors hover:bg-panel"
						>
							Open a GitHub issue
						</a>
					</div>
				</div>
			</div>
		</div>
	);
}
