'use client';

import Link from 'next/link';
import Image from 'next/image';
import siteConfig from '@/../site.config';
import { cn } from '@/lib/utils';
import { Button, Drawer, DrawerContent, DrawerClose, DrawerTitle, DrawerTrigger } from '@marmoui/ui';
import { MdChevronRight, MdClose, MdMenu } from 'react-icons/md';
import { AUDIT } from '@/app/(marketing)/services/constants';

const navLinks = [
	{ label: 'How it works', href: '/#how-it-works' },
	{ label: 'Drift score', href: '/drift' },
	{ label: 'Audit', href: '/services' },
	{ label: 'Pricing', href: siteConfig.pricingUrl },
	{ label: 'Components', href: siteConfig.componentsUrl },
	{ label: 'Docs', href: siteConfig.docsUrl },
];

/** The one button: the lead offer. The free scan lives in each page's hero. */
const CTA = { label: `Get a $${AUDIT.price} audit`, href: AUDIT.href };

export function MarketingHeader({ className }: { className?: string }) {
	return (
		<header
			className={cn('sticky top-0 z-50 border-b border-border-secondary bg-panel/95 backdrop-blur-sm', className)}
		>
			<div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
				<Link href="/" className="flex shrink-0 items-center gap-1.5" aria-label="Marmo home">
					<Image src="/marmo-icon.svg" alt="" width={40} height={40} className="size-10" priority />
					<span className="text-lg font-bold tracking-tight text-ink-dark">Marmo</span>
				</Link>

				<nav aria-label="Main" className="flex items-center gap-5">
					{navLinks.map(link => (
						<Link
							key={link.href}
							href={link.href}
							className="hidden text-base font-medium text-ink transition-colors hover:text-ink-dark lg:inline-flex"
						>
							{link.label}
						</Link>
					))}
					<Button asChild variant="primary" size="lg" className="hidden sm:inline-flex">
						<Link href={CTA.href}>
							{CTA.label}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</Button>

					<Drawer direction="right">
						<DrawerTrigger asChild>
							<Button variant="ghost" size="lg" aria-label="Open menu" className="size-11 px-0 lg:hidden">
								<MdMenu className="size-6" aria-hidden />
							</Button>
						</DrawerTrigger>
						<DrawerContent className="inset-y-0 right-0 left-auto mt-0 h-full w-72 rounded-none border-l">
							<div className="flex items-center justify-between border-b border-border-secondary p-4">
								<DrawerTitle className="text-base font-bold text-ink-dark">Menu</DrawerTitle>
								<DrawerClose asChild>
									<Button variant="ghost" size="md" aria-label="Close menu" className="size-9 px-0">
										<MdClose className="size-5" aria-hidden />
									</Button>
								</DrawerClose>
							</div>
							<nav aria-label="Mobile" className="flex flex-col gap-1 p-4">
								{navLinks.map(link => (
									<DrawerClose asChild key={link.href}>
										<Link
											href={link.href}
											className="rounded-sm px-3 py-3 text-base font-medium text-ink hover:bg-bg hover:text-ink-dark"
										>
											{link.label}
										</Link>
									</DrawerClose>
								))}
								<DrawerClose asChild>
									<Button asChild variant="primary" size="lg" className="mt-2 w-full">
										<Link href={CTA.href}>{CTA.label}</Link>
									</Button>
								</DrawerClose>
							</nav>
						</DrawerContent>
					</Drawer>
				</nav>
			</div>
		</header>
	);
}
