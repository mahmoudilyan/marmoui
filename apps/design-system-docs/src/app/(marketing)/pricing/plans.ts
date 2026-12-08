/**
 * Drift Gate plans: the single source for prices and plan copy on /pricing,
 * /drift and the JSON-LD offers. Prices follow the product spec §3 and must
 * not change in the first 6 months after launch.
 */

/**
 * Founding Lifetime seats left. Update BY HAND from the Lifetime Payment
 * Link's completed-sessions count in the Stripe Dashboard. Never lower it to
 * create urgency: the number shown must be the real one.
 */
export const FOUNDING_LEFT: number = 30;
export const FOUNDING_TOTAL = 30;
export const LIFETIME_PRICE = 249;

/** Exact wording required by the spec (also on the receipt). */
export const LIFETIME_SENTENCE =
	'Pro features for one GitHub owner, no expiry, all CLI and Action releases. Does not include Team features or any future hosted service.';

/**
 * Launch code. Valid in launch weeks 1-6 only: set to false when the Stripe
 * promotion code is retired so the site never advertises a dead code.
 */
export const FOUNDER40_ACTIVE = true;
export const FOUNDER40_COPY = 'Launch code FOUNDER40: 40% off the first invoice of an annual plan.';

export type Billing = 'annual' | 'monthly';

export type PaidPlan = {
	id: 'pro' | 'team';
	name: string;
	summary: string;
	monthly: number;
	annual: number;
	features: string[];
};

export const FREE_FEATURES = [
	'CLI scan with drift score: npx marmoui drift',
	'DRIFT.md fix list your agent can work through',
	'JSON and SARIF output',
	'--fail-on error | warn with built-in rules',
	'GitHub Action: annotations, job summary, blocking on built-in rules',
	'Claude Code hook with built-in rules',
	'Token auto-detection for Tailwind v3, v4 and CSS variables',
	'No account. The scan makes no network calls',
];

export const PAID_PLANS: PaidPlan[] = [
	{
		id: 'pro',
		name: 'Pro',
		summary: 'For one GitHub owner. Enforce your own components on a repo that already has drift.',
		monthly: 19,
		annual: 190,
		features: [
			'Everything in Free',
			'Baseline ratchet: fail only on new drift',
			'Component map: flag raw elements where you have your own component',
			'Custom regex rules',
			'Value allow-lists for colors, spacing and more',
			'One sticky PR comment with the score delta',
			'1 GitHub owner, up to 3 private repos',
		],
	},
	{
		id: 'team',
		name: 'Team',
		summary: 'For agencies and growing teams. Every repo in your org, one shared rule set.',
		monthly: 49,
		annual: 490,
		features: [
			'Everything in Pro',
			'1 GitHub org, unlimited repos',
			'Shared configs with extends',
			'Priority email support, answered within 48 h',
			'Quarterly 30-minute rules-tuning call (annual Team only)',
		],
	},
];

/** Planned for v1.1. Listed as planned, never as available, until it ships. */
export const PLANNED_FEATURES = 'HTML drift report, drift history and DESIGN.md to rules are planned for v1.1.';

/** Monthly equivalent of an annual price, for "≈ $15.83/mo" hints. */
export function perMonth(annual: number): string {
	return (annual / 12).toFixed(2);
}
