import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, Button } from '@marmoui/ui';
import { MdCheck } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { CheckoutButton } from './checkout-button';
import { SUPPORT_EMAIL } from './checkout-links';
import {
	FOUNDER40_ACTIVE,
	FOUNDER40_COPY,
	FOUNDING_LEFT,
	FOUNDING_TOTAL,
	LIFETIME_PRICE,
	LIFETIME_SENTENCE,
	PAID_PLANS,
} from './plans';
import { PricingPlans } from './pricing-plans';

const SITE_URL = 'https://www.marmoui.com';
const PAGE_URL = `${SITE_URL}/pricing`;

const title = `Pricing — Drift Gate Free, Pro $19/mo, Team $49/mo | ${siteConfig.title}`;
const description =
	'Marmo Drift Gate is free to scan and block on built-in rules. Pro ($19/mo or $190/yr) enforces your own components and tokens with a baseline ratchet; Team ($49/mo) covers a whole GitHub org. The components stay MIT.';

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

const faqs = [
	{
		q: 'What is the refund policy?',
		a: `14 days, no questions asked. Email ${SUPPORT_EMAIL} within 14 days of any charge and it is refunded in full.`,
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
		'@type': 'FAQPage',
		mainEntity: faqs.map(f => ({
			'@type': 'Question',
			name: f.q,
			acceptedAnswer: { '@type': 'Answer', text: f.a },
		})),
	},
];

function LifetimeBanner() {
	const soldOut = FOUNDING_LEFT <= 0;
	return (
		<section
			id="lifetime"
			aria-labelledby="lifetime-title"
			className="mx-auto mt-14 max-w-6xl scroll-mt-24 rounded-[12px] border border-border-primary bg-primary-muted px-6 py-8 md:px-8"
		>
			<div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
				<div className="max-w-2xl">
					<div className="flex flex-wrap items-center gap-2">
						<h2
							id="lifetime-title"
							className={`${heading} text-[24px] font-bold text-ink-dark tracking-[-0.72px]`}
						>
							Founding Lifetime Pro: ${LIFETIME_PRICE} once
						</h2>
						<Badge variant={soldOut ? 'normal' : 'info'}>
							{soldOut
								? `All ${FOUNDING_TOTAL} sold`
								: `${FOUNDING_LEFT} of ${FOUNDING_TOTAL} left`}
						</Badge>
					</div>
					<p className="mt-2 text-[15px] leading-relaxed text-ink">
						First {FOUNDING_TOTAL} founders only. {LIFETIME_SENTENCE}
					</p>
					{FOUNDER40_ACTIVE && (
						<p className="mt-2 text-[14px] leading-relaxed text-ink-light">{FOUNDER40_COPY}</p>
					)}
				</div>
				{!soldOut && (
					<CheckoutButton
						plan="lifetime"
						planName="Founding Lifetime Pro"
						price={LIFETIME_PRICE}
						location="lifetime_banner"
						className="shrink-0"
					>
						Get lifetime for ${LIFETIME_PRICE}
					</CheckoutButton>
				)}
			</div>
		</section>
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
					<p className={`mb-3 ${heading} text-[18px] font-semibold text-primary tracking-[-0.36px]`}>
						Pricing
					</p>
					<h1
						className={`${heading} text-[40px] font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-[52px]`}
					>
						Free to scan and block. Pro to enforce your own system.
					</h1>
					<p className="mt-5 text-[18px] leading-[1.5] text-ink-light">
						Drift Gate checks every AI-written PR against your design system. The free tier scans
						any repo and fails CI on built-in rules. Pro adds your components, your rules and a
						baseline, so the gate works on a repo that already has drift.
					</p>
				</div>

				{/* Plans */}
				<div className="mt-12">
					<PricingPlans />
				</div>

				<LifetimeBanner />

				{/* Services row */}
				<section
					aria-labelledby="services-row"
					className="mx-auto mt-6 flex max-w-6xl flex-col gap-4 rounded-[12px] border border-border-secondary bg-panel px-6 py-6 md:flex-row md:items-center md:justify-between md:px-8"
				>
					<div>
						<h2
							id="services-row"
							className={`${heading} text-[20px] font-bold text-ink-dark tracking-[-0.6px]`}
						>
							Want it set up for you?
						</h2>
						<p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-ink-light">
							The $290 Agent Drift Audit includes 1 year of Drift Gate Pro. The $1,500 Agent-Ready
							Sprint includes 1 year of Team.
						</p>
					</div>
					<Button asChild variant="secondary" size="lg" className="shrink-0">
						<Link href="/services">See services</Link>
					</Button>
				</section>

				{/* FAQ */}
				<section aria-labelledby="pricing-faq" className="mx-auto mt-20 max-w-3xl">
					<h2
						id="pricing-faq"
						className={`text-center ${heading} text-[32px] font-bold text-ink-dark tracking-[-0.96px]`}
					>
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
					<p className="mt-6 text-center text-[14px] text-ink-light">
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
					className="mx-auto mt-20 max-w-2xl rounded-[12px] border border-border-secondary bg-panel px-8 py-10"
				>
					<h2
						id="mit-forever"
						className={`text-center ${heading} text-[24px] font-bold text-ink-dark tracking-[-0.72px]`}
					>
						The components are MIT, forever
					</h2>
					<p className="mx-auto mt-2 max-w-md text-center text-[15px] leading-relaxed text-ink-light">
						Drift Gate Pro pays for the enforcement layer. Everything below stays free and open
						source, with no account.
					</p>
					<ul className="mx-auto mt-6 max-w-md space-y-2.5">
						{mitIncluded.map(f => (
							<li key={f} className="flex items-start gap-2.5 text-[14px] leading-[1.45] text-ink-dark">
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
