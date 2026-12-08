'use client';

import * as React from 'react';
import { Badge, SegmentedControl } from '@marmoui/ui';
import { MdCancel, MdChatBubbleOutline, MdPushPin, MdWarningAmber } from 'react-icons/md';
import { cn } from '@/lib/utils';
import { EXAMPLE_PR_COMMENT } from '@/app/(marketing)/drift/example-pr-comment';
import { REVIEW_NITS } from './drift-examples';
import { Caption, Chip, HighlightedCode, Pane, type Side } from './shared';

const SIDE_ITEMS = [
	{ value: 'before', label: 'Without Marmo' },
	{ value: 'after', label: 'With Marmo' },
];

type Annotation = { file: string; line: string; rule: string; value: string; suggestion: string };

/**
 * Reads the summary and the new-findings table out of the real example PR
 * comment (drift/example-pr-comment.ts), so this visual and /drift never
 * disagree.
 */
function parseComment(md: string) {
	const score = md.match(/\*\*Drift score: (\d+)\/100\*\* \((.+?)\)/);
	const counts = md.match(/^(\d+) new · (\d+) baselined · (\d+) fixed since baseline/m);
	const rows: Annotation[] = md
		.split('\n')
		.filter(l => l.startsWith('| `'))
		.map(l => {
			const cells = l
				.split('|')
				.slice(1, -1)
				.map(c => c.trim().replace(/`/g, ''));
			const [loc = '', , rule = '', value = '', suggestion = ''] = cells;
			const at = loc.lastIndexOf(':');
			return {
				file: loc.slice(0, at).split('/').pop() ?? loc,
				line: loc.slice(at + 1),
				rule,
				value,
				suggestion,
			};
		});
	return {
		score: score?.[1] ?? '63',
		delta: score?.[2] ?? '▼ -9 vs base branch 72',
		newCount: Number(counts?.[1] ?? rows.length),
		baselined: Number(counts?.[2] ?? 0),
		fixed: Number(counts?.[3] ?? 0),
		rows,
	};
}

const comment = parseComment(EXAMPLE_PR_COMMENT);

/**
 * A pull-request review without Marmo (a person leaving the same nits again)
 * next to the same review with Drift Gate (a failing check, line
 * annotations and one sticky comment that counts only new drift).
 *
 * Below md a Without | With switch shows one pane at a time instead of two
 * long stacked panes; from md up both sit side by side.
 */
export function PRBeforeAfter({ className, annotations = 3 }: { className?: string; annotations?: number }) {
	const shown = comment.rows.slice(0, annotations);
	const [side, setSide] = React.useState<Side>('before');
	return (
		<div className={cn('w-full', className)}>
			<div className="mb-4 md:hidden" role="group" aria-label="Show the review without or with Marmo">
				<SegmentedControl
					items={SIDE_ITEMS}
					value={side}
					onValueChange={v => {
						// Radix ToggleGroup emits '' when the active item is clicked again.
						if (v === 'before' || v === 'after') setSide(v);
					}}
					className="bg-bg"
				/>
			</div>
			<div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
				<Pane
					side="before"
					className={cn(side !== 'before' && 'hidden md:flex')}
					title="Without Marmo: you review every pixel"
					meta={<span className="text-xs font-medium text-ink-destructive">Changes requested</span>}
				>
					<ul className="divide-y divide-border-secondary">
						{REVIEW_NITS.map(nit => (
							<li key={nit.line} className="p-4">
								<p className="font-mono text-xs text-ink-light">
									{nit.file}:{nit.line}
								</p>
								<pre className="mt-2 overflow-x-auto rounded border border-border-secondary bg-bg px-3 py-2 font-mono text-xs leading-relaxed text-ink">
									<HighlightedCode side="before" code={nit.code} />
								</pre>
								<div className="mt-3 flex gap-2.5">
									<span
										aria-hidden
										className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-bg text-xs font-semibold text-ink"
									>
										You
									</span>
									<p className="text-sm leading-relaxed text-ink-dark">
										<span className="sr-only">You commented: </span>
										{nit.comment}
									</p>
								</div>
							</li>
						))}
					</ul>
					<p className="flex items-center gap-2 border-t border-border-secondary bg-bg px-4 py-3 text-xs text-ink-light">
						<MdChatBubbleOutline className="size-4 shrink-0" aria-hidden />
						{REVIEW_NITS.length} comments on one PR. Whatever you miss gets merged.
					</p>
				</Pane>

				<Pane
					side="after"
					className={cn(side !== 'after' && 'hidden md:flex')}
					title="With Marmo: Drift Gate checks the PR"
					meta={<span className="text-xs font-medium text-ink-light">You review the logic</span>}
				>
					<div className="space-y-4 p-4">
						{/* The check */}
						<div className="rounded border border-border-secondary">
							<div className="flex items-start gap-2.5 px-3 py-2.5">
								<MdCancel className="mt-0.5 size-4 shrink-0 text-ink-destructive" aria-hidden />
								<div className="min-w-0">
									<p className="text-sm font-semibold text-ink-dark">
										Marmo Drift Gate
										<span className="font-normal text-ink-destructive">
											{' '}
											failed: {comment.newCount} new findings
										</span>
									</p>
									<p className="mt-0.5 text-xs text-ink-light">
										fail-on: warn · annotations on the changed lines
									</p>
								</div>
							</div>
							<ul className="divide-y divide-border-secondary border-t border-border-secondary">
								{shown.map((a, i) => (
									<li key={i} className="flex items-start gap-2.5 px-3 py-2">
										<MdWarningAmber className="mt-0.5 size-4 shrink-0 text-ink-warning" aria-hidden />
										<div className="min-w-0 text-xs leading-relaxed">
											<p className="font-mono text-ink-light">
												{a.file}:{a.line} · {a.rule}
											</p>
											<p className="mt-0.5 flex flex-wrap items-center gap-1.5">
												<Chip side="before">{a.value}</Chip>
												<span aria-hidden className="text-ink-light">
													→
												</span>
												<span className="sr-only">use</span>
												<Chip side="after">{a.suggestion}</Chip>
											</p>
										</div>
									</li>
								))}
							</ul>
						</div>

						{/* The sticky comment */}
						<div className="rounded border border-border-secondary">
							<div className="flex items-center justify-between gap-2 border-b border-border-secondary bg-bg px-3 py-2">
								<p className="flex items-center gap-1.5 text-xs font-semibold text-ink-dark">
									<MdPushPin className="size-3.5 text-ink-light" aria-hidden />
									Marmo drift report
								</p>
								<Badge variant="normal" size="sm">
									Pro
								</Badge>
							</div>
							<div className="px-3 py-3">
								<p className="text-sm text-ink-dark">
									<span className="font-semibold">Drift score {comment.score}/100</span>{' '}
									<span className="text-ink-destructive">({comment.delta})</span>
								</p>
								<dl className="mt-3 grid grid-cols-3 gap-2 text-center">
									{[
										{ label: 'new', value: comment.newCount, cls: 'text-ink-destructive' },
										{ label: 'baselined', value: comment.baselined, cls: 'text-ink-light' },
										{ label: 'fixed', value: comment.fixed, cls: 'text-ink-success' },
									].map(s => (
										<div key={s.label} className="rounded bg-bg px-2 py-2">
											<dt className="text-xs text-ink-light">{s.label}</dt>
											<dd className={cn('font-mono text-base font-semibold', s.cls)}>{s.value}</dd>
										</div>
									))}
								</dl>
								<p className="mt-3 text-xs leading-relaxed text-ink">
									The {comment.baselined} old findings are in the baseline and don&apos;t fail the
									check. Only the {comment.newCount} new ones do. One comment, updated on every push.
								</p>
							</div>
						</div>
					</div>
				</Pane>
			</div>

			<Caption>
				Left: an illustration of a manual review. Right: the comment is rendered by the Pro formatter
				from a real scan of an open-source starter, with file paths shortened; which findings count as
				new, and the base-branch score, are illustrative. The failing check and annotations are free. The baseline (only new
				drift fails) and the sticky comment are Pro.
			</Caption>
		</div>
	);
}
