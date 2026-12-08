'use client';

import * as React from 'react';
import { SegmentedControl } from '@marmoui/ui';
import { MdCheck, MdClose } from 'react-icons/md';
import { cn } from '@/lib/utils';
import { SideLabel, type Side } from '@/components/marketing/before-after/shared';
import { PRO_DIFF } from '@/components/marketing/marketing-examples';

const ITEMS = [
	{ value: 'before', label: 'Free rules' },
	{ value: 'after', label: 'With Pro' },
];

const TITLE: Record<Side, string> = {
	before: 'Free: built-in rules on a repo with old drift',
	after: 'Pro: baseline and your own components',
};

/**
 * Compact before/after for /pricing: the same pull request checked with the
 * free rules and with Pro. Shows the two things Pro changes: the baseline
 * (only new drift fails) and the component map (your own Button is enforced).
 *
 * Both sides share one grid cell, so the height never jumps; the hidden side
 * is inert. The fade only runs with motion allowed.
 */
export function ProBeforeAfter({ className }: { className?: string }) {
	const [side, setSide] = React.useState<Side>('before');

	return (
		<div className={cn('w-full', className)}>
			<div className="flex justify-center">
				<div role="group" aria-label="Compare the free rules with Pro">
					<SegmentedControl
						items={ITEMS}
						value={side}
						onValueChange={v => {
							// Radix ToggleGroup emits '' when the active item is clicked again.
							if (v === 'before' || v === 'after') setSide(v);
						}}
						className="bg-bg"
					/>
				</div>
			</div>

			<div className="mt-4 grid overflow-hidden rounded-xl border border-border-secondary bg-panel">
				{(['before', 'after'] as const).map(s => {
					const active = s === side;
					const data = s === 'before' ? PRO_DIFF.free : PRO_DIFF.pro;
					return (
						<div
							key={s}
							inert={!active}
							className={cn(
								'col-start-1 row-start-1 min-w-0 p-5 motion-safe:transition-opacity motion-safe:duration-300',
								active ? 'opacity-100' : 'pointer-events-none opacity-0'
							)}
						>
							<SideLabel side={s}>{TITLE[s]}</SideLabel>
							<dl className="mt-4 grid gap-4 md:grid-cols-2">
								<div className="rounded-lg border border-border-secondary bg-bg p-4">
									<dt className="text-xs font-semibold text-ink-light">CI check on the pull request</dt>
									<dd className="mt-2">
										<p className="flex items-start gap-2 font-mono text-sm text-ink-dark">
											<MdClose className="mt-0.5 size-4 shrink-0 text-ink-destructive" aria-hidden />
											{data.check}
										</p>
										<p className="mt-2 text-sm leading-relaxed text-ink-light">{data.checkNote}</p>
									</dd>
								</div>
								<div className="rounded-lg border border-border-secondary bg-bg p-4">
									<dt className="text-xs font-semibold text-ink-light">Your own component</dt>
									<dd className="mt-2">
										<p className="flex items-start gap-2 font-mono text-sm text-ink-dark">
											{s === 'after' ? (
												<MdCheck className="mt-0.5 size-4 shrink-0 text-ink-success" aria-hidden />
											) : (
												<MdClose className="mt-0.5 size-4 shrink-0 text-ink-light" aria-hidden />
											)}
											{data.component}
										</p>
										<p className="mt-2 break-words text-sm leading-relaxed text-ink-light">
											{data.componentNote}
										</p>
									</dd>
								</div>
							</dl>
						</div>
					);
				})}
			</div>
			<p className="mt-2 text-center text-xs leading-relaxed text-ink-light" aria-live="polite">
				<span className="sr-only">Showing {side === 'before' ? 'the free rules' : 'Pro'}. </span>
				Free, with --fail-on warn: the check fails on all 45 findings, old and new. Pro: it fails only
				on the 12 this PR adds, and your own Button is enforced. Counts are illustrative, from the example PR comment on
				the Drift Gate page.
			</p>
		</div>
	);
}
