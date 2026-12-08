import { cn } from '@/lib/utils';
import { PRICING_CARD_SHIFT, type ScoreShiftData } from './drift-examples';
import { heading, type Side } from './shared';

/** Score bands as published on /drift. */
function band(score: number) {
	if (score >= 90) return 'excellent';
	if (score >= 75) return 'good';
	if (score >= 50) return 'drifting';
	return 'heavy drift';
}

function ScoreBlock({ side, score }: { side: Side; score: number }) {
	return (
		<div className="min-w-0 flex-1">
			<p className="text-xs font-semibold text-ink-light">{side === 'before' ? 'Before' : 'After'}</p>
			<p
				className={cn(
					heading,
					'mt-1 text-5xl font-bold tracking-tight',
					side === 'before' ? 'text-ink-destructive' : 'text-ink-primary'
				)}
			>
				{score}
				<span className="text-base font-medium text-ink-light">/100</span>
			</p>
			<div className="mt-3 h-2 overflow-hidden rounded-full bg-bg" aria-hidden>
				<div
					className={cn('h-full rounded-full', side === 'before' ? 'bg-destructive-solid' : 'bg-primary-solid')}
					style={{ width: `${score}%` }}
				/>
			</div>
			<p className="mt-2 text-xs text-ink-light">{band(score)}</p>
		</div>
	);
}

/**
 * Drift score before → after with the per-rule counts that changed.
 * Defaults to the real fixture scan (PRICING_CARD_SHIFT).
 */
export function ScoreShift({ data = PRICING_CARD_SHIFT, className }: { data?: ScoreShiftData; className?: string }) {
	const totalBefore = data.rows.reduce((n, r) => n + r.before, 0);
	const totalAfter = data.rows.reduce((n, r) => n + r.after, 0);
	return (
		<figure className={cn('overflow-hidden rounded-xl border border-border-secondary bg-panel text-left', className)}>
			<figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border-secondary bg-bg px-4 py-2">
				<span className="text-xs font-semibold text-ink-dark">Drift score</span>
				<span className="rounded-full border border-border-secondary bg-panel px-2 py-0.5 text-xs font-medium text-ink-light">
					{data.label}
				</span>
			</figcaption>

			<div className="p-4 sm:p-6">
				<div className="flex items-center gap-4 sm:gap-6">
					<ScoreBlock side="before" score={data.before} />
					<span aria-hidden className={cn(heading, 'text-2xl font-bold text-ink-muted')}>
						→
					</span>
					<span className="sr-only">to</span>
					<ScoreBlock side="after" score={data.after} />
				</div>

				<table className="mt-6 w-full text-left text-sm">
					<caption className="sr-only">Findings by rule, before and after</caption>
					<thead>
						<tr className="border-b border-border-secondary text-xs text-ink-light">
							<th scope="col" className="py-2 pr-2 font-medium">
								Rule
							</th>
							<th scope="col" className="px-2 py-2 text-right font-medium">
								Before
							</th>
							<th scope="col" className="px-2 py-2 text-right font-medium">
								After
							</th>
							<th scope="col" className="py-2 pl-2 text-right font-medium">
								Change
							</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-border-secondary">
						{data.rows.map(r => (
							<tr key={r.rule}>
								<th scope="row" className="py-2 pr-2 font-mono text-xs font-normal text-ink-dark">
									{r.rule}
									{r.severity === 'error' && (
										<span className="ml-1.5 font-sans text-xs text-ink-destructive">error</span>
									)}
								</th>
								<td className="px-2 py-2 text-right font-mono text-xs text-ink">{r.before}</td>
								<td className="px-2 py-2 text-right font-mono text-xs text-ink">{r.after}</td>
								<td
									className={cn(
										'py-2 pl-2 text-right font-mono text-xs font-semibold',
										r.after < r.before ? 'text-ink-success' : 'text-ink-light'
									)}
								>
									{r.after - r.before === 0 ? '0' : `−${r.before - r.after}`}
								</td>
							</tr>
						))}
						<tr className="font-semibold">
							<th scope="row" className="py-2 pr-2 text-xs text-ink-dark">
								Total
							</th>
							<td className="px-2 py-2 text-right font-mono text-xs text-ink-dark">{totalBefore}</td>
							<td className="px-2 py-2 text-right font-mono text-xs text-ink-dark">{totalAfter}</td>
							<td className="py-2 pl-2 text-right font-mono text-xs text-ink-success">
								−{totalBefore - totalAfter}
							</td>
						</tr>
					</tbody>
				</table>

				<p className="mt-4 text-xs leading-relaxed text-ink-light">
					{data.note} {data.lines.toLocaleString('en-US')} lines scanned.
				</p>
			</div>
		</figure>
	);
}
