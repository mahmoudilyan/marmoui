// marmo-drift-ignore-file -- quoted drift examples for the marketing copy, not styling

/*
 * WHY THIS FILE IS OFF-SYSTEM ON PURPOSE
 *
 * The marketing pages (home, /drift, /pricing, /services) quote the drift
 * that AI agents write, so a visitor can see it next to the fix: a hex code,
 * a palette class, an arbitrary px value, a raw <button>. Those strings are
 * text shown on the page, never class names applied to an element. Keeping
 * them here, behind marmo-drift-ignore-file, means the page files themselves
 * scan clean with `npx marmoui drift`.
 *
 * Sources, so nothing here is made up:
 * - PROBLEM_CARDS and CATCHES: values from the messaging deck
 *   (.wayfinder/research/icp-messaging.md §5 and §8.2/§8.3). The before → after
 *   pairs are the suggestions marmoui 0.3.0 prints for the sloppy-app test
 *   fixture (packages/cli/test/fixtures/sloppy-app).
 * - PRO_DIFF: the baseline numbers (12 new, 33 baselined) come from the
 *   example PR comment on /drift (drift/example-pr-comment.ts), whose new vs
 *   baselined split is illustrative and labelled so on the page. The
 *   componentMap value is the README example (packages/cli/README.md); the
 *   free auto-detect list (shadcn components/ui, @marmoui/ui, Chakra, MUI) is
 *   detectComponentMap() in packages/cli/src/drift/scan.js.
 */

/** Home "problem" cards: what the agent writes where a token or component exists. */
export const PROBLEM_CARDS = [
	{
		title: 'Hardcoded colors',
		before: '#3b82f6',
		body: 'where your app has bg-primary.',
	},
	{
		title: 'Made-up spacing',
		before: 'p-[13px]',
		body: 'and text-[15px]: values that aren’t on any scale.',
	},
	{
		title: 'A new button every time',
		before: '<button>',
		body: 'written by hand, next to your Button.',
	},
] as const;

/** /drift "What it catches": one real before → after per rule (marmoui 0.3.0). */
export const CATCHES: {
	rule: string;
	what: string;
	before: string;
	after: string;
	severity: 'error' | 'warn';
}[] = [
	{
		rule: 'color/hex',
		what: 'Hex colors in classes and styles',
		before: '#4f46e5',
		after: 'a color token',
		severity: 'error',
	},
	{
		rule: 'color/tw-palette',
		what: 'Tailwind palette classes where a token exists',
		before: 'bg-indigo-600',
		after: 'bg-primary',
		severity: 'warn',
	},
	{
		rule: 'spacing/arbitrary-px',
		what: 'Pixel values off your spacing scale',
		before: 'p-[28px]',
		after: 'p-7',
		severity: 'warn',
	},
	{
		rule: 'type/arbitrary-size',
		what: 'Font sizes off your type scale',
		before: 'text-[14px]',
		after: 'text-sm',
		severity: 'warn',
	},
	{
		rule: 'element/raw-control',
		what: 'Raw elements where you have a component',
		before: '<button>',
		after: '<Button>',
		severity: 'warn',
	},
	{
		rule: 'radius/arbitrary · shadow/arbitrary',
		what: 'One-off corner radii and shadows',
		before: 'rounded-[10px]',
		after: 'rounded-lg',
		severity: 'warn',
	},
];

/** /pricing "What Pro changes": the same PR, free rules vs Pro. */
export const PRO_DIFF = {
	free: {
		check: 'Drift Gate: 45 findings, check failed',
		checkNote: 'With --fail-on warn. 33 of the 45 were already on main before this PR.',
		component: '<button> in src/app/billing/page.tsx: not flagged',
		componentNote:
			'Free rules know shadcn-style components/ui, @marmoui/ui, Chakra and MUI. Your own @acme/ui package is not on that list.',
	},
	pro: {
		check: 'Drift Gate: 12 new · 33 baselined, check failed on the 12',
		checkNote: 'Same setting. Old drift is recorded in the baseline, so only what this PR adds fails.',
		component: '<button> → use <Button> from @acme/ui',
		componentNote: 'componentMap: { "button": "@acme/ui#Button" }',
	},
} as const;
