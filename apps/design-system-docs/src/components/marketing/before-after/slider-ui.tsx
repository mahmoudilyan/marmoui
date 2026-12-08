'use client';

import { cn } from '@/lib/utils';
import { BeforeAfterSlider } from './before-after-slider';
import { BILLING_SCAN } from './drift-examples';
import { DriftedBillingScreen } from './drifted-screen';
import { MarmoBillingScreen } from './marmo-screen';
import { FindingsChip, SIDE_TITLE } from './shared';

/**
 * The billing card from BeforeAfterUI as a wipe: the drifted card (left,
 * "Without Marmo") over the @marmoui/ui card (right, "With Marmo"), at the
 * same width and stretched to the same height so the seam lines up.
 *
 * The numbered finding markers stay on the before side (`markers`), so the
 * legend on the page (BILLING_FINDINGS) still maps to the picture; the after
 * side stays clean.
 *
 * It opens at 56%, a little more of the drifted side, so the seam does not
 * rest on a line of text, and the hint then sweeps both ways.
 *
 * The findings chips show from sm up: on a phone, label plus chip on each side
 * would collide at the 50% split. The caption states both counts.
 */
export function SliderUI({
	className,
	markers = true,
	showCaption = true,
	hint = true,
}: {
	className?: string;
	/** Numbered finding markers on the "Without Marmo" card. */
	markers?: boolean;
	/** "Drag to compare" line under the frame. */
	showCaption?: boolean;
	/** One-time movement hint when the slider scrolls into view. */
	hint?: boolean;
}) {
	return (
		<div className={cn('w-full', className)}>
			<BeforeAfterSlider
				beforeLabel={SIDE_TITLE.before}
				afterLabel={SIDE_TITLE.after}
				beforeBadge={
					<span className="hidden sm:inline-flex">
						<FindingsChip side="before" count={BILLING_SCAN.findings} />
					</span>
				}
				afterBadge={
					<span className="hidden sm:inline-flex">
						<FindingsChip side="after" count={0} />
					</span>
				}
				label="Compare the card without and with Marmo"
				description={`Same billing card without Marmo (${BILLING_SCAN.findings} findings) and with Marmo (0 findings). Without Marmo: four different button styles, a hardcoded blue, off-scale padding, mismatched corner radii and an unstyled text field. With Marmo: one Button component in three variants, theme colors, spacing from the scale, one radius and a labelled Input. Use the slider to compare.`}
				defaultPosition={56}
				hint={hint}
				hintKey="marmo:slider-ui-hint"
				layerClassName="sm:p-6"
				before={
					<div className="mx-auto grid w-full min-w-0 max-w-lg grid-cols-1">
						<DriftedBillingScreen markers={markers} fill />
					</div>
				}
				after={
					<div className="mx-auto grid w-full min-w-0 max-w-lg grid-cols-1">
						<MarmoBillingScreen markers={false} fill />
					</div>
				}
			/>
			{showCaption && (
				<p className="mt-3 text-sm leading-relaxed text-ink">
					Drag to compare. Same card, rendered live: {BILLING_SCAN.findings} findings without Marmo, 0
					with.
				</p>
			)}
		</div>
	);
}
