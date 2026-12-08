import { cn } from '@/lib/utils';

/**
 * Small building blocks shared by the before/after visuals.
 * Token classes only (bg-panel, bg-bg, border-border-secondary, text-ink-*,
 * *-destructive-*, *-primary-*), so these files scan clean with
 * `npx marmoui drift`. The deliberately bad "before" values live in
 * drifted-screen.tsx and drift-examples.ts, which opt out of the scan.
 */

export type Side = 'before' | 'after';

/** Section and pane headings use the same face as the /drift page. */
export const heading = "font-['Plus_Jakarta_Sans',sans-serif]";

/** Default pane titles, from the messaging deck (§5, "Make the effect visible"). */
export const SIDE_TITLE: Record<Side, string> = {
	before: 'Without Marmo',
	after: 'With Marmo',
};

/** Small pill that says which side of the comparison a pane shows. */
export function SideLabel({
	side,
	children,
	dot = true,
}: {
	side: Side;
	children?: React.ReactNode;
	/** Coloured dot before the text. */
	dot?: boolean;
}) {
	return (
		<span
			className={cn(
				'inline-flex items-center gap-1.5 text-xs font-semibold',
				side === 'before' ? 'text-ink-destructive' : 'text-ink-primary'
			)}
		>
			{dot && (
				<span
					aria-hidden
					className={cn(
						'size-1.5 shrink-0 rounded-full',
						side === 'before' ? 'bg-destructive-solid' : 'bg-primary-solid'
					)}
				/>
			)}
			{children ?? SIDE_TITLE[side]}
		</span>
	);
}

/** "23 findings" / "0 findings" chip in a pane header. */
export function FindingsChip({ side, count, label }: { side: Side; count: number; label?: string }) {
	const text = label ?? `${count} ${count === 1 ? 'finding' : 'findings'}`;
	return (
		<span
			className={cn(
				'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-mono text-xs font-medium',
				side === 'before'
					? 'bg-destructive-muted text-ink-destructive'
					: 'bg-primary-muted text-ink-primary'
			)}
		>
			{text}
		</span>
	);
}

/** Score out of 100, coloured by side. */
export function ScoreChip({ side, score }: { side: Side; score: number }) {
	return (
		<span
			className={cn(
				'inline-flex shrink-0 items-baseline gap-0.5 rounded-full px-2 py-0.5 font-mono text-xs font-semibold',
				side === 'before'
					? 'bg-destructive-muted text-ink-destructive'
					: 'bg-primary-muted text-ink-primary'
			)}
		>
			{score}
			<span className="font-normal opacity-70">/100</span>
		</span>
	);
}

/**
 * Light frame with a header bar, matching CodePanel on /drift: label on the
 * left, a meta slot (chip) on the right, content below.
 */
export function Pane({
	side,
	title,
	meta,
	className,
	bodyClassName,
	children,
}: {
	side: Side;
	title?: React.ReactNode;
	meta?: React.ReactNode;
	className?: string;
	bodyClassName?: string;
	children: React.ReactNode;
}) {
	return (
		<figure
			className={cn(
				'flex min-w-0 flex-col overflow-hidden rounded-xl border bg-panel text-left',
				side === 'before' ? 'border-border-secondary' : 'border-border-primary',
				className
			)}
		>
			<figcaption className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border-secondary bg-bg px-4 py-2">
				<SideLabel side={side}>{title}</SideLabel>
				{meta}
			</figcaption>
			<div className={cn('min-w-0 flex-1', bodyClassName)}>{children}</div>
		</figure>
	);
}

/**
 * Numbered callout on the rendered screens. Red on the "before" screen (a
 * finding), primary on the "after" screen (the same spot, fixed). White
 * numerals on a solid dot so they stay readable at any width.
 *
 * - `inline` sits in the flow next to the element it marks, so it never
 *   covers text.
 * - Without `inline` it is absolutely positioned; use it only on the card
 *   corners, outside the card edge.
 *
 * Decorative: the legend under the screens carries the same information as
 * text.
 */
export function Marker({
	n,
	side,
	inline = false,
	className,
}: {
	n: number;
	side: Side;
	inline?: boolean;
	className?: string;
}) {
	return (
		<span
			aria-hidden
			className={cn(
				'pointer-events-none z-10 inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-primary-contrast ring-2 ring-panel',
				!inline && 'absolute',
				side === 'before' ? 'bg-destructive-solid' : 'bg-primary-solid',
				className
			)}
		>
			{n}
		</span>
	);
}

/** Inline code chip used in legends and captions. */
export function Chip({ side, children }: { side?: Side; children: React.ReactNode }) {
	return (
		<code
			className={cn(
				'rounded-sm px-1 py-px font-mono text-xs',
				side === 'before' && 'bg-destructive-muted text-ink-destructive',
				side === 'after' && 'bg-primary-muted text-ink-primary',
				!side && 'bg-bg text-ink-dark'
			)}
		>
			{children}
		</code>
	);
}

/**
 * className for SegmentedControl on the before/after switches. The control's
 * own selected style (data-[state=on]:bg-background) is a shadcn name this app
 * never generates, so both segments rendered as identical secondary buttons.
 * These variants restyle the segments: the selected one is a raised panel
 * with a primary border and text, the other is muted text on the track.
 *
 * The ink and panel colours come from @marmoui/ui's stylesheet, not this
 * app's Tailwind theme, so Tailwind cannot build variants of them by name;
 * the variants read the same tokens through their CSS variables instead.
 */
export const segmentedClass = cn(
	'h-auto gap-1 rounded-lg border border-border-secondary bg-bg p-1',
	'[&>[data-state=off]]:border-transparent [&>[data-state=off]]:bg-transparent [&>[data-state=off]]:text-(--color-ink-light) [&>[data-state=off]]:shadow-none [&>[data-state=off]:hover]:text-(--color-ink-dark)',
	'[&>[data-state=on]]:border-(--color-border-primary) [&>[data-state=on]]:bg-(--color-panel) [&>[data-state=on]]:text-(--color-ink-primary) [&>[data-state=on]]:shadow-sm'
);

/** Muted note under a visual ("Example", "Real output of marmoui 0.3.0 …"). */
export function Caption({ children, className }: { children: React.ReactNode; className?: string }) {
	return <p className={cn('mt-3 text-left text-xs leading-relaxed text-ink-light', className)}>{children}</p>;
}

/**
 * Renders a code string where ⟦…⟧ marks a span to highlight: drift on the
 * "before" side, the token or component that replaced it on the "after" side.
 */
export function HighlightedCode({ code, side }: { code: string; side: Side }) {
	const parts = code.split(/⟦(.+?)⟧/g);
	return (
		<code>
			{parts.map((part, i) =>
				i % 2 === 1 ? (
					<mark
						key={i}
						className={cn(
							'rounded-sm px-0.5',
							side === 'before'
								? 'bg-destructive-muted text-ink-destructive underline decoration-wavy decoration-1 underline-offset-4'
								: 'bg-primary-muted text-ink-primary'
						)}
					>
						{part}
					</mark>
				) : (
					<span key={i}>{part}</span>
				)
			)}
		</code>
	);
}

/** Plain text of a ⟦…⟧-marked code string, for the copy button. */
export function stripMarks(code: string) {
	return code.replace(/[⟦⟧]/g, '');
}
