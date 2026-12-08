/**
 * Before/after visuals that show what Marmo changes, for the marketing pages.
 *
 * - BeforeAfterUI: the same billing screen rendered twice, drifted vs @marmoui/ui, with numbered findings.
 * - BeforeAfterCode: the agent's code before/after, the DRIFT.md rows and the hook text.
 * - ScoreShift: drift score before → after with per-rule counts (real fixture scan).
 * - PRBeforeAfter: manual review nits vs the Drift Gate check and sticky comment.
 * - BeforeAfterToggle: compact Before | After switch (UI or code) for the hero and pricing.
 * - BeforeAfterSlider: generic wipe comparison (drag or keyboard) of two same-size layers.
 * - SliderUI: the billing card as a wipe, drifted (with markers) vs @marmoui/ui.
 *
 * The deliberately bad "before" values live only in drifted-screen.tsx and
 * drift-examples.ts, which carry marmo-drift-ignore-file.
 */
export { BeforeAfterUI } from './before-after-ui';
export { BeforeAfterCode } from './before-after-code';
export { ScoreShift } from './score-shift';
export { PRBeforeAfter } from './pr-before-after';
export { BeforeAfterToggle } from './before-after-toggle';
export { BeforeAfterSlider } from './before-after-slider';
export { SliderUI } from './slider-ui';
export { DriftedBillingScreen } from './drifted-screen';
export { MarmoBillingScreen } from './marmo-screen';
export {
	BILLING_FINDINGS,
	BILLING_SCAN,
	PRICING_CARD_SHIFT,
	type ScoreShiftData,
	type ScreenFinding,
} from './drift-examples';
export type { Side } from './shared';
