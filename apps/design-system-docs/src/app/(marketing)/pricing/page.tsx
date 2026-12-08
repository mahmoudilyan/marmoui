import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Button } from '@marmoui/ui';
import { MdCheck } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { CheckoutButton } from './checkout-button';
import { CHECKOUT, SUPPORT_EMAIL } from './checkout-links';
import {
	FOUNDING_LEFT,
	FOUNDING_TOTAL,
	LIFETIME_PRICE,
	LIFETIME_SENTENCE,
	PAID_PLANS,
} from './plans';
import { AUDIT, SPRINT } from '../services/constants';
import { FeatureList, FreePlanCard, PlanCard, PricingPlans } from './pricing-plans';
import { ProBeforeAfter } from './pro-before-after';

const SITE_URL = 'https://www.marmoui.com';
const PAGE_URL = `${SITE_URL}/pricing`;

const title = 'Pricing: free scan, $290 audit, Pro $19/mo | Marmo';
const description =
	'Scan for design drift free. Get a $290 done-for-you audit with a year of Pro, or keep it fixed yourself with Lifetime, Pro or Team. Components stay MIT.';

export const metadata: Metadata = {
	title: { absolute: title },
	description,
	alternates: { canonical: '/pricing' },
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

const mitIncluded = [
	'Every React component in @marmoui/ui, MIT licensed',
	'Component docs with props, examples, and usage guidance',
	'One-command agent setup: npx marmoui init',
	'DESIGN.md support, so agents in your repo follow your brand',
	'Storybook and the Figma library',
	'Light and dark mode from the same tokens',
	'Unlimited projects, commercial use',
];

/** False when this build has no checkout links: paid buttons then open an email request. */
const CHECKOUT_LIVE = Object.values(CHECKOUT).some(Boolean);

const faqs = [
	...(CHECKOUT_LIVE
		? []
		: [
				{
					q: 'Why do the buttons say "Request access"?',
					a: `Online checkout is not open on this site yet. Email ${SUPPORT_EMAIL} with the plan you want and your GitHub owner, and we will reply to set you up.`,
				},
			]),
	{
		q: `What is the difference between the $${AUDIT.price} audit and Pro?`,
		a: `The audit is a report we write for you: we scan your repo, check every finding by hand and send a ranked fix list, a file reference for every finding and a draft DESIGN.md in ${AUDIT.timeline}. It is invoiced after a written scope and includes ${AUDIT.bundle}. Pro, Lifetime and Team are self-serve: you run the check yourself against your own components, and only new drift fails.`,
	},
	{
		q: 'What is the refund policy?',
		a: `Plans: 14 days, no questions asked. Email ${SUPPORT_EMAIL} within 14 days of any charge and it is refunded in full. Audit: ${AUDIT.refund.toLowerCase().replace(/\.$/, '')}.`,
	},
	{
		q: 'How do I cancel?',
		a: 'Open the billing portal from the Manage billing page, enter the email you paid with, and cancel. You are not charged again. Your key keeps working until the end of the paid period plus 14 days of grace.',
	},
	{
		q: 'What happens when my key expires?',
		a: 'Nothing breaks, but the gate changes. The CLI and the GitHub Action keep running in free mode: built-in rules only, with no baseline ratchet, no component map and no custom rules. If your CI gate relied on the baseline to ignore legacy drift, it can start failing on that legacy drift once the key lapses. Renew, or switch the gate to --fail-on error with ignores, before the expiry date that marmoui license status shows.',
	},
	{
		q: 'Do I need an account?',
		a: 'No. After checkout you get a license key on screen and by email. It is verified offline on your machine and in CI, so there is nothing to sign in to. Subscription keys refresh themselves while your subscription is active.',
	},
	{
		q: 'Which GitHub owner does a key cover?',
		a: 'The GitHub user or organisation you enter at checkout. Pro covers one owner and up to 3 private repos; Team covers one organisation with unlimited repos. Typed the wrong owner? Email us, we fix it, and you run npx marmoui license refresh.',
	},
	{
		q: 'What does Founding Lifetime include?',
		a: `${LIFETIME_SENTENCE} It is $${LIFETIME_PRICE} once and limited to the first ${FOUNDING_TOTAL} buyers.`,
	},
	{
		q: 'VAT and invoices',
		a: 'Payments run on Stripe. Every payment gets a Stripe receipt by email, and invoices can be downloaded from the billing portal. You can add your company tax ID at checkout. Where tax applies, it is shown at checkout before you pay.',
	},
	{
		q: 'Can I switch between monthly and annual, or Pro and Team?',
		a: 'Yes, from the billing portal, which shows the amount before you confirm. Your key picks up the new plan the next time it refreshes, or immediately with npx marmoui license refresh.',
	},
];

const offers = [
	...PAID_PLANS.flatMap(plan => [
		{ name: `${plan.name} monthly`, price: plan.monthly, unit: 'MON' },
		{ name: `${plan.name} annual`, price: plan.annual, unit: 'ANN' },
	]),
];

const jsonLd = [
	{
		'@context': 'https://schema.org',
		'@type': 'SoftwareApplication',
		'@id': `${SITE_URL}/drift#software`,
		name: 'Marmo Drift Gate',
		applicationCategory: 'DeveloperApplication',
		operatingSystem: 'macOS, Linux, Windows (Node.js 18+)',
		url: `${SITE_URL}/drift`,
		offers: [
			{ '@type': 'Offer', name: 'Free', price: 0, priceCurrency: 'USD', url: PAGE_URL },
			...offers.map(o => ({
				'@type': 'Offer',
				name: o.name,
				price: o.price,
				priceCurrency: 'USD',
				url: PAGE_URL,
				priceSpecification: {
					'@type': 'UnitPriceSpecification',
					price: o.price,
					priceCurrency: 'USD',
					unitCode: o.unit,
				},
			})),
			{
				'@type': 'Offer',
				name: 'Founding Lifetime Pro',
				price: LIFETIME_PRICE,
				priceCurrency: 'USD',
				url: `${PAGE_URL}#lifetime`,
			},
		],
	},
	{
		'@context': 'https://schema.org',
		'@type': 'Service',
		'@id': `${SITE_URL}${AUDIT.href}`,
		name: AUDIT.name,
		serviceType: 'Design drift audit for AI-built React apps',
		description: AUDIT.schemaDescription,
		url: `${SITE_URL}${AUDIT.href}`,
		provider: { '@type': 'Organization', name: siteConfig.title, url: SITE_URL },
		offers: { '@type': 'Offer', price: AUDIT.price, priceCurrency: 'USD', url: `${SITE_URL}${AUDIT.href}` },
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

const heading2 = `${heading} text-3xl font-semibold text-ink-dark tracking-[-0.84px]`;
const priceClass = `${heading} text-4xl font-semibold text-ink-dark tracking-[-1.2px]`;

const auditGets = [
	'A ranked fix list, biggest visible wins first',
	'A file reference for every finding',
	'Your drift score today and DRIFT.md',
	'A draft DESIGN.md for your codebase',
	`${AUDIT.bundle[0].toUpperCase()}${AUDIT.bundle.slice(1)}`,
];

/** The lead offer. It links to /services, which holds the audit's Stripe checkout button. */
function AuditCard() {
	return (
		<PlanCard id="audit" highlight>
			<div className="flex flex-col gap-1">
				<div className="flex flex-wrap items-center gap-2">
					<h2 id="audit-title" className={heading2}>
						{AUDIT.name}
					</h2>
					<Badge variant="info">Ranked by us</Badge>
				</div>
				<p className="text-sm text-ink-light">
					For founders who want it found and ranked for them. Report, fix list and draft DESIGN.md in{' '}
					{AUDIT.timeline}. Includes a year of Pro.
				</p>
			</div>
			<div>
				<p className={priceClass}>
					${AUDIT.price}
					<span className="text-base font-medium text-ink-light tracking-normal"> once</span>
				</p>
				<p className="mt-1 text-sm leading-[1.45] text-ink-light">
					Fixed price, paid at checkout. {AUDIT.refund}
				</p>
			</div>
			<Button asChild variant="primary" size="lg" className="w-full">
				<Link href={AUDIT.href}>See the audit</Link>
			</Button>
			<FeatureList items={auditGets} />
		</PlanCard>
	);
}

function LifetimeCard() {
	const soldOut = FOUNDING_LEFT <= 0;
	return (
		<PlanCard id="lifetime">
			<div className="flex flex-col gap-1">
				<div className="flex flex-wrap items-center gap-2">
					<h2 id="lifetime-title" className={heading2}>
						Founding Lifetime
					</h2>
					<Badge variant={soldOut ? 'normal' : 'info'}>
						{soldOut
							? `All ${FOUNDING_TOTAL} sold`
							: FOUNDING_LEFT < FOUNDING_TOTAL
								? `${FOUNDING_LEFT} of ${FOUNDING_TOTAL} left`
								: `First ${FOUNDING_TOTAL} buyers only`}
					</Badge>
				</div>
				<p className="text-sm text-ink-light">
					For solo builders who&apos;d rather fix it themselves. Pro forever on one GitHub owner.
				</p>
			</div>
			<div>
				<p className={priceClass}>
					${LIFETIME_PRICE}
					<span className="text-base font-medium text-ink-light tracking-normal"> once</span>
				</p>
				<p className="mt-1 text-sm leading-[1.45] text-ink-light">{LIFETIME_SENTENCE}</p>
			</div>
			{soldOut ? (
				<Button asChild variant="secondary" size="lg" className="w-full">
					<Link href="#pro">See Pro</Link>
				</Button>
			) : (
				<CheckoutButton
					plan="lifetime"
					planName="Founding Lifetime Pro"
					price={LIFETIME_PRICE}
					location="lifetime_card"
					variant="secondary"
					className="w-full"
				>
					Get lifetime for ${LIFETIME_PRICE}
				</CheckoutButton>
			)}
			<FeatureList
				items={[
					'Everything in Pro',
					`First ${FOUNDING_TOTAL} buyers only`,
					'No renewal, no expiry',
				]}
			/>
		</PlanCard>
	);
}

export default function PricingPage() {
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
				{/* Head */}
				<div className="mx-auto max-w-2xl text-center">
					<p className={`mb-3 ${heading} text-lg font-semibold text-primary tracking-[-0.36px]`}>
						Pricing
					</p>
					<h1
						className={`${heading} text-4xl font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-5xl`}
					>
						Free to scan. Have us rank the fixes, or keep it fixed yourself.
					</h1>
					<p className="mt-5 text-lg leading-[1.5] text-ink-light">
						Every plan runs locally, with no LLM and no account. Free finds the common drift. The audit
						ranks it for you. Lifetime, Pro and Team check against <em>your</em> components and fail
						only on new drift.
					</p>
				</div>

				{/* Start here: free scan, the audit (lead offer), Lifetime */}
				<div className="mx-auto mt-14 grid max-w-6xl gap-6 lg:grid-cols-3">
					<FreePlanCard />
					<AuditCard />
					<LifetimeCard />
				</div>

				{/* Subscriptions */}
				<section aria-labelledby="subscriptions" className="mt-20">
					<h2
						id="subscriptions"
						className={`text-center ${heading} text-2xl font-bold tracking-tight text-ink-dark`}
					>
						Or keep it fixed yourself, monthly or yearly
					</h2>
					<p className="mx-auto mt-2 max-w-xl text-center text-sm leading-relaxed text-ink-light">
						Pro for one GitHub owner. Team for agencies and growing teams with every repo in one org.
					</p>
					<div className="mt-8">
						<PricingPlans />
					</div>
				</section>

				{/* Sprint row */}
				<section
					aria-labelledby="sprint-row"
					className="mx-auto mt-10 flex max-w-6xl flex-col gap-4 rounded-lg border border-border-secondary bg-panel px-6 py-6 md:flex-row md:items-center md:justify-between md:px-8"
				>
					<div>
						<h2
							id="sprint-row"
							className={`${heading} text-xl font-bold text-ink-dark tracking-[-0.6px]`}
						>
							Need it fixed, not just found?
						</h2>
						<p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-light">
							The one-week {SPRINT.name}: ${SPRINT.price.toLocaleString('en-US')} for the first three
							customers, includes a year of Team.
						</p>
					</div>
					<Button asChild variant="secondary" size="lg" className="shrink-0">
						<Link href={SPRINT.href}>See the sprint</Link>
					</Button>
				</section>

				{/* What Pro changes: before/after */}
				<section aria-labelledby="what-pro-changes" className="mx-auto mt-20 max-w-4xl">
					<h2
						id="what-pro-changes"
						className={`text-center ${heading} text-2xl font-bold tracking-tight text-ink-dark`}
					>
						What Pro changes on the same pull request
					</h2>
					<ProBeforeAfter className="mt-6" />
				</section>

				{/* FAQ */}
				<section aria-labelledby="pricing-faq" className="mx-auto mt-20 max-w-3xl">
					<h2
						id="pricing-faq"
						className={`text-center ${heading} text-3xl font-bold text-ink-dark tracking-[-0.96px]`}
					>
						Questions
					</h2>
					<dl className="mt-8 divide-y divide-border-secondary border-y border-border-secondary">
						{faqs.map(f => (
							<div key={f.q} className="py-5">
								<dt className="text-lg font-semibold text-ink-dark">{f.q}</dt>
								<dd className="mt-2 text-sm leading-relaxed text-ink-light">{f.a}</dd>
							</div>
						))}
					</dl>
					<p className="mt-6 text-center text-sm text-ink-light">
						Already a customer?{' '}
						<Link href="/manage" className="font-medium text-primary hover:underline">
							Manage billing
						</Link>
						.
					</p>
				</section>

				{/* MIT forever */}
				<section
					aria-labelledby="mit-forever"
					className="mx-auto mt-20 max-w-2xl rounded-lg border border-border-secondary bg-panel px-8 py-10"
				>
					<h2
						id="mit-forever"
						className={`text-center ${heading} text-2xl font-bold text-ink-dark tracking-[-0.72px]`}
					>
						The component library and MCP are free, forever
					</h2>
					<p className="mx-auto mt-2 max-w-md text-center text-sm leading-relaxed text-ink-light">
						Drift Gate Pro pays for the enforcement layer. Everything below stays free and open
						source, with no account.
					</p>
					<ul className="mx-auto mt-6 max-w-md space-y-2.5">
						{mitIncluded.map(f => (
							<li key={f} className="flex items-start gap-2.5 text-sm leading-[1.45] text-ink-dark">
								<MdCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
								{f}
							</li>
						))}
					</ul>
					<div className="mt-6 flex justify-center">
						<Button asChild variant="secondary" size="lg">
							<Link href={siteConfig.docsUrl}>Start building</Link>
						</Button>
					</div>
				</section>
			</div>
		</div>
	);
}
