'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button, SegmentedControl } from '@marmoui/ui';
import { MdCheck } from 'react-icons/md';
import { CheckoutButton } from './checkout-button';
import {
	FREE_FEATURES,
	PAID_PLANS,
	PLANNED_FEATURES,
	perMonth,
	type Billing,
	type PaidPlan,
} from './plans';

const heading = "font-['Plus_Jakarta_Sans',sans-serif]";

const BILLING_ITEMS = [
	{ value: 'annual', label: 'Annual · 2 months free' },
	{ value: 'monthly', label: 'Monthly' },
];

export function FeatureList({ items }: { items: string[] }) {
	return (
		<ul className="space-y-2.5">
			{items.map(f => (
				<li key={f} className="flex items-start gap-2.5 text-sm leading-[1.45] text-ink-dark">
					<MdCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
					{f}
				</li>
			))}
		</ul>
	);
}

/** One bordered card per plan; `highlight` gives the lead offer the primary border and tint. */
export function PlanCard({
	id,
	highlight = false,
	children,
}: {
	id: string;
	highlight?: boolean;
	children: React.ReactNode;
}) {
	return (
		<section
			id={id}
			aria-labelledby={`${id}-title`}
			className={`flex scroll-mt-24 flex-col gap-5 rounded-xl border p-6 ${highlight ? 'border-border-primary bg-primary-muted' : 'border-border-secondary bg-panel'}`}
		>
			{children}
		</section>
	);
}

function PaidPlanCard({ plan, billing }: { plan: PaidPlan; billing: Billing }) {
	const annual = billing === 'annual';
	const price = annual ? plan.annual : plan.monthly;
	const checkoutPlan = `${plan.id}${annual ? 'Annual' : 'Monthly'}` as const;
	const planName = `${plan.name} ${annual ? 'annual' : 'monthly'}`;

	return (
		<PlanCard id={plan.id}>
			<div className="flex flex-col gap-1">
				<div className="flex items-center gap-2">
					<h2
						id={`${plan.id}-title`}
						className={`${heading} text-3xl font-semibold text-ink-dark tracking-[-0.84px]`}
					>
						{plan.name}
					</h2>
				</div>
				<p className="text-sm text-ink-light">{plan.summary}</p>
			</div>
			<div>
				<p className={`${heading} text-4xl font-semibold text-ink-dark tracking-[-1.2px]`}>
					${price}
					<span className="text-base font-medium text-ink-light tracking-normal">
						{annual ? ' /year' : ' /month'}
					</span>
				</p>
				<p className="mt-1 text-sm leading-[1.45] text-ink-light">
					{annual
						? `About $${perMonth(plan.annual)}/mo, billed yearly. Or $${plan.monthly}/mo billed monthly.`
						: `Billed monthly. $${plan.annual}/yr if paid annually.`}
				</p>
			</div>
			<CheckoutButton
				plan={checkoutPlan}
				planName={planName}
				price={price}
				location="pricing_card"
				variant="secondary"
				className="w-full"
			>
				Get {plan.name}
			</CheckoutButton>
			<FeatureList items={plan.features} />
		</PlanCard>
	);
}

/** The Free plan card. Shown first in the top row on /pricing, before the audit and Lifetime. */
export function FreePlanCard() {
	return (
		<PlanCard id="free">
			<div className="flex flex-col gap-1">
				<h2
					id="free-title"
					className={`${heading} text-3xl font-semibold text-ink-dark tracking-[-0.84px]`}
				>
					Free
				</h2>
				<p className="text-sm text-ink-light">
					For anyone with a React + Tailwind repo. Get your score and block the obvious drift.
				</p>
				<p className="text-sm text-ink-light">
					On a repo that already has drift, the free gate fails on old drift too. Use --fail-on
					error, or Pro&apos;s baseline.
				</p>
			</div>
			<div>
				<p className={`${heading} text-4xl font-semibold text-ink-dark tracking-[-1.2px]`}>
					$0
				</p>
				<p className="mt-1 text-sm leading-[1.45] text-ink-light">Free forever.</p>
			</div>
			<Button asChild variant="secondary" size="lg" className="w-full">
				<Link href="/drift">Run npx marmoui drift</Link>
			</Button>
			<FeatureList items={FREE_FEATURES} />
		</PlanCard>
	);
}

/**
 * Pro / Team columns with an annual/monthly toggle. Annual is the
 * default selection (spec §3). Rendered on the server with the default, then
 * interactive on the client.
 */
export function PricingPlans() {
	const [billing, setBilling] = React.useState<Billing>('annual');

	return (
		<div>
			<div className="flex justify-center">
				<SegmentedControl
					items={BILLING_ITEMS}
					value={billing}
					onValueChange={v => {
						// Radix ToggleGroup emits '' when the active item is clicked again.
						if (v === 'annual' || v === 'monthly') setBilling(v);
					}}
					className="bg-bg"
				/>
			</div>

			<div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
				{PAID_PLANS.map(plan => (
					<PaidPlanCard key={plan.id} plan={plan} billing={billing} />
				))}
			</div>
			<p className="mt-6 text-center text-sm text-ink-light">{PLANNED_FEATURES}</p>
		</div>
	);
}
