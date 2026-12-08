'use client';

import Link from 'next/link';
import { Button } from '@marmoui/ui';
import { MdChevronRight } from 'react-icons/md';
import { AUDIT } from '@/app/(marketing)/services/constants';
import { CopyCommand } from './code-panel';
import { SliderUI } from './before-after';

const rise = (ms: number) => ({ '--rise-delay': `${ms}ms` }) as React.CSSProperties;

/**
 * Home hero: who it is for (founders whose app an agent built), the outcome,
 * the lead offer ($290 audit) with the free scan next to it, and the effect
 * as a picture: the same Billing card without and with Marmo, overlaid in one
 * frame with a divider to drag. The code version of the story sits lower on
 * the page ("What changes in your code").
 */
export function HeroSection() {
	return (
		<section aria-labelledby="hero-title" className="relative overflow-x-clip bg-bg pb-20 pt-12 md:pb-24 md:pt-16">
			<div className="relative mx-auto max-w-7xl px-4 md:px-6">
				<div className="hero-rise max-w-4xl">
					<p className="inline-flex items-center rounded-full border border-border-secondary bg-panel px-3 py-1 text-sm font-medium text-ink">
						For founders shipping React + Tailwind apps built with AI
					</p>
					<h1
						id="hero-title"
						className="mt-6 text-balance font-heading text-4xl font-bold leading-[1.05] tracking-tight text-ink-dark sm:text-5xl lg:text-6xl"
					>
						You built it with AI. Now make it look like one product.
					</h1>
				</div>

				<div className="mt-8 grid items-start gap-10 md:mt-12 lg:grid-cols-12 lg:gap-12">
					<div className="hero-rise lg:col-span-5 lg:pt-1" style={rise(80)}>
						<p className="max-w-[52ch] text-pretty text-lg leading-relaxed text-ink">
							Claude Code, Cursor and Codex hardcode colors, make up spacing and restyle buttons screen by
							screen. Marmo finds every line that&apos;s off and gives you the fix.
						</p>

						<div className="mt-8 flex flex-col items-stretch gap-5 sm:items-start">
							<Button asChild variant="primary" size="lg" className="h-12 self-start">
								<Link href={AUDIT.href}>
									Get a ${AUDIT.price} audit
									<MdChevronRight className="size-4" aria-hidden />
								</Link>
							</Button>
							<div className="flex max-w-full flex-col items-start gap-2">
								<span className="text-sm font-medium text-ink-dark">
									Or get your free drift score{' '}
									<span className="font-normal text-ink">(local, no account)</span>
								</span>
								<CopyCommand command="npx marmoui drift" />
							</div>
						</div>

						<p className="mt-6 max-w-[52ch] border-t border-border-secondary pt-4 text-sm leading-relaxed text-ink">
							A ranked fix list and a draft DESIGN.md your agent can follow, in {AUDIT.timeline}. Fixed
							price. Includes a year of Pro. Full refund if there&apos;s nothing to act on.
						</p>
					</div>

					<div className="hero-rise min-w-0 lg:col-span-7" style={rise(160)}>
						<h2 className="sr-only">The same card, without and with Marmo</h2>
						<SliderUI markers={false} />
					</div>
				</div>
			</div>
		</section>
	);
}
