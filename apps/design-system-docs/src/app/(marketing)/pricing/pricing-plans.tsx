'use client';

import * as React from 'react';
import Link from 'next/link';
import { Badge, Button, SegmentedControl } from '@marmoui/ui';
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

function FeatureList({ items }: { items: string[] }) {
	return (
		<ul className="space-y-2.5">
			{items.map(f => (
				<li key={f} className="flex items-start gap-2.5 text-[14px] leading-[1.45] text-ink-dark">
					<MdCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
					{f}
				</li>
			))}
		</ul>
	);
}

/** Outer frame + inner card, same two-layer card the services page uses. */
function PlanCard({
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
			className={`scroll-mt-24 rounded-[16px] border p-4 ${highlight ? 'border-border-primary bg-primary-muted' : 'border-border-secondary bg-panel'}`}
		>
			<div className="flex h-full flex-col gap-5 rounded-[8px] border border-border-secondary bg-panel p-6">
				{children}
			</div>
		</section>
	);
}

function PaidPlanCard({ plan, billing }: { plan: PaidPlan; billing: Billing }) {
	const annual = billing === 'annual';
	const price = annual ? plan.annual : plan.monthly;
	const checkoutPlan = `${plan.id}${annual ? 'Annual' : 'Monthly'}` as const;
	const planName = `${plan.name} ${annual ? 'annual' : 'monthly'}`;

	return (
		<PlanCard id={plan.id} highlight={plan.id === 'pro'}>
			<div className="flex flex-col gap-1">
				<div className="flex items-center gap-2">
					<h2
						id={`${plan.id}-title`}
						className={`${heading} text-[28px] font-semibold text-ink-dark tracking-[-0.84px]`}
					>
						{plan.name}
					</h2>
					{plan.id === 'pro' && <Badge variant="info">Most teams start here</Badge>}
				</div>
				<p className="text-[15px] text-ink-light">{plan.summary}</p>
			</div>
			<div>
				<p className={`${heading} text-[40px] font-semibold text-ink-dark tracking-[-1.2px]`}>
					${price}
					<span className="text-[16px] font-medium text-ink-light tracking-normal">
						{annual ? ' /year' : ' /month'}
					</span>
				</p>
				<p className="mt-1 text-[14px] leading-[1.45] text-ink-light">
					{annual
						? `About $${perMonth(plan.annual)}/mo, billed yearly.`
						: `Billed monthly. $${plan.annual}/yr if paid annually.`}
				</p>
			</div>
			<CheckoutButton
				plan={checkoutPlan}
				planName={planName}
				price={price}
				location="pricing_card"
				variant={plan.id === 'pro' ? 'primary' : 'secondary'}
				className="w-full"
			>
				Get {plan.name}
			</CheckoutButton>
			<FeatureList items={plan.features} />
		</PlanCard>
	);
}

/**
 * Free / Pro / Team columns with an annual/monthly toggle. Annual is the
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

			<div className="mx-auto mt-10 grid max-w-6xl gap-6 lg:grid-cols-3">
				<PlanCard id="free">
					<div className="flex flex-col gap-1">
						<h2
							id="free-title"
							className={`${heading} text-[28px] font-semibold text-ink-dark tracking-[-0.84px]`}
						>
							Free
						</h2>
						<p className="text-[15px] text-ink-light">
							Scan any repo and block on built-in rules. MIT, no account.
						</p>
					</div>
					<div>
						<p className={`${heading} text-[40px] font-semibold text-ink-dark tracking-[-1.2px]`}>
							$0
						</p>
						<p className="mt-1 text-[14px] leading-[1.45] text-ink-light">Free forever.</p>
					</div>
					<Button asChild variant="secondary" size="lg" className="w-full">
						<Link href="/drift">Run npx marmoui drift</Link>
					</Button>
					<FeatureList items={FREE_FEATURES} />
				</PlanCard>
				{PAID_PLANS.map(plan => (
					<PaidPlanCard key={plan.id} plan={plan} billing={billing} />
				))}
			</div>
			<p className="mt-6 text-center text-[14px] text-ink-light">{PLANNED_FEATURES}</p>
		</div>
	);
}
