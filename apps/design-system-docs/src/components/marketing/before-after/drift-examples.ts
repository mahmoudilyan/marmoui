// marmo-drift-ignore-file -- example data: quotes drifted code and scanner output on purpose

/*
 * WHY THIS FILE IS OFF-SYSTEM ON PURPOSE
 *
 * Data for the before/after visuals. The "before" strings quote the drift
 * that agents write (palette classes, hex codes, arbitrary px, raw
 * elements) so the page can show it. They are text, not styling.
 *
 * Sources, so nothing here is made up:
 * - PRICING_CARD_*: packages/cli/test/fixtures/sloppy-app/components/pricing-card.tsx
 *   (before) and the same file fixed with the scanner's suggestions (after).
 *   marmoui 0.3.0 on 2026-12-08: before 23 findings (1 error, 20 warn,
 *   2 info), score 2/100; after 0 findings, 100/100.
 * - PRICING_CARD_DRIFT_MD: rows of the DRIFT.md that `npx marmoui drift`
 *   wrote for the sloppy-app fixture (0.3.0).
 * - HOOK_LINES: `marmoui drift --hook` (0.3.0) on the same fixture file,
 *   copied as printed and trimmed in the middle (the trim is marked).
 *   The hook lists errors and warnings only, so it says 21, not 23.
 * - SNIPPET / SNIPPET_HOOK_LINES: the hero snippet saved as
 *   components/plan-card.tsx inside a copy of the sloppy-app fixture.
 *   0.3.0 on 2026-12-08: before 6 warnings (+1 info, text-white), after 0.
 * - BILLING_FINDINGS: `npx marmoui drift` (0.3.0) on drifted-screen.tsx with
 *   its ignore comment removed: 58 findings (2 error, 53 warn, 3 info).
 * - REVIEW_NITS: illustrative human review comments.
 */

import type { Side } from './shared';

/* ── Rendered billing screen (BeforeAfterUI / toggle) ── */

export type ScreenFinding = {
	/** Marker number on both screens. */
	n: number;
	/** Short name of the problem. */
	title: string;
	/** Rule id(s) reported by the scanner. */
	rule: string;
	/** The off-system value(s) on the "before" screen. */
	before: string;
	/** What the "after" screen uses instead. */
	after: string;
};

export const BILLING_SCAN = { findings: 58, errors: 2, warnings: 53, info: 3 } as const;

export const BILLING_FINDINGS: ScreenFinding[] = [
	{
		n: 1,
		title: 'Hardcoded #3b82f6',
		rule: 'color/hex (error)',
		before: "style={{ backgroundColor: '#3b82f6' }}",
		after: '<Button> primary token',
	},
	{
		n: 2,
		title: '4th button style',
		rule: 'element/raw-control',
		before: '4 raw <button>s, 4 looks',
		after: '<Button variant="link">',
	},
	{
		n: 3,
		title: '13px padding',
		rule: 'spacing/arbitrary-px',
		before: 'p-[13px]',
		after: '<Card> padding from the scale',
	},
	{
		n: 4,
		title: 'One-off radius and shadow',
		rule: 'radius/arbitrary, shadow/arbitrary',
		before: 'rounded-[10px] shadow-[0_2px_9px_…]',
		after: '<Card> radius and shadow',
	},
	{
		n: 5,
		title: 'Raw input',
		rule: 'element/raw-control, color/hex',
		before: '<input> with border-[#ccc]',
		after: '<Label> + <Input>',
	},
	{
		n: 6,
		title: 'Random blues and grays',
		rule: 'color/tw-palette',
		before: 'bg-blue-50 text-gray-500',
		after: 'bg-bg text-ink-light',
	},
];

/* ── Code before/after (BeforeAfterCode). ⟦…⟧ marks the highlighted span. ── */

export const PRICING_CARD_FILE = 'components/pricing-card.tsx';

export const PRICING_CARD_SCAN = {
	before: { score: 2, findings: 23, errors: 1, warnings: 20, info: 2 },
	after: { score: 100, findings: 0, errors: 0, warnings: 0, info: 0 },
} as const;

export const PRICING_CARD_BEFORE = `<div
  className={
    highlighted
      ? "rounded-2xl border-2 ⟦border-indigo-500⟧ ⟦bg-indigo-50⟧ ⟦p-[28px]⟧ shadow-lg"
      : "rounded-2xl border ⟦border-gray-200⟧ bg-white ⟦p-[28px]⟧"
  }
>
  <h3 className="text-lg font-semibold ⟦text-gray-900⟧">{name}</h3>
  <p className="mt-2 ⟦text-[40px]⟧ font-bold" style={{ color: "⟦#4f46e5⟧" }}>
    {price}
    <span className="⟦text-[14px]⟧ font-normal ⟦text-gray-500⟧">/mo</span>
  </p>
  <ul className="mt-6 ⟦space-y-[10px]⟧">…</ul>
  ⟦<button⟧
    className={
      highlighted
        ? "mt-8 w-full rounded-lg ⟦bg-indigo-600⟧ ⟦py-[11px]⟧ text-white"
        : "mt-8 w-full rounded-lg ⟦bg-gray-100⟧ ⟦py-[11px]⟧ ⟦text-gray-900⟧"
    }
  >
    Choose {name}
  ⟦</button>⟧
</div>`;

export const PRICING_CARD_AFTER = `<div
  className={
    highlighted
      ? "rounded-2xl border-2 ⟦border-primary⟧ ⟦bg-primary/10⟧ ⟦p-7⟧ shadow-lg"
      : "rounded-2xl border ⟦border-border⟧ bg-background ⟦p-7⟧"
  }
>
  <h3 className="text-lg font-semibold ⟦text-foreground⟧">{name}</h3>
  <p className="mt-2 ⟦text-4xl⟧ font-bold ⟦text-primary⟧">
    {price}
    <span className="⟦text-sm⟧ font-normal ⟦text-muted-foreground⟧">/mo</span>
  </p>
  <ul className="mt-6 ⟦space-y-2.5⟧">…</ul>
  ⟦<Button⟧ variant={highlighted ? "default" : "ghost"} className="mt-8 w-full">
    Choose {name}
  ⟦</Button>⟧
</div>`;

/**
 * Rows from the real DRIFT.md for the fixture file (0.3.0), in file order.
 * The page shows Line | Rule | Value → Suggestion and colours by severity.
 */
export type DriftMdRow = { line: string; rule: string; severity: 'error' | 'warn'; value: string; suggestion: string };

export const PRICING_CARD_DRIFT_MD_ROWS: DriftMdRow[] = [
	{ line: '12:35', rule: 'color/tw-palette', severity: 'warn', value: 'border-indigo-500', suggestion: 'border-primary' },
	{ line: '12:53', rule: 'color/tw-palette', severity: 'warn', value: 'bg-indigo-50', suggestion: 'bg-primary/10' },
	{ line: '12:66', rule: 'spacing/arbitrary-px', severity: 'warn', value: 'p-[28px]', suggestion: 'p-7' },
	{ line: '17:26', rule: 'type/arbitrary-size', severity: 'warn', value: 'text-[40px]', suggestion: 'text-4xl' },
	{ line: '17:66', rule: 'color/hex', severity: 'error', value: '#4f46e5', suggestion: '-' },
	{ line: '19:50', rule: 'color/tw-palette', severity: 'warn', value: 'text-gray-500', suggestion: 'text-muted-foreground' },
	{ line: '29:7', rule: 'element/raw-control', severity: 'warn', value: '<button>', suggestion: '<Button>' },
	{ line: '32:39', rule: 'color/tw-palette', severity: 'warn', value: 'bg-indigo-600', suggestion: 'bg-primary' },
];

/**
 * What the agent sees in Claude Code after it edits the file (hook, exit 2).
 * Copied as printed; `null` marks where 9 lines were trimmed for the page.
 */
export const HOOK_LINES: (string | null)[] = [
	`Design drift in ${PRICING_CARD_FILE} (21 findings). Fix these with the project's tokens and components:`,
	`- ${PRICING_CARD_FILE}:17:66 [color/hex] #4f46e5`,
	`- ${PRICING_CARD_FILE}:12:35 [color/tw-palette] border-indigo-500 → use border-primary`,
	`- ${PRICING_CARD_FILE}:12:53 [color/tw-palette] bg-indigo-50 → use bg-primary/10`,
	`- ${PRICING_CARD_FILE}:12:66 [spacing/arbitrary-px] p-[28px] → use p-7`,
	null,
	`- ${PRICING_CARD_FILE}:29:7 [element/raw-control] <button> → use <Button>`,
	`- ${PRICING_CARD_FILE}:32:39 [color/tw-palette] bg-indigo-600 → use bg-primary`,
	`- …and 6 more (run: npx marmoui drift ${PRICING_CARD_FILE})`,
	`If a value is intentional, add "// marmo-drift-ignore-next-line <rule>" above it.`,
];

/* ── Compact snippet for the toggle (hero, pricing). ── */

export const SNIPPET: Record<Side, string> = {
	before: `<div className="rounded-2xl ⟦bg-indigo-50⟧ ⟦p-[28px]⟧">
  <p className="⟦text-[40px]⟧ font-bold">$19</p>
  ⟦<button⟧ className="⟦bg-indigo-600⟧ ⟦py-[11px]⟧ text-white">
    Choose Pro
  ⟦</button>⟧
</div>`,
	after: `<div className="rounded-2xl ⟦bg-primary/10⟧ ⟦p-7⟧">
  <p className="⟦text-4xl⟧ font-bold">$19</p>
  ⟦<Button>⟧
    Choose Pro
  ⟦</Button>⟧
</div>`,
};

export const SNIPPET_FILE = 'components/plan-card.tsx';

/** Real scan of the snippet (warnings and errors; 1 info finding not shown). */
export const SNIPPET_SCAN = { before: 6, after: 0 } as const;

/** The hook output for the snippet, exactly as printed (0.3.0). */
export const SNIPPET_HOOK_LINES = [
	`Design drift in ${SNIPPET_FILE} (6 findings). Fix these with the project's tokens and components:`,
	`- ${SNIPPET_FILE}:3:29 [color/tw-palette] bg-indigo-50 → use bg-primary/10`,
	`- ${SNIPPET_FILE}:3:42 [spacing/arbitrary-px] p-[28px] → use p-7`,
	`- ${SNIPPET_FILE}:4:17 [type/arbitrary-size] text-[40px] → use text-4xl`,
	`- ${SNIPPET_FILE}:5:3 [element/raw-control] <button> → use <Button>`,
	`- ${SNIPPET_FILE}:5:22 [color/tw-palette] bg-indigo-600 → use bg-primary`,
	`- ${SNIPPET_FILE}:5:36 [spacing/arbitrary-px] py-[11px] → use py-2.5`,
];

/** One real line of that output, for tight spots. */
export const SNIPPET_HOOK_LINE = SNIPPET_HOOK_LINES[5].slice(2);

/**
 * Real terminal output of `npx marmoui drift --max-findings 0` on the whole
 * sloppy-app fixture (0.3.0). The "2 more rules" line replaces the last
 * two rows of the Top rules table; everything else is as printed.
 */
export const TERMINAL_LINES: { t: string; tone?: 'muted' | 'error' | 'strong' | 'ok' }[] = [
	{ t: '$ npx marmoui drift --max-findings 0', tone: 'strong' },
	{ t: 'Drift score 24/100 (heavy drift)', tone: 'strong' },
	{ t: '9 files · 429 lines · 5 error · 78 warn · 8 info · tokens: tokens (10 colors)', tone: 'muted' },
	{ t: '' },
	{ t: 'Top rules' },
	{ t: '  38    color/tw-palette          warn' },
	{ t: '  11    spacing/arbitrary-px      warn' },
	{ t: '  8     color/white-black         info', tone: 'muted' },
	{ t: '  7     element/raw-control       warn' },
	{ t: '  6     type/arbitrary-size       warn' },
	{ t: '  5     color/hex                 error', tone: 'error' },
	{ t: '  …     2 more rules', tone: 'muted' },
	{ t: '' },
	{ t: 'Worst files' },
	{ t: '  53    app/page.tsx' },
	{ t: '  23    components/pricing-card.tsx' },
	{ t: '  15    app/globals.css' },
	{ t: 'Wrote DRIFT.md', tone: 'ok' },
];

/* ── Score shift (ScoreShift) ── */

export type ShiftRow = { rule: string; severity: 'error' | 'warn'; before: number; after: number };

export type ScoreShiftData = {
	before: number;
	after: number;
	lines: number;
	rows: ShiftRow[];
	/** Short badge text, e.g. "Example". */
	label: string;
	/** One sentence under the visual that says where the numbers come from. */
	note: string;
};

/** Real: the fixture pricing card before and after its fix (marmoui 0.3.0). */
export const PRICING_CARD_SHIFT: ScoreShiftData = {
	before: PRICING_CARD_SCAN.before.score,
	after: PRICING_CARD_SCAN.after.score,
	lines: 41,
	rows: [
		{ rule: 'color/hex', severity: 'error', before: 1, after: 0 },
		{ rule: 'color/tw-palette', severity: 'warn', before: 12, after: 0 },
		{ rule: 'spacing/arbitrary-px', severity: 'warn', before: 5, after: 0 },
		{ rule: 'type/arbitrary-size', severity: 'warn', before: 2, after: 0 },
		{ rule: 'element/raw-control', severity: 'warn', before: 1, after: 0 },
	],
	label: 'Test fixture',
	note: `npx marmoui drift (0.3.0) on ${PRICING_CARD_FILE}, a deliberately messy test file we wrote, before and after the agent fixed it from DRIFT.md. Errors and warnings only; the 2 info findings weigh 0 in the score.`,
};

/* ── PR review (PRBeforeAfter). Illustrative human review. ── */

export type ReviewNit = { file: string; line: number; code: string; comment: string };

export const REVIEW_NITS: ReviewNit[] = [
	{
		file: 'app/settings/billing/page.tsx',
		line: 18,
		code: '<div className="⟦bg-blue-600⟧ rounded-lg">',
		comment: 'Wrong blue. We have bg-primary for this.',
	},
	{
		file: 'app/settings/billing/page.tsx',
		line: 24,
		code: '<section className="⟦p-[13px]⟧">',
		comment: "13px isn't on our spacing scale. p-3?",
	},
	{
		file: 'app/settings/billing/page.tsx',
		line: 41,
		code: '⟦<button⟧ onClick={save}>Save</button>',
		comment: 'Use our Button from components/ui, please. Same note as last week.',
	},
];
