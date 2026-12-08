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
} from '@marmoui/ui';
import { MdCheck, MdChevronRight } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { cn } from '@/lib/utils';
import { PROOF_ROWS, PROOF_SCANNED_ON } from '@/app/(marketing)/drift/proof-data';
import { FOUNDING_LEFT, FOUNDING_TOTAL, LIFETIME_PRICE, PAID_PLANS } from '@/app/(marketing)/pricing/plans';
import { AUDIT, SPRINT } from '@/app/(marketing)/services/constants';
import { agentTools } from './agent-logos';
import { BeforeAfterCode, BeforeAfterUI, PRBeforeAfter } from './before-after';
import { TERMINAL_LINES } from './before-after/drift-examples';
import { Chip } from './before-after/shared';
import { CodePanel, CopyCommand } from './code-panel';
import { HeroSection } from './hero-section';
import { HOME_FAQS } from './home-faqs';
import { PROBLEM_CARDS } from './marketing-examples';

export type LandingTestimonial = {
	quote: string;
	name: string;
	role: string;
};

/* ── Shared section chrome (token and scale classes only) ── */

function SectionHeader({
	id,
	eyebrow,
	title,
	lead,
	className,
}: {
	id: string;
	eyebrow?: string;
	title: React.ReactNode;
	lead?: React.ReactNode;
	className?: string;
}) {
	return (
		<div className={cn('mx-auto mb-10 max-w-2xl text-center md:mb-12', className)}>
			{eyebrow && <p className="mb-3 text-sm font-semibold text-ink-primary">{eyebrow}</p>}
			<h2
				id={id}
				className="font-heading text-3xl font-bold leading-tight tracking-tight text-ink-dark md:text-4xl"
			>
				{title}
			</h2>
			{lead && <p className="mt-4 text-base leading-relaxed text-ink-light md:text-lg">{lead}</p>}
		</div>
	);
}

function Section({
	id,
	labelledBy,
	tone = 'bg',
	children,
}: {
	id?: string;
	labelledBy: string;
	tone?: 'bg' | 'panel';
	children: React.ReactNode;
}) {
	return (
		<section
			id={id}
			aria-labelledby={labelledBy}
			className={cn(
				'scroll-mt-20 py-16 md:py-24',
				tone === 'panel' ? 'border-y border-border-secondary bg-panel' : 'bg-bg'
			)}
		>
			<div className="mx-auto max-w-7xl px-4 md:px-6">{children}</div>
		</section>
	);
}

/* ── 2. The problem, in the ICP's words ── */

function ProblemSection() {
	return (
		<Section labelledBy="problem-title" tone="panel">
			<SectionHeader
				id="problem-title"
				eyebrow="The problem"
				title="Your agent builds fast. It doesn't keep the design consistent."
				lead="Each screen looks almost right, so you ship it. Then you notice five button styles, three grays and cards that never line up. You re-prompt “make it consistent”, and the next screen drifts again."
			/>
			<ul className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{PROBLEM_CARDS.map(card => (
					<li key={card.title} className="rounded-xl border border-border-secondary bg-bg p-5">
						<p className="text-xs font-semibold text-ink-destructive">Before</p>
						<h3 className="mt-1 font-heading text-lg font-semibold text-ink-dark">{card.title}</h3>
						<p className="mt-2 text-sm leading-relaxed text-ink-light">
							<Chip side="before">{card.before}</Chip> {card.body}
						</p>
					</li>
				))}
			</ul>
			<p className="mt-8 text-center text-base font-medium text-ink-dark">
				Rules in CLAUDE.md help. Nothing checks whether the agent followed them.
			</p>
		</Section>
	);
}

/* ── 3. What Marmo does: find, fix, keep ── */

const pillars = [
	{
		title: 'Find',
		code: 'npx marmoui drift',
		body: 'Scores your repo out of 100 and lists every off-system line, grouped by file, in DRIFT.md. Free, local, about a minute.',
	},
	{
		title: 'Fix',
		code: 'DRIFT.md',
		body: `Hand DRIFT.md to your agent, or hand the repo to us. The $${AUDIT.price} audit gives you a ranked fix list with a file reference for every finding, plus a draft DESIGN.md, in ${AUDIT.timeline}.`,
	},
	{
		title: 'Keep',
		code: 'npx marmoui init',
		body: 'Gives Claude Code, Cursor, Codex, Windsurf or Gemini CLI your design rules (your DESIGN.md or @marmoui/ui) before it writes. The Claude Code hook makes it fix drift before it says done. The GitHub Action blocks new drift on pull requests.',
	},
];

function WhatSection() {
	return (
		<Section labelledBy="what-title">
			<SectionHeader
				id="what-title"
				eyebrow="What Marmo does"
				title="Find it. Fix it. Keep it fixed."
				lead="No AI in the check, so the same code gets the same result every time."
			/>
			<ul className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{pillars.map(p => (
					<li key={p.title} className="flex flex-col gap-3 rounded-xl border border-border-secondary bg-panel p-5">
						<h3 className="font-heading text-xl font-semibold text-ink-dark">{p.title}</h3>
						<p className="text-sm leading-relaxed text-ink-light">{p.body}</p>
						<code className="mt-auto self-start rounded-md border border-border-secondary bg-bg px-2.5 py-1 font-mono text-xs text-ink-dark">
							{p.code}
						</code>
					</li>
				))}
			</ul>
		</Section>
	);
}

/* ── 4. Before / after: the screen ── */

function ScreenSection() {
	return (
		<Section id="see-it" labelledBy="screen-title" tone="panel">
			<SectionHeader
				id="screen-title"
				eyebrow="Before and after"
				title="Same screen, before and after Marmo."
				lead="Your Settings page already uses your design system. Then the agent adds a Billing card. On the left, the card as it ships when nothing checks. On the right, the same card after Marmo. The numbers mark the same spots."
			/>
			<BeforeAfterUI />
		</Section>
	);
}

/* ── Score scale, shown next to the first score on the page ── */

const SCORE_BANDS = [
	{ range: '90–100', label: 'excellent' },
	{ range: '75–89', label: 'good' },
	{ range: '50–74', label: 'drifting' },
	{ range: 'under 50', label: 'heavy drift' },
];

function ScoreScale({ className }: { className?: string }) {
	return (
		<p className={cn('text-xs leading-relaxed text-ink-light', className)}>
			<span className="font-semibold text-ink-dark">Drift score, 0–100:</span>{' '}
			{SCORE_BANDS.map((b, i) => (
				<span key={b.range}>
					{i > 0 && ' · '}
					<span className="font-mono text-ink">{b.range}</span> {b.label}
				</span>
			))}
			.{' '}
			<Link href="/drift#score-formula" className="font-medium text-ink-primary hover:underline">
				How it&apos;s calculated
			</Link>
		</p>
	);
}

/* ── 7. How it works: the do-it-yourself path (+ the optional "tell" half) ── */

const steps = [
	{
		title: 'Scan',
		command: 'npx marmoui drift',
		body: 'Run it in any React + Tailwind repo. It finds your tokens, gives a score out of 100 and writes DRIFT.md with every finding and its fix.',
	},
	{
		title: 'Fix',
		command: 'npx marmoui init',
		body: 'Tell your agent: "fix everything in DRIFT.md using our tokens and components." Run npx marmoui init so it gets your design system before it writes next time.',
	},
	{
		title: 'Keep',
		command: 'npx marmoui hook install',
		body: 'Add the Claude Code hook and, if you use GitHub Actions, the Action. New drift is caught in the agent and blocked on the PR.',
	},
];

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

function HowItWorksSection() {
	const terminalText = TERMINAL_LINES.map(l => l.t).join('\n');
	return (
		<Section id="how-it-works" labelledBy="how-title">
			<SectionHeader
				id="how-title"
				eyebrow="How it works"
				title="Do it yourself: three steps, about five minutes to set up"
				lead="Same rules on your laptop, in the agent and in CI. Free, no account."
			/>
			<ol className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{steps.map((step, i) => (
					<li key={step.title} className="flex flex-col gap-3 rounded-xl border border-border-secondary bg-panel p-5">
						<p className="text-sm font-semibold text-ink-primary">Step {i + 1}</p>
						<h3 className="font-heading text-xl font-semibold text-ink-dark">{step.title}</h3>
						<p className="text-sm leading-relaxed text-ink-light">{step.body}</p>
						<code className="mt-auto self-start rounded-md border border-border-secondary bg-bg px-2.5 py-1 font-mono text-xs text-ink-dark">
							{step.command}
						</code>
					</li>
				))}
			</ol>

			<div className="mx-auto mt-10 grid max-w-5xl gap-4 md:gap-6 lg:grid-cols-2">
				<div className="min-w-0">
					<p className="mb-2 text-xs font-semibold text-ink-dark">What step 1 prints</p>
					<CodePanel label="terminal" code={terminalText} copy={false} wrap className="[&_pre]:text-xs">
						{TERMINAL_LINES.map((l, i) => (
							<span key={i} className={cn('block', l.tone ? TERMINAL_TONE[l.tone] : 'text-ink')}>
								{l.t || ' '}
							</span>
						))}
					</CodePanel>
					<p className="mt-2 text-xs leading-relaxed text-ink-light">
						Real output of marmoui 0.3.0 on our messy test app (two rows of the rule table trimmed).
					</p>
					<ScoreScale className="mt-2" />
				</div>
				<div className="min-w-0">
					<p className="mb-2 text-xs font-semibold text-ink-dark">Step 3 in CI: one workflow file</p>
					<CodePanel label=".github/workflows/drift.yml" code={ACTION_YAML} className="[&_pre]:text-xs">
						<code>{ACTION_YAML}</code>
					</CodePanel>
					<p className="mt-2 text-xs leading-relaxed text-ink-light">
						On a pull request the Action scans only the files the PR adds or changes, and annotates each
						line. Free.
					</p>
				</div>
			</div>

			<div className="mx-auto mt-12 max-w-4xl rounded-xl border border-border-secondary bg-panel p-6">
				<h3 className="font-heading text-lg font-semibold text-ink-dark">
					Optional: tell the agent before it writes
				</h3>
				<p className="mt-2 text-sm leading-relaxed text-ink">
					<code className="font-mono text-ink-dark">npx marmoui init</code> connects a free local MCP server
					to your agent. If you keep a DESIGN.md, the agent gets its rules. If you use @marmoui/ui, it also
					gets every real component and prop. The agent guesses less, and the check has less to catch.
				</p>
				<ul className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
					{agentTools
						.filter(tool => SETUP_AGENTS.includes(tool.name))
						.map(tool => (
							<li
								key={tool.name}
								className="flex flex-col items-center gap-2 rounded-lg border border-border-secondary bg-bg px-2 py-4 text-center"
							>
								{tool.mark}
								<span className="text-xs font-semibold text-ink-dark">{tool.name}</span>
							</li>
						))}
				</ul>
				<p className="mt-4 text-sm leading-relaxed text-ink-light">
					The in-agent hook is Claude Code only today. Cursor and Codex use DRIFT.md, the CLI and the GitHub
					Action.
				</p>
			</div>
			<p className="mx-auto mt-8 max-w-2xl text-center text-base text-ink-dark">
				Lots of old drift? Pro&apos;s baseline fails only on new drift, so the app can&apos;t get worse while
				you fix the rest.{' '}
				<Link href="/pricing" className="font-medium text-ink-primary hover:underline">
					See what Pro adds
				</Link>
			</p>
		</Section>
	);
}

const TERMINAL_TONE = {
	muted: 'text-ink-light',
	error: 'text-ink-destructive',
	ok: 'text-ink-success',
	strong: 'font-semibold text-ink-dark',
} as const;

/* ── 5. Before / after: the code, DRIFT.md and the hook (the centerpiece) ── */

function CodeSection() {
	return (
		<Section labelledBy="code-title">
			<SectionHeader
				id="code-title"
				eyebrow="One file, one run"
				title="What changes in your code"
				lead="Real output from Marmo on our test app. The left side is what agents write by default. The right side is the same file after the agent worked through DRIFT.md."
			/>
			<BeforeAfterCode />
		</Section>
	);
}

/* ── 6. The audit: the lead offer. Terms match services/page.tsx. ── */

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
			<div className="mx-auto grid max-w-5xl items-start gap-8 md:grid-cols-[1.1fr_1fr] md:gap-12">
				<div>
					<p className="mb-3 text-sm font-semibold text-ink-primary">Audit</p>
					<h2
						id="audit-title"
						className="font-heading text-3xl font-bold leading-tight tracking-tight text-ink-dark md:text-4xl"
					>
						Rather not do it yourself? ${AUDIT.price}, {AUDIT.timeline}.
					</h2>
					<p className="mt-4 text-base leading-relaxed text-ink-light md:text-lg">
						Send us read access to your repo. We run the scan, check every finding by hand and send back
						a report you and your agent can work from.
					</p>
					<div className="mt-6 flex flex-col items-start gap-3">
						<Button asChild variant="primary" size="lg">
							<Link href={AUDIT.href}>
								Request the audit
								<MdChevronRight className="size-4" aria-hidden />
							</Link>
						</Button>
						<p className="text-sm leading-relaxed text-ink-light">
							Fixed price, paid at checkout, no design system needed. {AUDIT.refund}
						</p>
						<Link
							href={SPRINT.href}
							className="inline-flex items-center gap-1 text-sm font-medium text-ink-primary hover:underline"
						>
							Need it fixed too? The one-week {SPRINT.name}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</div>
				</div>
				<div className="rounded-xl border border-border-secondary bg-bg p-6">
					<h3 className="font-heading text-lg font-semibold text-ink-dark">What you get</h3>
					<ul className="mt-4 space-y-3">
						{auditGets.map(item => (
							<li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink-dark">
								<MdCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
								{item}
							</li>
						))}
					</ul>
				</div>
			</div>
		</Section>
	);
}

/* ── 8. Why not a linter or a rules file ── */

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

function DifferenceSection() {
	return (
		<Section labelledBy="diff-title" tone="panel">
			<SectionHeader
				id="diff-title"
				eyebrow="Already using a taste skill or CLAUDE.md rules?"
				title="Taste skills tell the agent what good looks like. Marmo checks what it actually wrote."
				lead="Keep your rules and your lint setup. A one-off polish pass wears off with the next agent-written screen; the check stays in your repo and catches it."
			/>
			<ul className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2">
				{differences.map(d => (
					<li key={d.title} className="rounded-xl border border-border-secondary bg-bg p-5">
						<h3 className="font-heading text-lg font-semibold text-ink-dark">{d.title}</h3>
						<p className="mt-2 text-sm leading-relaxed text-ink-light">{d.body}</p>
					</li>
				))}
			</ul>
		</Section>
	);
}

/* ── 9. Before / after: the pull request ── */

function ReviewSection() {
	return (
		<Section labelledBy="review-title">
			<SectionHeader
				id="review-title"
				eyebrow="If you work in pull requests"
				title="You review the logic. Marmo checks the classes."
				lead="Without a check, someone leaves the same comments on every AI-written pull request, or nobody does and it ships. With the free GitHub Action, the check fails on the drift the PR adds and points at each line."
			/>
			<PRBeforeAfter />
		</Section>
	);
}

/* ── 10. Proof ── */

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
		<Section id="proof" labelledBy="proof-title" tone="panel">
			<SectionHeader
				id="proof-title"
				eyebrow="Proof"
				title="We scanned popular open-source starters. Even they drift."
				lead="Five well-known Next.js + Tailwind templates, pinned commits, default rules, no config. Hundreds of off-system values in the biggest one. The drift score is per 1,000 lines (75–89 good, 50–74 drifting), so big repos can score 79 to 99 and still carry hundreds of findings. If templates drift, an app built screen by screen with an agent will too."
			/>
			<ul className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{rows.map(row => {
					const [rule, count] = parseRule(row.topRules[0] ?? '');
					return (
						<li key={row.project} className="flex flex-col gap-3 rounded-xl border border-border-secondary bg-bg p-5">
							<p className="text-sm font-semibold leading-snug text-ink-dark">{row.project}</p>
							<p className="font-heading text-4xl font-bold text-ink-dark">
								{(row.errors + row.warnings).toLocaleString('en-US')}
								<span className="ml-2 text-base font-medium text-ink-light">findings</span>
							</p>
							<p className="text-sm leading-relaxed text-ink">
								{count} of them <span className="font-mono text-ink-dark">{rule}</span>
								{rule === 'color/tw-palette' ? ': palette colors where the project has color tokens.' : '.'}
							</p>
							<p className="mt-auto text-xs leading-relaxed text-ink-light">
								Errors and warnings · ≈{row.lines.toLocaleString('en-US')} lines · drift score {row.score}/100
							</p>
						</li>
					);
				})}
			</ul>
			<p className="mt-4 text-center text-xs text-ink-light">
				Scanned on {PROOF_SCANNED_ON} with marmoui 0.3.0. Projects are described, not named.{' '}
				<Link href="/drift#proof" className="font-medium text-ink-primary hover:underline">
					See all five and the score formula
				</Link>
			</p>

			<ul className="mx-auto mt-10 flex max-w-4xl flex-wrap justify-center gap-2" aria-label="Facts">
				{facts.map(f => (
					<li key={f}>
						<Badge variant="normal" leftIcon={<MdCheck aria-hidden />}>
							{f}
						</Badge>
					</li>
				))}
			</ul>
			<p className="mx-auto mt-6 max-w-2xl text-center text-sm leading-relaxed text-ink-light">
				We run it on our own code too: our component package scores 92 and our docs site 76. We&apos;re
				fixing it.
			</p>
			<p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-ink-light">
				Built in the open. Read the code before you run it:{' '}
				<a
					href={siteConfig.githubMainUrl}
					target="_blank"
					rel="noreferrer"
					className="font-medium text-ink-primary hover:underline"
				>
					source on GitHub
				</a>
				,{' '}
				<a
					href="https://www.npmjs.com/package/marmoui"
					target="_blank"
					rel="noreferrer"
					className="font-medium text-ink-primary hover:underline"
				>
					marmoui 0.3.0 on npm
				</a>
				.
			</p>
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

/* ── 11. Who it's for (primary first) ── */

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

function AudienceSection() {
	return (
		<Section labelledBy="who-title">
			<SectionHeader id="who-title" eyebrow="Who it's for" title="Built for apps an AI agent wrote" />
			<ul className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{audiences.map(a => (
					<li key={a.title} className="flex flex-col gap-3 rounded-xl border border-border-secondary bg-panel p-6">
						<h3 className="font-heading text-xl font-semibold text-ink-dark">{a.title}</h3>
						<p className="text-sm leading-relaxed text-ink-light">{a.body}</p>
						<Link
							href={a.href}
							className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-ink-primary hover:underline"
						>
							{a.cta}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</li>
				))}
			</ul>
			<p className="mx-auto mt-6 max-w-2xl text-center text-sm leading-relaxed text-ink-light">
				No design system yet? Start with{' '}
				<Link href={siteConfig.componentsUrl} className="font-medium text-ink-primary hover:underline">
					@marmoui/ui
				</Link>
				, 70+ MIT React components your agent can read through the MCP.
			</p>
		</Section>
	);
}

/* ── 12. Pricing teaser (prices from pricing/plans.ts and services/constants.ts) ── */

function PricingTeaser() {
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
			<SectionHeader
				id="pricing-title"
				eyebrow="Pricing"
				title={`Free to scan. $${AUDIT.price} for a ranked fix plan. $${LIFETIME_PRICE} once to keep it.`}
			/>
			<ul className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
				{tiers.map(t => (
					<li
						key={t.id}
						className={cn(
							'flex flex-col gap-2 rounded-xl border p-6',
							t.highlight ? 'border-border-primary bg-primary-muted' : 'border-border-secondary bg-bg'
						)}
					>
						<h3 className="font-heading text-xl font-semibold text-ink-dark">{t.name}</h3>
						<p className="font-heading text-3xl font-bold text-ink-dark">{t.price}</p>
						<p className="text-xs text-ink-light">{t.detail}</p>
						<p className="mt-2 text-sm leading-relaxed text-ink">{t.body}</p>
						<Link
							href={t.href}
							className="mt-auto inline-flex items-center gap-1 pt-2 text-sm font-medium text-ink-primary hover:underline"
						>
							{t.cta}
							<MdChevronRight className="size-4" aria-hidden />
						</Link>
					</li>
				))}
			</ul>
			{pro && team && (
				<p className="mx-auto mt-6 max-w-2xl text-center text-sm leading-relaxed text-ink-light">
					Or Pro ${pro.monthly}/mo, Team ${team.monthly}/mo. Pro and Lifetime add your own components and a
					baseline, so only new drift fails.
				</p>
			)}
			<div className="mt-8 flex justify-center">
				<Button asChild variant="secondary" size="lg">
					<Link href={siteConfig.pricingUrl}>See pricing</Link>
				</Button>
			</div>
		</Section>
	);
}

/* ── 13. FAQ (top objections) ── */


function FaqSection() {
	return (
		<Section id="faq" labelledBy="faq-title">
			<SectionHeader id="faq-title" eyebrow="Questions" title="What founders ask first" />
			<Accordion type="single" collapsible defaultValue="faq-0" className="mx-auto max-w-3xl">
				{HOME_FAQS.map((item, i) => (
					<AccordionItem key={item.q} value={`faq-${i}`} className="bg-panel">
						<AccordionTrigger className="text-left text-base font-semibold text-ink-dark">
							{item.q}
						</AccordionTrigger>
						<AccordionContent className="text-base leading-relaxed text-ink-light">{item.a}</AccordionContent>
					</AccordionItem>
				))}
			</Accordion>
		</Section>
	);
}

/* ── 14. Final CTA ── */

function FinalCta() {
	return (
		<Section labelledBy="cta-title" tone="panel">
			<div className="mx-auto max-w-2xl text-center">
				<h2 id="cta-title" className="font-heading text-3xl font-bold tracking-tight text-ink-dark md:text-4xl">
					What&apos;s your app&apos;s drift score?
				</h2>
				<p className="mt-4 text-base leading-relaxed text-ink-light md:text-lg">
					One command. No account. You&apos;ll know in about a minute. If it&apos;s low, we&apos;ll make the
					fix plan for you.
				</p>
				<div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
					<CopyCommand command="npx marmoui drift" />
					<Button asChild variant="primary" size="lg" className="h-12">
						<Link href={AUDIT.href}>Get a ${AUDIT.price} audit</Link>
					</Button>
				</div>
			</div>
		</Section>
	);
}

export function LandingPage({ testimonials = [] }: { testimonials?: LandingTestimonial[] }) {
	return (
		<>
			<HeroSection />
			<ProblemSection />
			<WhatSection />
			<ScreenSection />
			<CodeSection />
			<AuditSection />
			<HowItWorksSection />
			<DifferenceSection />
			<ReviewSection />
			<ProofSection />
			<TestimonialsSection testimonials={testimonials} />
			<AudienceSection />
			<PricingTeaser />
			<FaqSection />
			<FinalCta />
		</>
	);
}
