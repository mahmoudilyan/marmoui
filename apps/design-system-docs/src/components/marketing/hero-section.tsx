'use client';

import Link from 'next/link';
import { Button } from '@marmoui/ui';
import { MdChevronRight } from 'react-icons/md';
import { AUDIT } from '@/app/(marketing)/services/constants';
import { CopyCommand } from './code-panel';
import { SNIPPET, SNIPPET_FILE, SNIPPET_HOOK_LINES, SNIPPET_SCAN } from './before-after/drift-examples';
import { FindingsChip, HighlightedCode, Pane } from './before-after/shared';

/**
 * Home hero: who it is for (founders whose app an agent built), the outcome,
 * the lead offer ($290 audit) with the free scan next to it, and the effect
 * right under it: the same snippet written without and with Marmo, scanned
 * for real, plus the exact hook output the agent gets in Claude Code.
 */
export function HeroSection() {
	return (
		<section aria-labelledby="hero-title" className="relative overflow-x-clip bg-bg pb-16 pt-14 md:pb-24 md:pt-20">
			<div className="relative mx-auto max-w-7xl px-4 md:px-6">
				<div className="mx-auto max-w-3xl text-center">
					<p className="inline-flex items-center gap-1.5 rounded-sm border border-border-secondary bg-panel px-2.5 py-1 text-sm font-medium text-ink">
						<span className="size-1.5 shrink-0 rounded-full bg-primary-solid" aria-hidden />
						For founders shipping React + Tailwind apps built with AI
					</p>

					<h1
						id="hero-title"
						className="mt-6 font-heading text-4xl font-bold leading-tight tracking-tight text-ink-dark sm:text-5xl md:text-6xl"
					>
						You built it with AI. Now make it look like one product.
					</h1>

					<p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink md:text-lg">
						Claude Code, Cursor and Codex hardcode colors, make up spacing and restyle buttons screen by
						screen. Marmo finds every line that&apos;s off and gives you the fix. Run the free scan
						in a minute, or get a ${AUDIT.price} audit: a ranked fix list and a draft DESIGN.md your agent
						can follow, in {AUDIT.timeline}.
					</p>

					<div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-end">
						<Button asChild variant="primary" size="lg" className="h-12">
							<Link href={AUDIT.href}>
								Get a ${AUDIT.price} audit
								<MdChevronRight className="size-4" aria-hidden />
							</Link>
						</Button>
						<div className="flex max-w-full flex-col items-center gap-1.5">
							<span className="text-sm font-semibold text-ink-dark">Or get your free drift score</span>
							<CopyCommand command="npx marmoui drift" />
						</div>
					</div>
					<p className="mt-3 text-sm text-ink-light">
						Fixed price. Includes a year of Pro. Full refund if there&apos;s nothing to act on. The free
						scan runs locally, no account.
					</p>
				</div>

				{/* The effect, right under the promise. */}
				<div className="mx-auto mt-12 max-w-5xl md:mt-16">
					<h2 className="sr-only">The same code, without and with Marmo</h2>
					<div className="grid gap-4 md:grid-cols-2 md:gap-6">
						<Pane
							side="before"
							title="Agent without Marmo"
							meta={<FindingsChip side="before" count={SNIPPET_SCAN.before} />}
						>
							<pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-ink sm:text-sm">
								<HighlightedCode side="before" code={SNIPPET.before} />
							</pre>
						</Pane>
						<Pane
							side="after"
							title="Agent with Marmo"
							meta={<FindingsChip side="after" count={SNIPPET_SCAN.after} />}
						>
							<pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-ink sm:text-sm">
								<HighlightedCode side="after" code={SNIPPET.after} />
							</pre>
						</Pane>
					</div>
					<div className="mt-4 rounded-xl border border-border-secondary bg-panel px-4 py-3 text-left">
						<p className="text-xs font-semibold text-ink-light">
							What the agent sees in Claude Code right after it writes the left side
						</p>
						<pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink-dark">
							{SNIPPET_HOOK_LINES.map((line, i) => (
								<span key={i} className={i === 0 ? 'block font-semibold' : 'block'}>
									{line}
								</span>
							))}
						</pre>
					</div>
					<p className="mt-3 text-center text-xs leading-relaxed text-ink-light">
						Real output of marmoui 0.3.0, with the snippet saved as {SNIPPET_FILE} in our test app. The
						agent fixes these lines and the file scans clean.
					</p>
				</div>
			</div>
		</section>
	);
}
