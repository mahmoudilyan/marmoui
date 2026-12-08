'use client';

import Link from 'next/link';
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
	Avatar,
	AvatarFallback,
	Badge,
	Button,
	Card,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from '@marmoui/ui';
import { MdCheck, MdChevronRight } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { cn } from '@/lib/utils';
import { PROOF_ROWS, PROOF_SCANNED_ON } from '@/app/(marketing)/drift/proof-data';
import { FOUNDING_LEFT, FOUNDING_TOTAL, LIFETIME_PRICE, PAID_PLANS } from '@/app/(marketing)/pricing/plans';
import { AUDIT, SPRINT } from '@/app/(marketing)/services/constants';
import { agentTools } from './agent-logos';
import { BeforeAfterCode, DriftedBillingScreen, PRBeforeAfter } from './before-after';
import { BILLING_FINDINGS, BILLING_SCAN, TERMINAL_LINES } from './before-after/drift-examples';
import { Chip, Marker } from './before-after/shared';
import { CodePanel, CopyCommand } from './code-panel';
import { HeroSection } from './hero-section';
import { HOME_FAQS } from './home-faqs';
import { PROBLEM_CARDS } from './marketing-examples';

export type LandingTestimonial = {
	quote: string;
	name: string;
	role: string;
};

/* ── Shared section chrome (token and scale classes only) ──
 *
 * One type scale for the whole page:
 *   H2 standard: text-3xl md:text-4xl · H2 feature: text-4xl md:text-5xl
 *   Lead: text-lg text-ink · Body: text-base/text-sm text-ink
 *   Meta: text-sm text-ink-light, one line.
 * Three kickers only (hero pill, Audit, Proof). Three bg-panel bands
 * (Problem, Audit, Who + Pricing); everything else sits on bg-bg.
 */

const h2Class = 'text-balance font-heading text-3xl font-bold leading-tight tracking-tight text-ink-dark md:text-4xl';
const h2FeatureClass =
	'text-balance font-heading text-4xl font-bold leading-[1.05] tracking-tight text-ink-dark md:text-5xl';
const leadClass = 'mt-4 max-w-[60ch] text-pretty text-lg leading-relaxed text-ink';
const linkClass = 'font-medium text-ink-primary underline-offset-4 hover:underline';

function Kicker({ children }: { children: React.ReactNode }) {
	return <p className="mb-4 text-sm font-semibold text-ink-primary">{children}</p>;
}

const SPACE = {
	dense: { top: 'pt-14 md:pt-24', bottom: 'pb-14 md:pb-24' },
	default: { top: 'pt-16 md:pt-28', bottom: 'pb-16 md:pb-28' },
	airy: { top: 'pt-20 md:pt-32', bottom: 'pb-20 md:pb-32' },
} as const;

function Section({
	id,
	labelledBy,
	tone = 'bg',
	space = 'default',
	continues = false,
	className,
	children,
}: {
	id?: string;
	labelledBy: string;
	tone?: 'bg' | 'panel';
	/** Vertical rhythm: `dense` for code-heavy sections, `airy` for proof. */
	space?: 'dense' | 'default' | 'airy';
	/**
	 * The section above has the same tone. Drop the section's own top padding
	 * and start with a hairline instead, so two same-tone sections meet at one
	 * deliberate break rather than a double gap.
	 */
	continues?: boolean;
	className?: string;
	children: React.ReactNode;
}) {
	const pad = SPACE[space];
	return (
		<section
			id={id}
			aria-labelledby={labelledBy}
			className={cn(
				'scroll-mt-20',
				!continues && pad.top,
				pad.bottom,
				tone === 'panel' ? 'border-y border-border-secondary bg-panel' : 'bg-bg',
				className
			)}
		>
			<div className="mx-auto max-w-7xl px-4 md:px-6">
				{continues ? (
					<div className="border-t border-border-secondary pt-14 md:pt-20">{children}</div>
				) : (
					children
				)}
			</div>
		</section>
	);
}

/* ── 2. The problem: the drifted card next to what's wrong with it ── */

/** PROBLEM_CARDS become the group headings; the numbers are BILLING_FINDINGS markers. */
const FINDING_GROUPS = [
	{ card: PROBLEM_CARDS[0], findings: [1, 6] },
	{ card: PROBLEM_CARDS[1], findings: [3, 4] },
	{ card: PROBLEM_CARDS[2], findings: [2, 5] },
];

function ProblemSection() {
	return (
		<Section id="see-it" labelledBy="problem-title" tone="panel">
			{/* Phones: heading, then the card, then the numbered list that refers to it.
			    lg: the card sits in the left column next to both. */}
			<div className="grid gap-10 lg:grid-cols-12 lg:gap-x-16 lg:gap-y-0">
				<div className="min-w-0 lg:col-span-7 lg:col-start-6 lg:row-start-1">
					<h2 id="problem-title" className={h2Class}>
						Your agent builds fast. It doesn&apos;t keep the design consistent.
					</h2>
					<p className={leadClass}>
						Each screen looks almost right, so you ship it. Then you notice five button styles, three grays
						and cards that never line up. You re-prompt &ldquo;make it consistent&rdquo;, and the next
						screen drifts again.
					</p>
				</div>

				<div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-span-2 lg:row-start-1">
					<div className="rounded-xl border border-border-secondary bg-bg p-6 shadow-card sm:p-10 lg:sticky lg:top-24">
						<p className="sr-only">
							A billing card with design drift: four different button styles, a hardcoded blue,
							off-scale padding, mismatched corner radii and an unstyled text field. The numbers match
							the list.
						</p>
						<div inert className="mx-auto max-w-md">
							<DriftedBillingScreen />
						</div>
						<p className="mt-8 text-sm leading-relaxed text-ink">
							Rendered live. <code className="font-mono text-ink-dark">npx marmoui drift</code> finds{' '}
							{BILLING_SCAN.findings} findings in this card ({BILLING_SCAN.errors} errors,{' '}
							{BILLING_SCAN.warnings} warnings, {BILLING_SCAN.info} info).
						</p>
					</div>
				</div>

				<div className="min-w-0 lg:col-span-7 lg:col-start-6 lg:row-start-2">
					<div className="space-y-10 lg:mt-12">
						{FINDING_GROUPS.map(({ card, findings }) => (
							<div key={card.title} className="border-t border-border-secondary pt-6">
								<h3 className="font-heading text-lg font-semibold text-ink-dark md:text-xl">{card.title}</h3>
								<p className="mt-1 text-base leading-relaxed text-ink">
									<Chip side="before">{card.before}</Chip> {card.body}
								</p>
								<ol className="mt-4 space-y-3" aria-label={`${card.title}: findings`}>
									{findings.map(n => {
										const f = BILLING_FINDINGS.find(x => x.n === n);
										if (!f) return null;
										return (
											<li key={f.n} className="flex gap-3">
												<Marker n={f.n} side="before" inline className="mt-0.5" />
												<div className="min-w-0 text-sm leading-relaxed">
													<p className="font-semibold text-ink-dark">
														<span className="sr-only">{f.n}. </span>
														{f.title}
													</p>
													<p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink">
														<Chip side="before">{f.before}</Chip>
														<span aria-hidden>→</span>
														<span className="sr-only">becomes</span>
														<Chip side="after">{f.after}</Chip>
													</p>
												</div>
											</li>
										);
									})}
								</ol>
							</div>
						))}
					</div>

					<p className="mt-12 border-t border-border-secondary pt-6 text-lg font-medium leading-relaxed text-ink-dark">
						Rules in CLAUDE.md help. Nothing checks whether the agent followed them.
					</p>
				</div>
			</div>
		</Section>
	);
}

/* ── 3. What changes in your code ── */

function CodeSection() {
	return (
		<Section labelledBy="code-title" space="dense">
			<div className="max-w-2xl">
				<h2 id="code-title" className={h2Class}>
					What changes in your code
				</h2>
				<p className={leadClass}>
					Real output from Marmo on our test app. The left side is what agents write by default. The right
					side is the same file after the agent worked through DRIFT.md.
				</p>
			</div>
			<BeforeAfterCode className="mt-10 md:mt-12" />
		</Section>
	);
}

/* ── 4. How it works: find, fix, keep (the page's one numbered sequence) ── */

const steps = [
	{
		title: 'Find',
		commands: ['npx marmoui drift'],
		body: 'Scores your repo out of 100 and lists every off-system line, grouped by file, in DRIFT.md. Free, local, about a minute.',
	},
	{
		title: 'Fix',
		commands: ['DRIFT.md'],
		body: `Hand DRIFT.md to your agent, or hand the repo to us. The $${AUDIT.price} audit gives you a ranked fix list with a file reference for every finding, plus a draft DESIGN.md, in ${AUDIT.timeline}.`,
	},
	{
		title: 'Keep',
		commands: ['npx marmoui init', 'npx marmoui hook install'],
		body: 'Gives Claude Code, Cursor, Codex, Windsurf or Gemini CLI your design rules (your DESIGN.md or @marmoui/ui) before it writes. The Claude Code hook makes it fix drift before it says done. The GitHub Action blocks new drift on pull requests.',
	},
];

const SCORE_BANDS = [
	{ range: '90–100', label: 'excellent' },
	{ range: '75–89', label: 'good' },
	{ range: '50–74', label: 'drifting' },
	{ range: 'under 50', label: 'heavy drift' },
];

function ScoreScale({ className }: { className?: string }) {
	return (
		<div className={cn('text-sm leading-relaxed text-ink', className)}>
			<p className="font-semibold text-ink-dark">Drift score, 0–100</p>
			<dl className="mt-3 divide-y divide-border-secondary">
				{SCORE_BANDS.map(b => (
					<div key={b.range} className="flex items-baseline justify-between gap-4 py-2">
						<dt className="font-mono text-ink-dark">{b.range}</dt>
						<dd>{b.label}</dd>
					</div>
				))}
			</dl>
			<Link href="/drift#score-formula" className={cn('mt-3 inline-block', linkClass)}>
				How it&apos;s calculated
			</Link>
		</div>
	);
}

/** From packages/drift-action/README.md (free setup). */
const ACTION_YAML = `# .github/workflows/drift.yml
name: Design drift
on:
  pull_request:

permissions:
  contents: read

jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: mahmoudilyan/marmo-drift-action@v1
        with:
          fail-on: error # error | warn | none`;

/** Agents `npx marmoui init` writes a config for (Codex gets a printed command). */
const SETUP_AGENTS = ['Claude Code', 'Cursor', 'Codex', 'Windsurf', 'Gemini CLI', 'VS Code'];

const TERMINAL_TONE = {
	muted: 'text-ink-light',
	error: 'text-ink-destructive',
	ok: 'text-ink-success',
	strong: 'font-semibold text-ink-dark',
} as const;

function HowItWorksSection() {
	const terminalText = TERMINAL_LINES.map(l => l.t).join('\n');
	return (
		<Section id="how-it-works" labelledBy="how-title" continues>
			<div className="max-w-2xl">
				<h2 id="how-title" className={h2Class}>
					Find it. Fix it. Keep it fixed.
				</h2>
				<p className={leadClass}>
					Do it yourself: three steps, about five minutes to set up. Same rules on your laptop, in the agent
					and in CI. Free, no account. No AI in the check, so the same code gets the same result every time.
				</p>
			</div>

			<ol className="relative mt-12 grid gap-10 md:mt-16 md:grid-cols-3 md:gap-8">
				<span
					aria-hidden
					className="pointer-events-none absolute left-4 right-4 top-4 hidden h-px bg-border-secondary md:block"
				/>
				{steps.map((step, i) => (
					<li key={step.title} className="relative flex flex-col">
						<span className="relative flex size-8 items-center justify-center rounded-full border border-border-primary bg-bg font-mono text-sm font-semibold text-ink-primary">
							{i + 1}
						</span>
						<h3 className="mt-5 font-heading text-xl font-semibold text-ink-dark">{step.title}</h3>
						<p className="mt-2 text-base leading-relaxed text-ink">{step.body}</p>
						<div className="mt-auto flex flex-wrap gap-2 pt-4">
							{step.commands.map(c => (
								<code
									key={c}
									className="rounded-md border border-border-secondary bg-panel px-2.5 py-1 font-mono text-xs text-ink-dark"
								>
									{c}
								</code>
							))}
						</div>
					</li>
				))}
			</ol>

			<div className="mt-14 rounded-xl border border-border-secondary bg-panel p-4 shadow-card sm:p-6 md:mt-16">
				<Tabs defaultValue="terminal" variant="line">
					<TabsList aria-label="What the steps look like">
						<TabsTrigger value="terminal">What step 1 prints</TabsTrigger>
						<TabsTrigger value="action">Step 3 in CI</TabsTrigger>
					</TabsList>
					<TabsContent value="terminal" className="mt-5 motion-safe:animate-in motion-safe:fade-in">
						<div className="grid gap-6 lg:grid-cols-3 lg:gap-10">
							<CodePanel
								label="terminal"
								code={terminalText}
								copy={false}
								wrap
								className="min-w-0 lg:col-span-2 [&_pre]:text-xs"
							>
								{TERMINAL_LINES.map((l, i) => (
									<span key={i} className={cn('block', l.tone ? TERMINAL_TONE[l.tone] : 'text-ink')}>
										{l.t || ' '}
									</span>
								))}
							</CodePanel>
							<div className="min-w-0 lg:pt-2">
								<ScoreScale />
								<p className="mt-6 border-t border-border-secondary pt-4 text-sm leading-relaxed text-ink">
									Real output of marmoui 0.3.0 on our messy test app (two rows of the rule table
									trimmed).
								</p>
							</div>
						</div>
					</TabsContent>
					<TabsContent value="action" className="mt-5 motion-safe:animate-in motion-safe:fade-in">
						<div className="grid gap-6 lg:grid-cols-3 lg:gap-10">
							<CodePanel
								label=".github/workflows/drift.yml"
								code={ACTION_YAML}
								className="min-w-0 lg:col-span-2 [&_pre]:text-xs"
							>
								<code>{ACTION_YAML}</code>
							</CodePanel>
							<p className="min-w-0 text-sm leading-relaxed text-ink lg:pt-2">
								One workflow file. On a pull request the Action scans only the files the PR adds or
								changes, and annotates each line. Free.
							</p>
						</div>
					</TabsContent>
				</Tabs>
			</div>

			<div className="mt-14 grid gap-8 md:mt-16 lg:grid-cols-12 lg:gap-16">
				<div className="lg:col-span-5">
					<h3 className="font-heading text-lg font-semibold text-ink-dark md:text-xl">
						Optional: tell the agent before it writes
					</h3>
					<p className="mt-2 text-base leading-relaxed text-ink">
						<code className="font-mono text-sm text-ink-dark">npx marmoui init</code> connects a free local MCP
						server to your agent. If you keep a DESIGN.md, the agent gets its rules. If you use @marmoui/ui,
						it also gets every real component and prop. The agent guesses less, and the check has less to
						catch.
					</p>
				</div>
				<div className="lg:col-span-7">
					<ul className="flex flex-wrap gap-x-6 gap-y-4" aria-label="Agents it sets up">
						{agentTools
							.filter(tool => SETUP_AGENTS.includes(tool.name))
							.map(tool => (
								<li key={tool.name} className="flex items-center gap-2 text-sm font-medium text-ink-dark">
									<span className="flex size-5 items-center justify-center [&>*]:size-5">{tool.mark}</span>
									{tool.name}
								</li>
							))}
					</ul>
					<p className="mt-4 text-sm leading-relaxed text-ink">
						The in-agent hook is Claude Code only today. Cursor and Codex use DRIFT.md, the CLI and the GitHub
						Action.
					</p>
					<p className="mt-6 border-t border-border-secondary pt-6 text-base leading-relaxed text-ink-dark">
						Lots of old drift? Pro&apos;s baseline fails only on new drift, so the app can&apos;t get worse
						while you fix the rest.{' '}
						<Link href="/pricing" className={linkClass}>
							See what Pro adds
						</Link>
					</p>
				</div>
			</div>
		</Section>
	);
}

/* ── 5. The audit: the lead offer. Terms match services/page.tsx. ── */

const auditGets = [
	'A written report of where your UI drifts, with a file reference for every finding',
	'A ranked fix list, biggest visible wins first',
	'Your drift score today and a DRIFT.md your agent can work through',
	'A draft DESIGN.md for your codebase',
	`${AUDIT.bundle[0].toUpperCase()}${AUDIT.bundle.slice(1)}, so it stays fixed`,
];

function AuditSection() {
	return (
		<Section id="audit" labelledBy="audit-title" tone="panel">
			<div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-16">
				<div className="lg:col-span-6">
					<Kicker>Audit</Kicker>
					<h2 id="audit-title" className={h2Class}>
						Rather not do it yourself? ${AUDIT.price}, {AUDIT.timeline}.
					</h2>
					<p className={leadClass}>
						Send us read access to your repo. We run the scan, check every finding by hand and send back a
						report you and your agent can work from.
					</p>
					<div className="mt-8 flex flex-col items-start gap-4">
						<Button asChild variant="primary" size="lg" className="h-12">
							<Link href={AUDIT.href}>
								Request the audit
								<MdChevronRight className="size-4" aria-hidden />
							</Link>
						</Button>
						<p className="text-sm leading-relaxed text-ink">
							Fixed price, paid at checkout, no design system needed. {AUDIT.refund}
						</p>
						<Link href={SPRINT.href} className={cn('inline-flex items-center gap-1 text-sm', linkClass)}>
							Need it fixed too? The one-week {SPRINT.name}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</div>
				</div>
				<div className="rounded-xl border border-border-secondary bg-bg p-6 shadow-card sm:p-8 lg:col-span-6">
					<h3 className="font-heading text-lg font-semibold text-ink-dark">What you get</h3>
					<ul className="mt-5 divide-y divide-border-secondary">
						{auditGets.map(item => (
							<li key={item} className="flex items-start gap-3 py-3 text-base leading-relaxed text-ink-dark">
								<span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-muted text-ink-primary">
									<MdCheck className="size-3.5" aria-hidden />
								</span>
								{item}
							</li>
						))}
					</ul>
				</div>
			</div>
		</Section>
	);
}

/* ── 6. Checks what it wrote: why not a rules file, and the PR view ── */

const differences = [
	{
		title: 'Your tokens, not a generic list',
		// marmo-drift-ignore-next-line color/tw-palette -- quoted example in the copy, not styling
		body: 'It reads the colors and spacing from your Tailwind config, @theme block or CSS variables, and names the token to use: bg-indigo-600 → bg-primary.',
	},
	{
		title: 'Your Button, not just "no raw HTML"',
		body: 'It finds the Button in your components/ui folder (shadcn-style, @marmoui/ui, Chakra or MUI) and flags a hand-written <button> next to it. Pro maps your own package.',
	},
	{
		title: 'Inside the agent loop',
		body: 'In Claude Code the hook runs after every edit, so the agent fixes drift before it says done. DRIFT.md gives Cursor and Codex the same list.',
	},
	{
		title: 'Works on a repo that already drifted',
		body: "Pro's baseline records today's findings and fails only on new ones, so the gate can go on today.",
	},
];

function ChecksSection() {
	return (
		<Section labelledBy="diff-title">
			<div className="max-w-3xl">
				<h2 id="diff-title" className={h2Class}>
					Taste skills tell the agent what good looks like. Marmo checks what it actually wrote.
				</h2>
				<p className={leadClass}>
					Already using a taste skill or CLAUDE.md rules? Keep your rules and your lint setup. A one-off
					polish pass wears off with the next agent-written screen; the check stays in your repo and catches
					it.
				</p>
			</div>

			<ul className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 md:mt-14 lg:grid-cols-4">
				{differences.map(d => (
					<li key={d.title} className="border-t border-border-primary pt-5">
						<h3 className="font-heading text-base font-semibold text-ink-dark">{d.title}</h3>
						<p className="mt-2 text-sm leading-relaxed text-ink">{d.body}</p>
					</li>
				))}
			</ul>

			<div className="mt-20 md:mt-24">
				<div className="max-w-2xl">
					<h3 className="font-heading text-2xl font-bold tracking-tight text-ink-dark md:text-3xl">
						You review the logic. Marmo checks the classes.
					</h3>
					<p className="mt-3 text-pretty text-base leading-relaxed text-ink md:text-lg">
						Without a check, someone leaves the same comments on every AI-written pull request, or nobody
						does and it ships. With the free GitHub Action, the check fails on the drift the PR adds and
						points at each line.
					</p>
				</div>
				<PRBeforeAfter className="mt-8 md:mt-10" />
			</div>
		</Section>
	);
}

/* ── 7. Proof ── */

/** SaaS starter, AI chat template, app-router demo: largest real finding counts first (all three detect tokens). */
const PROOF_PICK = [4, 0, 1];

const facts = [
	'Runs locally',
	'No LLM, no credits',
	'No account',
	'136 tests',
	'MIT engine on npm',
	'Score formula published',
];

function ProofSection() {
	const rows = PROOF_PICK.map(i => PROOF_ROWS[i]).filter(Boolean);
	return (
		<Section id="proof" labelledBy="proof-title" space="airy" continues>
			<div className="max-w-3xl">
				<Kicker>Proof</Kicker>
				<h2 id="proof-title" className={h2FeatureClass}>
					We scanned popular <span className="whitespace-nowrap">open-source</span> starters. Even they
					drift.
				</h2>
				<p className={leadClass}>
					Five well-known Next.js + Tailwind templates, pinned commits, default rules, no config. If
					templates drift, an app built screen by screen with an agent will too.
				</p>
			</div>

			<ul className="mt-14 grid gap-10 md:mt-16 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border-secondary">
				{rows.map(row => {
					const [rule, count] = parseRule(row.topRules[0] ?? '');
					return (
						<li key={row.project} className="flex flex-col md:px-8 md:first:pl-0 md:last:pr-0">
							<p className="text-sm font-semibold leading-snug text-ink-dark">{row.project}</p>
							<p className="mt-3 font-heading text-5xl font-bold tracking-tight text-ink-dark md:text-6xl">
								{(row.errors + row.warnings).toLocaleString('en-US')}
								<span className="ml-2 text-base font-medium tracking-normal text-ink">findings</span>
							</p>
							<p className="mt-4 text-sm leading-relaxed text-ink">
								{count} of them <span className="font-mono text-ink-dark">{rule}</span>
								{rule === 'color/tw-palette' ? ': palette colors where the project has color tokens.' : '.'}
							</p>
							<p className="mt-4 border-t border-border-secondary pt-3 text-sm text-ink-light">
								≈{row.lines.toLocaleString('en-US')} lines · drift score {row.score}/100 (per 1,000 lines)
							</p>
						</li>
					);
				})}
			</ul>
			<p className="mt-8 text-sm leading-relaxed text-ink">
				Errors and warnings, scanned on {PROOF_SCANNED_ON} with marmoui 0.3.0. Projects are described, not
				named.{' '}
				<Link href="/drift#proof" className={linkClass}>
					See all five and the score formula
				</Link>
			</p>

			<div className="mt-14 grid gap-8 border-t border-border-secondary pt-10 lg:grid-cols-12 lg:gap-16">
				<ul className="flex flex-wrap content-start gap-2 lg:col-span-6" aria-label="Facts">
					{facts.map(f => (
						<li key={f}>
							<Badge variant="normal" leftIcon={<MdCheck aria-hidden />}>
								{f}
							</Badge>
						</li>
					))}
				</ul>
				<p className="text-base leading-relaxed text-ink lg:col-span-6">
					We run it on our own code too: our component package scores 92 and our docs site 76. We&apos;re
					fixing it. Built in the open. Read the code before you run it:{' '}
					<a href={siteConfig.githubMainUrl} target="_blank" rel="noreferrer" className={linkClass}>
						source on GitHub
					</a>
					,{' '}
					<a href="https://www.npmjs.com/package/marmoui" target="_blank" rel="noreferrer" className={linkClass}>
						marmoui 0.3.0 on npm
					</a>
					.
				</p>
			</div>
		</Section>
	);
}

/** "color/tw-palette (377)" → ["color/tw-palette", "377"]. */
function parseRule(text: string): [string, string] {
	const m = text.match(/^(.+?) \((\d+)\)$/);
	return m ? [m[1], Number(m[2]).toLocaleString('en-US')] : [text, ''];
}

/* ── Testimonials (Sanity-driven: renders nothing when the CMS is empty) ── */

function TestimonialsSection({ testimonials }: { testimonials: LandingTestimonial[] }) {
	if (testimonials.length === 0) return null;
	return (
		<section aria-label="What people say" className="bg-bg py-16 md:py-24">
			<div className="mx-auto max-w-7xl px-4 md:px-6">
				<div className="grid gap-6 md:grid-cols-2">
					{testimonials.map(t => (
						<Card key={t.name} className="p-8">
							<p className="text-base leading-relaxed text-ink-dark">&ldquo;{t.quote}&rdquo;</p>
							<div className="mt-6 flex items-center gap-3">
								<Avatar>
									<AvatarFallback>
										{t.name
											.split(' ')
											.map(n => n[0])
											.join('')}
									</AvatarFallback>
								</Avatar>
								<div>
									<p className="font-semibold text-ink-dark">{t.name}</p>
									<p className="text-sm text-ink-light">{t.role}</p>
								</div>
							</div>
						</Card>
					))}
				</div>
			</div>
		</section>
	);
}

/* ── 8. Who it's for + pricing (prices from pricing/plans.ts and services/constants.ts) ── */

const audiences = [
	{
		title: 'Founders and solo builders',
		body: 'Your agent built the app. Get a score, a fix list, and an agent that stays on your system.',
		href: AUDIT.href,
		cta: `Get the $${AUDIT.price} audit`,
	},
	{
		title: 'Product teams',
		body: 'Your own Button, agents writing PRs, a repo that already drifts. Turn on the gate today; only new drift fails.',
		href: '/drift',
		cta: 'How Drift Gate works',
	},
	{
		title: 'Agencies',
		body: 'A different design system per client. One Team plan covers every repo in your org.',
		href: '/pricing#team',
		cta: 'See the Team plan',
	},
];

function PricingSection() {
	const pro = PAID_PLANS.find(p => p.id === 'pro');
	const team = PAID_PLANS.find(p => p.id === 'team');
	const lifetimeOpen = FOUNDING_LEFT > 0;
	const tiers = [
		{
			id: 'free',
			name: 'Free',
			price: '$0',
			body: 'Score, DRIFT.md, Claude Code hook and CI gate on built-in rules.',
			detail: 'No account, no card',
			href: '/pricing#free',
			cta: 'Free details',
			highlight: false,
		},
		{
			id: 'audit',
			name: AUDIT.name,
			price: `$${AUDIT.price}`,
			body: `We find and rank it for you in ${AUDIT.timeline}. Includes ${AUDIT.bundle}.`,
			detail: 'Fixed price, paid at checkout',
			href: AUDIT.href,
			cta: 'Audit details',
			highlight: true,
		},
		{
			id: 'lifetime',
			name: 'Founding Lifetime',
			price: `$${LIFETIME_PRICE} once`,
			body: `Pro forever on one GitHub owner. ${FOUNDING_TOTAL} seats.`,
			detail: lifetimeOpen ? `${FOUNDING_LEFT} of ${FOUNDING_TOTAL} left` : `All ${FOUNDING_TOTAL} sold`,
			href: '/pricing#lifetime',
			cta: 'Lifetime details',
			highlight: false,
		},
	];

	return (
		<Section id="pricing" labelledBy="pricing-title" tone="panel">
			<div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
				<div className="lg:col-span-6">
					<h2 id="pricing-title" className={h2Class}>
						Free to scan. ${AUDIT.price} for a ranked fix plan. ${LIFETIME_PRICE} once to keep it.
					</h2>
					<p className={leadClass}>Built for apps an AI agent wrote.</p>
				</div>

				<ul className="divide-y divide-border-secondary border-y border-border-secondary lg:col-span-6" aria-label="Who it's for">
					{audiences.map(a => (
						<li key={a.title} className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-6">
							<h3 className="font-heading text-base font-semibold text-ink-dark">{a.title}</h3>
							<Link
								href={a.href}
								className={cn('inline-flex items-center gap-1 text-sm sm:row-span-2 sm:justify-self-end', linkClass)}
							>
								{a.cta}
								<MdChevronRight className="size-4" aria-hidden />
							</Link>
							<p className="text-sm leading-relaxed text-ink sm:col-start-1">{a.body}</p>
						</li>
					))}
				</ul>
			</div>

			<ul className="mt-12 grid items-stretch gap-4 md:mt-14 md:grid-cols-3 md:gap-6">
				{tiers.map(t => (
					<li
						key={t.id}
						className={cn(
							'relative flex flex-col rounded-xl border p-6 sm:p-7',
							t.highlight
								? 'border-border-primary bg-primary-muted shadow-card'
								: 'border-border-secondary bg-bg'
						)}
					>
						<h3 className="font-heading text-lg font-semibold text-ink-dark">{t.name}</h3>
						<p className="mt-4 font-heading text-4xl font-bold tracking-tight text-ink-dark">{t.price}</p>
						<p className="mt-1 text-sm text-ink">{t.detail}</p>
						<p className="mt-5 border-t border-border-secondary pt-5 text-sm leading-relaxed text-ink">{t.body}</p>
						<Link href={t.href} className={cn('mt-auto inline-flex items-center gap-1 pt-5 text-sm', linkClass)}>
							{t.cta}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</li>
				))}
			</ul>

			<div className="mt-10 flex flex-col items-start gap-6">
				<div className="max-w-2xl space-y-2 text-sm leading-relaxed text-ink">
					{pro && team && (
						<p>
							Or Pro ${pro.monthly}/mo, Team ${team.monthly}/mo. Pro and Lifetime add your own components
							and a baseline, so only new drift fails.{' '}
							<Link href={siteConfig.pricingUrl} className={linkClass}>
								See pricing
							</Link>
						</p>
					)}
					<p>
						No design system yet? Start with{' '}
						<Link href={siteConfig.componentsUrl} className={linkClass}>
							@marmoui/ui
						</Link>
						, 70+ MIT React components your agent can read through the MCP.
					</p>
				</div>
			</div>
		</Section>
	);
}

/* ── 9. FAQ (top objections) ── */

function FaqSection() {
	return (
		<Section id="faq" labelledBy="faq-title">
			<div className="grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
				<div className="lg:sticky lg:top-24 lg:self-start">
					<h2 id="faq-title" className={h2Class}>
						What founders ask first
					</h2>
					<p className="mt-4 text-base leading-relaxed text-ink">
						Still unsure?{' '}
						<Link href={AUDIT.href} className={linkClass}>
							Request the audit
						</Link>
						. {AUDIT.refund}
					</p>
				</div>
				<Accordion type="single" collapsible defaultValue="faq-0" className="min-w-0">
					{HOME_FAQS.map((item, i) => (
						<AccordionItem key={item.q} value={`faq-${i}`} className="bg-panel">
							<AccordionTrigger className="text-left text-base font-semibold text-ink-dark">
								{item.q}
							</AccordionTrigger>
							<AccordionContent className="text-base leading-relaxed text-ink">{item.a}</AccordionContent>
						</AccordionItem>
					))}
				</Accordion>
			</div>
		</Section>
	);
}

/* ── 10. Final CTA: the page's one inverted band ── */

function FinalCta() {
	return (
		<section aria-labelledby="cta-title" className="bg-primary-solid py-20 text-primary-contrast md:py-28">
			<div className="mx-auto max-w-3xl px-4 text-center md:px-6">
				<h2
					id="cta-title"
					className="text-balance font-heading text-4xl font-bold leading-[1.05] tracking-tight text-primary-contrast md:text-5xl"
				>
					What&apos;s your app&apos;s drift score?
				</h2>
				<p className="mx-auto mt-5 max-w-[52ch] text-pretty text-lg leading-relaxed text-primary-contrast">
					One command. No account. You&apos;ll know in about a minute. If it&apos;s low, we&apos;ll make the fix
					plan for you.
				</p>
				<div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
					<CopyCommand command="npx marmoui drift" />
					<Button asChild variant="secondary" size="lg" className="h-12">
						<Link href={AUDIT.href}>
							Get a ${AUDIT.price} audit
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</Button>
				</div>
			</div>
		</section>
	);
}

export function LandingPage({ testimonials = [] }: { testimonials?: LandingTestimonial[] }) {
	return (
		<>
			<HeroSection />
			<ProblemSection />
			<CodeSection />
			<HowItWorksSection />
			<AuditSection />
			<ChecksSection />
			<ProofSection />
			<TestimonialsSection testimonials={testimonials} />
			<PricingSection />
			<FaqSection />
			<FinalCta />
		</>
	);
}
