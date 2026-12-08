/**
 * Drift scores of public React/Tailwind starters for the /drift Proof section.
 *
 * Real scans: `npx marmoui drift --json --no-md` run at the repo root of a
 * shallow clone pinned to one commit, with the Drift Gate release of the CLI
 * (marmoui 0.3.0) and no config. Repos are anonymized on the page (spec §5.1):
 * describe them by kind only (no star counts, rounded sizes), never as
 * "worst" or "bad". Finding counts and scores are exact.
 * The real names, commit SHAs and reproduce commands live in the private
 * maintainer notes, not in this file. Re-scan before changing any number.
 */

/** Date the scans below were run. */
export const PROOF_SCANNED_ON = '2026-12-07';

export type ProofRow = {
	/** Anonymized description by kind only, e.g. "Next.js SaaS starter with Stripe". No star counts. */
	project: string;
	/** "tokens": theme tokens were detected; "generic": none were found. */
	mode: 'tokens' | 'generic';
	/** Rounded to the nearest 10 so the project can't be looked up by size. */
	files: number;
	/** Rounded (nearest 1,000, or 100 under 2,000) for the same reason. The score used the exact count. */
	lines: number;
	errors: number;
	warnings: number;
	/** Info findings weigh 0 in the score. */
	info: number;
	/** Most frequent rules at warn or error level, with counts. */
	topRules: string[];
	score: number;
};

export const PROOF_ROWS: ProofRow[] = [
	{
		project: 'Next.js AI chat template',
		mode: 'tokens',
		files: 130,
		lines: 19000,
		errors: 0,
		warnings: 155,
		info: 23,
		topRules: ['color/tw-palette (50)', 'type/arbitrary-size (49)', 'element/raw-control (22)'],
		score: 95,
	},
	{
		project: 'Next.js app-router demo on shadcn/ui',
		mode: 'tokens',
		files: 120,
		lines: 7000,
		errors: 0,
		warnings: 27,
		info: 8,
		topRules: ['color/tw-palette (15)', 'spacing/arbitrary-px (6)', 'type/arbitrary-size (3)'],
		score: 98,
	},
	{
		project: 'Next.js e-commerce template',
		mode: 'generic',
		files: 70,
		lines: 4000,
		errors: 0,
		warnings: 3,
		info: 203,
		topRules: ['spacing/arbitrary-px (2)', 'type/arbitrary-size (1)'],
		score: 99,
	},
	{
		project: 'Next.js + Tailwind starter',
		mode: 'generic',
		files: 30,
		lines: 1400,
		errors: 4,
		warnings: 11,
		info: 93,
		topRules: ['radius/arbitrary (6)', 'color/hex (4)', 'motion/duration-literal (4)'],
		score: 90,
	},
	{
		project: 'Next.js SaaS starter with Stripe',
		mode: 'tokens',
		files: 150,
		lines: 13000,
		errors: 15,
		warnings: 432,
		info: 65,
		topRules: ['color/tw-palette (377)', 'type/arbitrary-size (28)', 'color/hex (15)'],
		score: 79,
	},
];
