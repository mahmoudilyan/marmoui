'use client';

import * as React from 'react';
import { SegmentedControl } from '@marmoui/ui';
import { cn } from '@/lib/utils';
import { BILLING_SCAN, SNIPPET, SNIPPET_HOOK_LINE, SNIPPET_SCAN } from './drift-examples';
import { DriftedBillingScreen } from './drifted-screen';
import { MarmoBillingScreen } from './marmo-screen';
import { FindingsChip, HighlightedCode, SideLabel, segmentedClass, type Side } from './shared';

const ITEMS = [
	{ value: 'before', label: 'Before' },
	{ value: 'after', label: 'After' },
];

/**
 * Compact Before | After switch for tight spots (hero, pricing).
 *
 * - `variant="ui"` swaps the rendered billing card (drifted vs @marmoui/ui).
 * - `variant="code"` swaps a short snippet (palette class, px value, raw
 *   <button> vs token, scale value, <Button>).
 *
 * Both sides sit in the same grid cell, so the height never jumps; the
 * hidden one is inert. The fade runs only with motion allowed
 * (motion-safe:), so prefers-reduced-motion gets an instant swap.
 * The control is SegmentedControl (Radix ToggleGroup): Tab to reach it,
 * arrow keys to move, Enter or Space to pick. A summary line under the
 * panel always states both sides, so the contrast is clear whichever side
 * is showing.
 */
export function BeforeAfterToggle({
	variant = 'ui',
	defaultSide = 'before',
	className,
}: {
	variant?: 'ui' | 'code';
	defaultSide?: Side;
	className?: string;
}) {
	const [side, setSide] = React.useState<Side>(defaultSide);
	const panelId = React.useId();

	const beforeCount = variant === 'ui' ? `${BILLING_SCAN.findings} findings` : `${SNIPPET_SCAN.before} findings`;
	const afterCount = variant === 'ui' ? '0 findings' : `${SNIPPET_SCAN.after} findings`;

	return (
		<div className={cn('w-full', className)}>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div role="group" aria-label="Show the screen without or with Marmo">
					<SegmentedControl
						items={ITEMS}
						value={side}
						onValueChange={v => {
							// Radix ToggleGroup emits '' when the active item is clicked again.
							if (v === 'before' || v === 'after') setSide(v);
						}}
						className={segmentedClass}
					/>
				</div>
				<FindingsChip side={side} count={0} label={side === 'before' ? beforeCount : afterCount} />
			</div>

			<div
				id={panelId}
				className="mt-3 grid overflow-hidden rounded-xl border border-border-secondary bg-bg"
			>
				{(['before', 'after'] as const).map(s => {
					const active = s === side;
					return (
						<div
							key={s}
							inert={!active}
							className={cn(
								'col-start-1 row-start-1 min-w-0 p-4 motion-safe:transition-opacity motion-safe:duration-300',
								active ? 'opacity-100' : 'pointer-events-none opacity-0'
							)}
						>
							<div className="mb-3">
								<SideLabel side={s} />
							</div>
							{variant === 'ui' ? (
								<div inert>
									{s === 'before' ? (
										<DriftedBillingScreen compact markers={false} />
									) : (
										<MarmoBillingScreen compact markers={false} />
									)}
								</div>
							) : (
								<pre className="overflow-x-auto rounded-lg border border-border-secondary bg-panel p-4 font-mono text-xs leading-relaxed text-ink">
									<HighlightedCode side={s} code={SNIPPET[s]} />
								</pre>
							)}
						</div>
					);
				})}
			</div>

			<p className="mt-2 text-xs leading-relaxed text-ink-light" aria-live="polite">
				<span className="sr-only">Showing {side === 'before' ? 'without Marmo' : 'with Marmo'}. </span>
				{variant === 'ui' ? (
					<>
						Without Marmo: {BILLING_SCAN.findings} findings. With Marmo: 0. Same screen.
					</>
				) : (
					<>
						The hook tells the agent: <code className="font-mono text-ink">{SNIPPET_HOOK_LINE}</code>.
						Findings: {SNIPPET_SCAN.before} before, {SNIPPET_SCAN.after} after.
					</>
				)}
			</p>
		</div>
	);
}
