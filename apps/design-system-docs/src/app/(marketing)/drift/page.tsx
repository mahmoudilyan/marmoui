import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Button } from '@marmoui/ui';
import { MdCheck, MdRemove } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { CodePanel, CopyCommand } from '@/components/marketing/code-panel';
import { SUPPORT_EMAIL } from '../pricing/checkout-links';
import { LIFETIME_PRICE, PAID_PLANS } from '../pricing/plans';
import { EXAMPLE_PR_COMMENT } from './example-pr-comment';
import { PROOF_ROWS, PROOF_SCANNED_ON } from './proof-data';

const SITE_URL = 'https://www.marmoui.com';
const PAGE_URL = `${SITE_URL}/drift`;
const DOCS_URL = '/docs/tools/drift';

const title = `Drift Gate — enforce your design system on every AI-written PR | ${siteConfig.title}`;
const description =
	'Marmo Drift Gate finds hardcoded colors, off-scale spacing and raw elements in any React/Tailwind repo, then blocks new drift in CI and inside your agent. No LLM. No account. Run npx marmoui drift.';

export const metadata: Metadata = {
	title: { absolute: title },
	description,
	alternates: { canonical: '/drift' },
	openGraph: {
		type: 'website',
		url: PAGE_URL,
		siteName: siteConfig.title,
		title,
		description,
	},
	twitter: { card: 'summary', title, description },
};

const heading = "font-['Plus_Jakarta_Sans',sans-serif]";

/** Date the comparison table was last checked against the linked sources. */
const CHECKED_ON = '2026-12-07';

const steps = [
	{
		title: 'Scan',
		body: 'Run npx marmoui drift in any React/Tailwind repo. It reads your tokens from tailwind.config, Tailwind v4 @theme or CSS variables, scores the repo and lists every hardcoded color, off-scale value and raw element.',
	},
	{
		title: 'DRIFT.md your agent fixes',
		body: 'The scan writes DRIFT.md: a fix list grouped by file, with a how-to-fix line for each rule. Point Claude Code, Cursor or Codex at it and let the agent clean up.',
	},
	{
		title: 'The Action blocks new drift',
		body: 'Add the GitHub Action and the Claude Code hook. New drift is flagged in the PR and inside the agent loop, and the check fails on the severity you choose.',
	},
];

type Cell = boolean | string;

const tiers: { feature: string; free: Cell; pro: Cell }[] = [
	{ feature: 'Scan, drift score, DRIFT.md, JSON and SARIF', free: true, pro: true },
	{ feature: 'Token auto-detection (Tailwind v3, v4, CSS variables)', free: true, pro: true },
	{ feature: 'Fail CI with --fail-on on built-in rules', free: true, pro: true },
	{ feature: 'GitHub Action annotations and job summary', free: true, pro: true },
	{ feature: 'Claude Code hook', free: 'Built-in rules', pro: 'Your rules too' },
	{ feature: 'Baseline ratchet: fail only on new drift', free: false, pro: true },
	{ feature: 'Component map (your Button, not a raw <button>)', free: false, pro: true },
	{ feature: 'Custom regex rules and value allow-lists', free: false, pro: true },
	{ feature: 'Sticky PR comment with score delta', free: false, pro: true },
	{ feature: 'Price', free: '$0', pro: '$19/mo or $190/yr' },
];

/**
 * Competitor facts. Plain text only, every row linked to its public source
 * and dated (spec §5.1). Only state what was verified; do not add claims
 * without a source.
 */
const competitors: {
	name: string;
	what: string;
	freeBlocking: string;
	ownSystem: string;
	price: string;
	sources: { label: string; href: string }[];
}[] = [
	{
		name: 'Marmo Drift Gate',
		what: 'Deterministic rules, CLI, GitHub Action and Claude Code hook',
		freeBlocking: 'Yes, on built-in rules',
		ownSystem: 'Tokens auto-detected free; component map, custom rules and baseline on Pro',
		price: 'Free; Pro $19/mo; Team $49/mo',
		sources: [{ label: 'marmoui.com/pricing', href: '/pricing' }],
	},
	{
		name: 'Impeccable',
		what: 'Open-source deterministic anti-slop detector with JSON, GitHub and SARIF output',
		freeBlocking: 'Yes, exit code 2 on findings',
		ownSystem: 'Generic rules; value allow-lists and per-file ignores; no baseline flag',
		price: 'Free, open source',
		sources: [{ label: 'github.com/pbakaus/impeccable', href: 'https://github.com/pbakaus/impeccable' }],
	},
	{
		name: 'Buoy',
		what: 'Deterministic design-system linter: OSS CLI, MCP and Action, plus a GitHub App',
		freeBlocking: 'Yes, the free OSS CLI and Action can fail CI on drift',
		ownSystem: 'Yes',
		price: 'OSS free; GitHub App free for the first 100 installs, then 1 private repo and 50 PRs/mo free; Team $149/mo per design system; Organization from $500/mo',
		sources: [
			{ label: 'buoy.design/pricing', href: 'https://buoy.design/pricing' },
			{ label: 'github.com/ahoybuoy/buoy', href: 'https://github.com/ahoybuoy/buoy' },
		],
	},
	{
		name: 'Rams',
		what: 'Agent UI review against standards and your design system',
		freeBlocking: 'No; blocking is on Team ($399/mo). A separate Gate product is a free alpha by application, review-only until Team',
		ownSystem: 'Yes',
		price: 'Free (1 public repo, 15 reviews); Solo $33/mo (1 private repo, 50 reviews/mo); Studio $149/mo; Team $399/mo; all billed yearly',
		sources: [{ label: 'rams.ai/pricing', href: 'https://rams.ai/pricing' }],
	},
	{
		name: '21st Design Bug Bot',
		what: 'AI pull-request review for component reuse, tokens and spacing',
		freeBlocking: 'No; advisory, non-blocking',
		ownSystem: 'Reviews reuse of your components, tokens, spacing and type scale with AI',
		price: '5 free reviews, then AI credits (Builder + AI from $15/mo billed yearly)',
		sources: [
			{ label: '21st.dev/design-bug-bot', href: 'https://21st.dev/design-bug-bot?about=1' },
			{ label: '21st.dev/pricing', href: 'https://21st.dev/pricing.md' },
		],
	},
];

const faqs = [
	{
		q: 'Does it work in a monorepo?',
		a: 'Yes. Run it from the repo root to scan everything, or pass paths: npx marmoui drift apps/web packages/ui. One marmo.drift.json at the root sets include and ignore globs, and the GitHub Action takes a paths input. The report lists which token files it read.',
	},
	{
		q: 'Does it work with shadcn/ui?',
		a: 'Yes. When the scanner finds your own Button (for example in components/ui), it flags raw <button>, <input>, <select>, <textarea> and <dialog> elsewhere and suggests your component. Your shadcn primitives themselves use raw elements on purpose, so add components/ui to ignore if they show up.',
	},
	{
		q: 'Tailwind v3 or v4?',
		a: 'Both. For v3 it reads theme.extend colors and spacing from tailwind.config.js or .ts as text; it never executes your config. For v4 it reads @theme blocks (--color-*), and it also picks up :root CSS custom properties. With no tokens found it runs in generic mode and says so in the report.',
	},
	{
		q: 'Does my code leave my machine?',
		a: 'No. The scan runs locally in the CLI, the hook and your own CI runner. There is no upload, no LLM and no telemetry. In free mode the CLI makes no network calls at all.',
	},
	{
		q: 'How do license keys work offline?',
		a: 'A key is a signed token verified on your machine with a public key built into the CLI and the Action. No sign-in and no per-run check. When fewer than 10 days are left and the network is available, it asks api.marmoui.com for a refreshed key, sending only the key.',
	},
	{
		q: 'What happens when my key expires?',
		a: 'The CLI and the Action keep running in free mode: built-in rules only, with no baseline ratchet, component map or custom rules. A CI gate that relied on the baseline to ignore legacy drift can start failing on that legacy drift, so renew or adjust the gate before the date marmoui license status shows.',
	},
	{
		q: 'Does it use AI?',
		a: 'No. Every rule is a deterministic pattern, so the same code always gives the same findings and the same score. It runs in seconds and costs no credits.',
	},
	{
		q: 'What is a good drift score?',
		a: '90 or above is excellent, 75–89 good, 50–74 drifting and below 50 heavy drift. The score falls on an exponential curve of weighted findings per 1,000 lines (errors count 3, warnings 1), so it spreads real repos out instead of bunching them near 100: about 8 per 1,000 lines scores 95, 36 scores 79, and a fresh AI-generated export at around 200 scores in the 20s. Compare a repo with itself over time rather than chasing 100.',
	},
];

const jsonLd = [
	{
		'@context': 'https://schema.org',
		'@type': 'SoftwareApplication',
		'@id': `${PAGE_URL}#software`,
		name: 'Marmo Drift Gate',
		description,
		applicationCategory: 'DeveloperApplication',
		operatingSystem: 'macOS, Linux, Windows (Node.js 18+)',
		url: PAGE_URL,
		installUrl: 'https://www.npmjs.com/package/marmoui',
		publisher: { '@type': 'Organization', name: siteConfig.title, url: SITE_URL },
		offers: [
			{ '@type': 'Offer', name: 'Free', price: 0, priceCurrency: 'USD', url: `${SITE_URL}/pricing` },
			...PAID_PLANS.flatMap(plan => [
				{
					'@type': 'Offer',
					name: `${plan.name} monthly`,
					price: plan.monthly,
					priceCurrency: 'USD',
					url: `${SITE_URL}/pricing`,
				},
				{
					'@type': 'Offer',
					name: `${plan.name} annual`,
					price: plan.annual,
					priceCurrency: 'USD',
					url: `${SITE_URL}/pricing`,
				},
			]),
			{
				'@type': 'Offer',
				name: 'Founding Lifetime Pro',
				price: LIFETIME_PRICE,
				priceCurrency: 'USD',
				url: `${SITE_URL}/pricing#lifetime`,
			},
		],
	},
	{
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: faqs.map(f => ({
			'@type': 'Question',
			name: f.q,
			acceptedAnswer: { '@type': 'Answer', text: f.a },
		})),
	},
];

/* Example terminal output. Illustrative only, and labelled as such on the page. */
const exampleLines: { t: string; tone?: 'muted' | 'error' | 'warn' | 'ok' | 'strong' }[] = [
	{ t: '$ npx marmoui drift', tone: 'strong' },
	{ t: 'tokens: Tailwind v4 @theme, 24 colors (src/app/globals.css)', tone: 'muted' },
	{ t: 'scanned 24 files, 1,480 lines', tone: 'muted' },
	{ t: '' },
	{ t: 'src/components/billing/plan-card.tsx' },
	// marmo-drift-ignore-next-line -- illustrative example output, not styling
	{ t: '  14:22  error  color/hex             #6d28d9         use a color token, e.g. text-primary', tone: 'error' },
	// marmo-drift-ignore-next-line -- illustrative example output, not styling
	{ t: '  31:9   warn   color/tw-palette      bg-violet-600   use bg-primary', tone: 'warn' },
	// marmo-drift-ignore-next-line -- illustrative example output, not styling
	{ t: '  48:17  warn   spacing/arbitrary-px  p-[13px]        use the spacing scale', tone: 'warn' },
	{ t: 'src/app/settings/page.tsx' },
	{ t: '  77:5   warn   element/raw-control   <button         use <Button> from @/components/ui/button', tone: 'warn' },
	// marmo-drift-ignore-next-line -- illustrative example output, not styling
	{ t: '  92:30  warn   type/arbitrary-size   text-[15px]     use the type scale', tone: 'warn' },
	{ t: '' },
	{ t: 'drift score 78/100  ·  6 errors  ·  37 warnings  ·  4 info', tone: 'strong' },
	{ t: 'wrote DRIFT.md: fix list for your agent', tone: 'ok' },
];

const toneClass = {
	muted: 'text-ink-light',
	error: 'text-ink-destructive',
	warn: 'text-ink',
	ok: 'text-ink-success',
	strong: 'font-semibold text-ink-dark',
} as const;

function TierCell({ value }: { value: Cell }) {
	if (value === true) return <MdCheck className="mx-auto size-5 text-primary" aria-label="Included" />;
	if (value === false) return <MdRemove className="mx-auto size-5 text-ink-muted" aria-label="Not included" />;
	return <span className="text-[14px] text-ink-dark">{value}</span>;
}

const sectionTitle = `text-center ${heading} text-[32px] font-bold text-ink-dark tracking-[-0.96px]`;

export default function DriftPage() {
	const exampleText = exampleLines.map(l => l.t).join('\n');
	return (
		<div className="bg-bg">
			{jsonLd.map((ld, i) => (
				<script
					key={i}
					type="application/ld+json"
					dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }}
				/>
			))}
			<div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
				{/* Hero */}
				<div className="mx-auto max-w-3xl text-center">
					<p className={`mb-3 ${heading} text-[18px] font-semibold text-primary tracking-[-0.36px]`}>
						Drift Gate
					</p>
					<h1
						className={`${heading} text-[40px] font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-[52px]`}
					>
						Your design system, enforced on every AI-written PR.
					</h1>
					<p className="mt-5 text-[18px] leading-[1.5] text-ink-light">
						Marmo finds hardcoded colors, off-scale spacing and raw elements in any React/Tailwind
						repo, then blocks new drift in CI and inside your agent. No LLM. No account.
					</p>
					<div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
						<CopyCommand command="npx marmoui drift" />
						<Button asChild variant="secondary" size="lg">
							<Link href="/pricing">Enforce your own components — $19/mo</Link>
						</Button>
					</div>
					<p className="mt-3 text-[14px] text-ink-light">
						Node 18 or newer. Free scan and CI gate on built-in rules, MIT licensed.
					</p>
				</div>

				{/* Example output */}
				<section aria-labelledby="example-output" className="mx-auto mt-14 max-w-4xl">
					<h2 id="example-output" className="sr-only">
						Example output
					</h2>
					<CodePanel label="Example output (illustrative)" code={exampleText} copy={false}>
						{exampleLines.map((l, i) => (
							<span key={i} className={`block ${l.tone ? toneClass[l.tone] : 'text-ink-dark'}`}>
								{l.t || ' '}
							</span>
						))}
					</CodePanel>
					<p className="mt-2 text-center text-[13px] text-ink-light">
						Example output. File names, findings and the score are illustrative; yours depend on
						your repo.
					</p>
				</section>

				{/* Proof */}
				<section aria-labelledby="proof" className="mx-auto mt-20 max-w-6xl">
					<h2 id="proof" className={sectionTitle}>
						Drift scores of public starters
					</h2>
					<p className="mx-auto mt-3 max-w-2xl text-center text-[15px] leading-relaxed text-ink-light">
						We ran the free scan, with no config, on popular open-source React/Tailwind starters, each
						at a pinned commit. Popular, well-kept code still collects drift: palette classes,
						one-off font sizes and raw controls next to the project&apos;s own components.
					</p>
					<div className="mt-8 overflow-x-auto rounded-[12px] border border-border-secondary bg-panel">
						<table className="w-full min-w-[880px] text-left align-top">
							<thead className="border-b border-border-secondary bg-bg">
								<tr>
									{['Project', 'Theme tokens', 'Scanned', 'Errors / warnings / info', 'Top rules', 'Drift score'].map(
										h => (
											<th key={h} scope="col" className="px-4 py-3 text-[13px] font-semibold text-ink-dark">
												{h}
											</th>
										)
									)}
								</tr>
							</thead>
							<tbody className="divide-y divide-border-secondary">
								{PROOF_ROWS.map(row => (
									<tr key={row.project} className="align-top">
										<th scope="row" className="px-4 py-3 text-[14px] font-semibold text-ink-dark">
											{row.project}
										</th>
										<td className="px-4 py-3">
											<Badge variant={row.mode === 'tokens' ? 'info' : 'normal'}>
												{row.mode === 'tokens' ? 'Detected' : 'Generic mode'}
											</Badge>
										</td>
										<td className="px-4 py-3 text-[13px] leading-relaxed text-ink">
											{row.files.toLocaleString('en-US')} files, {row.lines.toLocaleString('en-US')} lines
										</td>
										<td className="px-4 py-3 font-mono text-[13px] text-ink">
											{row.errors} / {row.warnings} / {row.info}
										</td>
										<td className="px-4 py-3 font-mono text-[12px] leading-relaxed text-ink">
											{row.topRules.map(r => (
												<span key={r} className="block">
													{r}
												</span>
											))}
										</td>
										<td className={`px-4 py-3 ${heading} text-[18px] font-bold text-ink-dark`}>
											{row.score}
											<span className="text-[13px] font-medium text-ink-light">/100</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<div className="mx-auto mt-4 max-w-3xl space-y-1 text-center text-[13px] text-ink-light">
						<p>
							Scanned on {PROOF_SCANNED_ON} with npx marmoui drift (marmoui 0.3.0), default rules, at a
							pinned commit. Projects are described, not named; stars are approximate.
						</p>
						<p>
							Generic mode means no theme tokens were found, so palette and white/black classes are
							reported as info and weigh 0 in the score. The score is per 1,000 lines, so a large repo
							is not punished for its size; a few hundred warnings over 13,000 lines still costs about
							20 points.
						</p>
					</div>

					<div className="mx-auto mt-12 max-w-4xl">
						<h3 className={`text-center ${heading} text-[22px] font-bold text-ink-dark tracking-[-0.66px]`}>
							Example PR comment
						</h3>
						<p className="mx-auto mt-2 max-w-2xl text-center text-[15px] leading-relaxed text-ink-light">
							With Pro, the Action keeps one sticky comment on the pull request and updates it on every
							push: the score of the changed files against the base branch, and only the drift the PR
							adds.
						</p>
						<CodePanel className="mt-6" label="Example PR comment (Markdown)" code={EXAMPLE_PR_COMMENT} copy={false} />
						<p className="mt-2 text-center text-[13px] text-ink-light">
							Rendered by the Pro comment formatter from a real scan of three files in the SaaS starter
							above. Which findings count as new, and the base-branch score, are illustrative.
						</p>
					</div>
				</section>

				{/* How it works */}
				<section aria-labelledby="how-it-works" className="mx-auto mt-20 max-w-5xl">
					<h2 id="how-it-works" className={sectionTitle}>
						How it works
					</h2>
					<ol className="mt-8 grid gap-4 md:grid-cols-3">
						{steps.map((step, i) => (
							<li key={step.title} className="rounded-[12px] border border-border-secondary bg-panel p-5">
								<p className={`${heading} text-[14px] font-semibold text-primary`}>Step {i + 1}</p>
								<h3 className={`mt-1 ${heading} text-[18px] font-semibold text-ink-dark`}>
									{step.title}
								</h3>
								<p className="mt-2 text-[14px] leading-relaxed text-ink-light">{step.body}</p>
							</li>
						))}
					</ol>
					<p className="mt-6 text-center text-[14px] text-ink-light">
						Setup for the CLI, the Action and the hook is in the{' '}
						<Link href={DOCS_URL} className="font-medium text-primary hover:underline">
							Drift Gate docs
						</Link>
						.
					</p>
				</section>

				{/* Free vs Pro */}
				<section aria-labelledby="free-vs-pro" className="mx-auto mt-20 max-w-4xl">
					<h2 id="free-vs-pro" className={sectionTitle}>
						Free vs Pro
					</h2>
					<p className="mx-auto mt-3 max-w-2xl text-center text-[15px] leading-relaxed text-ink-light">
						Blocking is free. Pro is for enforcing your own components and tokens on a repo that
						already has drift.
					</p>
					<div className="mt-8 overflow-x-auto rounded-[12px] border border-border-secondary bg-panel">
						<table className="w-full min-w-[520px] text-left">
							<thead className="border-b border-border-secondary bg-bg">
								<tr>
									<th scope="col" className="px-5 py-3 text-[14px] font-semibold text-ink-dark">
										Feature
									</th>
									<th scope="col" className="w-32 px-5 py-3 text-center text-[14px] font-semibold text-ink-dark">
										Free
									</th>
									<th scope="col" className="w-40 px-5 py-3 text-center text-[14px] font-semibold text-ink-dark">
										Pro
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border-secondary">
								{tiers.map(row => (
									<tr key={row.feature}>
										<th scope="row" className="px-5 py-3 text-[14px] font-normal text-ink-dark">
											{row.feature}
										</th>
										<td className="px-5 py-3 text-center">
											<TierCell value={row.free} />
										</td>
										<td className="px-5 py-3 text-center">
											<TierCell value={row.pro} />
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<p className="mt-4 text-center text-[14px] text-ink-light">
						Team ($49/mo) adds one GitHub org with unlimited repos and shared configs.{' '}
						<Link href="/pricing" className="font-medium text-primary hover:underline">
							See pricing
						</Link>
						.
					</p>
				</section>

				{/* Comparison */}
				<section aria-labelledby="comparison" className="mx-auto mt-20 max-w-6xl">
					<h2 id="comparison" className={sectionTitle}>
						How it compares
					</h2>
					<p className="mx-auto mt-3 max-w-2xl text-center text-[15px] leading-relaxed text-ink-light">
						Impeccable and Buoy&apos;s open-source CLI and Action already block CI for free. Where
						Marmo differs is price on the team layer: Rams puts blocking behind Team at $399/mo,
						Buoy&apos;s hosted Team tier is $149/mo per design system, and Marmo Team is $49/mo.
					</p>
					<div className="mt-8 overflow-x-auto rounded-[12px] border border-border-secondary bg-panel">
						<table className="w-full min-w-[880px] text-left align-top">
							<thead className="border-b border-border-secondary bg-bg">
								<tr>
									{['Tool', 'What it is', 'Blocks CI for free', 'Your own design system', 'Price', 'Source'].map(
										h => (
											<th key={h} scope="col" className="px-4 py-3 text-[13px] font-semibold text-ink-dark">
												{h}
											</th>
										)
									)}
								</tr>
							</thead>
							<tbody className="divide-y divide-border-secondary">
								{competitors.map(c => (
									<tr key={c.name} className="align-top">
										<th scope="row" className="px-4 py-3 text-[14px] font-semibold text-ink-dark">
											{c.name}
										</th>
										<td className="px-4 py-3 text-[13px] leading-relaxed text-ink">{c.what}</td>
										<td className="px-4 py-3 text-[13px] leading-relaxed text-ink">{c.freeBlocking}</td>
										<td className="px-4 py-3 text-[13px] leading-relaxed text-ink">{c.ownSystem}</td>
										<td className="px-4 py-3 text-[13px] leading-relaxed text-ink">{c.price}</td>
										<td className="px-4 py-3 text-[13px] leading-relaxed">
											{c.sources.map(s => (
												<a
													key={s.href}
													href={s.href}
													{...(s.href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}
													className="block text-primary hover:underline"
												>
													{s.label}
												</a>
											))}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<div className="mt-4 space-y-1 text-center text-[13px] text-ink-light">
						<p>
							Checked on {CHECKED_ON} against the linked public pages. Prices are list prices in USD.
						</p>
						<p>Product names are trademarks of their owners; no affiliation.</p>
						<p>
							Spotted an error? Email{' '}
							<a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary hover:underline">
								{SUPPORT_EMAIL}
							</a>{' '}
							— fixed within 48 h.
						</p>
					</div>
				</section>

				{/* Score formula */}
				<section aria-labelledby="score-formula" className="mx-auto mt-20 max-w-3xl">
					<h2 id="score-formula" className={sectionTitle}>
						How the drift score works
					</h2>
					<p className="mx-auto mt-3 max-w-2xl text-center text-[15px] leading-relaxed text-ink-light">
						One number from 0 to 100, higher is better. It is transparent on purpose, so you can
						reproduce it and share it.
					</p>
					<CodePanel
						className="mt-8"
						label="drift score"
						code={'per1k = (3 × errors + warnings) / lines × 1000\nscore = round(100 × e^(−per1k / 150))'}
						copy={false}
					/>
					<ul className="mt-6 space-y-2.5">
						{[
							'Errors weigh 3, warnings weigh 1, info findings weigh 0.',
							'Findings are normalised per 1,000 scanned lines, so a big repo is not punished for being big.',
							'The curve is exponential: every 150 weighted findings per 1,000 lines divides the score by e, so it never drops below 0. About 8 per 1,000 lines scores 95, 36 scores 79, 217 scores 24.',
							'90 and above is excellent, 75–89 good, 50–74 drifting, below 50 heavy drift. npx marmoui drift --json prints the exact formula in scoreFormula.',
							'Rules you turn off and ignored lines do not count.',
						].map(item => (
							<li key={item} className="flex items-start gap-2.5 text-[15px] leading-[1.5] text-ink-dark">
								<MdCheck className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
								{item}
							</li>
						))}
					</ul>
				</section>

				{/* FAQ */}
				<section aria-labelledby="drift-faq" className="mx-auto mt-20 max-w-3xl">
					<h2 id="drift-faq" className={sectionTitle}>
						Questions
					</h2>
					<dl className="mt-8 divide-y divide-border-secondary border-y border-border-secondary">
						{faqs.map(f => (
							<div key={f.q} className="py-5">
								<dt className="text-[17px] font-semibold text-ink-dark">{f.q}</dt>
								<dd className="mt-2 text-[15px] leading-relaxed text-ink-light">{f.a}</dd>
							</div>
						))}
					</dl>
				</section>

				{/* CTA */}
				<div className="mx-auto mt-20 max-w-2xl rounded-[12px] border border-border-secondary bg-panel px-8 py-10 text-center">
					<Badge variant="info" className="mx-auto">
						Free, MIT, no account
					</Badge>
					<h2 className={`mt-3 ${heading} text-[24px] font-bold text-ink-dark tracking-[-0.72px]`}>
						See your drift score in a minute
					</h2>
					<p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-light">
						Run it in your repo. Nothing is uploaded, and DRIFT.md tells your agent what to fix.
					</p>
					<div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
						<CopyCommand command="npx marmoui drift" />
						<Button asChild variant="secondary" size="lg">
							<Link href={DOCS_URL}>Read the docs</Link>
						</Button>
					</div>
				</div>
			</div>
		</div>
	);
}
