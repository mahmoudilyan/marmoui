'use client';

import * as React from 'react';
import { SegmentedControl } from '@marmoui/ui';
import { cn } from '@/lib/utils';
import { CodePanel } from '@/components/marketing/code-panel';
import {
	HOOK_LINES,
	PRICING_CARD_AFTER,
	PRICING_CARD_BEFORE,
	PRICING_CARD_DRIFT_MD_ROWS,
	PRICING_CARD_FILE,
	PRICING_CARD_SCAN,
} from './drift-examples';
import {
	Caption,
	Chip,
	FindingsChip,
	HighlightedCode,
	ScoreChip,
	SideLabel,
	segmentedClass,
	stripMarks,
	type Side,
} from './shared';

const SIDE_ITEMS = [
	{ value: 'before', label: 'Without Marmo' },
	{ value: 'after', label: 'With Marmo' },
];

/**
 * The agent's code before (drift underlined) and after (tokens and
 * components highlighted), with the DRIFT.md rows that flagged it and,
 * optionally, the hook text the agent sees in Claude Code.
 * All of it is real 0.3.0 output on the sloppy-app test fixture.
 *
 * Below md the two files would stack into one very long column, so a
 * Without | With switch shows one at a time; from md up both sit side by
 * side and the switch is hidden. The code is never wiped or clipped: lines
 * do not align between the two files.
 */
export function BeforeAfterCode({
	className,
	showHook = true,
	showCaption = true,
}: {
	className?: string;
	/** Show "What the agent sees in Claude Code" next to DRIFT.md. */
	showHook?: boolean;
	showCaption?: boolean;
}) {
	const { before, after } = PRICING_CARD_SCAN;
	const [side, setSide] = React.useState<Side>('before');
	return (
		<div className={cn('w-full', className)}>
			<div className="mb-4 md:hidden" role="group" aria-label="Show the file without or with Marmo">
				<SegmentedControl
					items={SIDE_ITEMS}
					value={side}
					onValueChange={v => {
						// Radix ToggleGroup emits '' when the active item is clicked again.
						if (v === 'before' || v === 'after') setSide(v);
					}}
					className={segmentedClass}
				/>
			</div>
			<div className="grid gap-4 md:grid-cols-2 md:gap-6">
				<div className={cn('min-w-0', side !== 'before' && 'hidden md:block')}>
					<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
						<SideLabel side="before">Without Marmo: what the agent wrote</SideLabel>
						<span className="flex gap-1.5">
							<FindingsChip side="before" count={before.findings} />
							<ScoreChip side="before" score={before.score} />
						</span>
					</div>
					<CodePanel label={PRICING_CARD_FILE} code={stripMarks(PRICING_CARD_BEFORE)} copy={false} wrap className="[&_pre]:text-xs">
						<HighlightedCode side="before" code={PRICING_CARD_BEFORE} />
					</CodePanel>
				</div>
				<div className={cn('min-w-0', side !== 'after' && 'hidden md:block')}>
					<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
						<SideLabel side="after">With Marmo: fixed from DRIFT.md</SideLabel>
						<span className="flex gap-1.5">
							<FindingsChip side="after" count={after.findings} />
							<ScoreChip side="after" score={after.score} />
						</span>
					</div>
					<CodePanel label={PRICING_CARD_FILE} code={stripMarks(PRICING_CARD_AFTER)} copy={false} wrap className="[&_pre]:text-xs">
						<HighlightedCode side="after" code={PRICING_CARD_AFTER} />
					</CodePanel>
				</div>
			</div>

			<div className={cn('mt-4 grid gap-4 md:mt-6 md:gap-6', showHook && 'lg:grid-cols-2')}>
				<div className="min-w-0">
					<p className="mb-2 text-xs font-semibold text-ink-dark">What flagged it: DRIFT.md</p>
					<div className="overflow-hidden rounded-lg border border-border-secondary bg-panel">
						<p className="border-b border-border-secondary bg-bg px-4 py-2 font-mono text-xs font-medium text-ink-light">
							### {PRICING_CARD_FILE} ({before.findings})
						</p>
						<table className="w-full text-left text-xs">
							<caption className="sr-only">DRIFT.md rows for {PRICING_CARD_FILE}</caption>
							<thead>
								<tr className="border-b border-border-secondary text-ink-light">
									<th scope="col" className="px-3 py-2 font-medium">
										Line
									</th>
									<th scope="col" className="px-3 py-2 font-medium">
										Rule
									</th>
									<th scope="col" className="px-3 py-2 font-medium">
										Value → suggestion
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border-secondary">
								{PRICING_CARD_DRIFT_MD_ROWS.map(r => (
									<tr key={r.line} className="align-top">
										<td className="px-3 py-1.5 font-mono text-ink-light">{r.line}</td>
										<td
											className={cn(
												'px-3 py-1.5 font-mono',
												r.severity === 'error' ? 'text-ink-destructive' : 'text-ink'
											)}
										>
											{r.rule.split('/').map((part, i) => (
												<span key={part}>
													{i > 0 && (
														<>
															/<wbr />
														</>
													)}
													{part}
												</span>
											))}
											{r.severity === 'error' && <span className="ml-1 font-sans">(error)</span>}
										</td>
										<td className="px-3 py-1.5">
											<span className="flex flex-wrap items-center gap-1">
												<Chip side="before">{r.value}</Chip>
												<span aria-hidden className="text-ink-light">
													→
												</span>
												<span className="sr-only">use</span>
												{r.suggestion === '-' ? (
													<span className="text-ink-light">a color token</span>
												) : (
													<Chip side="after">{r.suggestion}</Chip>
												)}
											</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<p className="border-t border-border-secondary px-4 py-2 text-xs text-ink-light">
							…{before.findings - PRICING_CARD_DRIFT_MD_ROWS.length} more rows. The file also has a
							Severity column.
						</p>
					</div>
				</div>
				{showHook && (
					// The hook text repeats DRIFT.md's rows; on phones it stays out of the long column.
					<div className="hidden min-w-0 md:block">
						<p className="mb-2 text-xs font-semibold text-ink-dark">What the agent sees in Claude Code</p>
						<CodePanel
							label="marmoui hook · exit 2"
							code={HOOK_LINES.filter(Boolean).join('\n')}
							copy={false}
							wrap
							className="[&_pre]:text-xs"
						>
							{HOOK_LINES.map((line, i) =>
								line === null ? (
									<span key={i} className="block text-ink-light">
										[9 lines trimmed]
									</span>
								) : (
									<span key={i} className={cn('block', i === 0 ? 'font-semibold text-ink-dark' : 'text-ink')}>
										{line}
									</span>
								)
							)}
						</CodePanel>
						<p className="mt-2 text-xs leading-relaxed text-ink-light">
							The hook lists errors and warnings only, so it counts 21; DRIFT.md also lists 2 info
							findings. The agent reads this, fixes the lines and keeps going. Cursor and Codex get the
							same list from DRIFT.md and the GitHub Action.
						</p>
					</div>
				)}
			</div>

			{showCaption && (
				<Caption>
					Real output of marmoui 0.3.0 on {PRICING_CARD_FILE} from our messy test app: {before.findings}{' '}
					findings before ({before.errors} error, {before.warnings} warnings, {before.info} info), none
					after.
				</Caption>
			)}
		</div>
	);
}
