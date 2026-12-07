'use client';

import { cn } from '@/lib/utils';
import { CopyButton } from '@/components/copy-button';

/**
 * Light, token-styled code panel used on the Drift Gate marketing pages
 * (/drift, /claim). A header bar carries the label and an optional copy
 * button; the body is a scrollable <pre>. Colours come from the design
 * tokens only (bg-panel / bg-bg / border-border-secondary / text-ink-*),
 * so the page passes `marmoui drift` itself.
 */
export function CodePanel({
	label,
	code,
	copy = true,
	className,
	children,
}: {
	/** Short label shown in the header bar, e.g. "terminal" or "Example output". */
	label: string;
	/** Text that the copy button copies. Also rendered when `children` is absent. */
	code: string;
	/** Show the copy button. Defaults to true. */
	copy?: boolean;
	className?: string;
	/** Optional rich rendering of the code (e.g. coloured terminal lines). */
	children?: React.ReactNode;
}) {
	return (
		<div
			className={cn(
				'overflow-hidden rounded-[12px] border border-border-secondary bg-panel text-left',
				className
			)}
		>
			<div className="flex items-center justify-between gap-3 border-b border-border-secondary bg-bg px-4 py-1.5">
				<p className="font-mono text-[12px] font-medium text-ink-light">{label}</p>
				{copy ? <CopyButton value={code} className="size-8" /> : <span className="h-8" />}
			</div>
			<pre className="overflow-x-auto p-4 font-mono text-[13px] leading-[1.7] text-ink">
				{children ?? <code>{code}</code>}
			</pre>
		</div>
	);
}

/**
 * One-line shell command with a copy button, used as a primary CTA
 * ("npx marmoui drift"). Renders as a bordered pill sized like a button.
 */
export function CopyCommand({ command, className }: { command: string; className?: string }) {
	return (
		<div
			className={cn(
				'inline-flex h-12 max-w-full items-center gap-2 rounded-[6px] border border-border-secondary bg-panel pl-4 pr-1.5',
				className
			)}
		>
			<code className="min-w-0 truncate font-mono text-[15px] text-ink-dark">
				<span className="select-none text-ink-light">$ </span>
				{command}
			</code>
			<CopyButton value={command} className="size-9 shrink-0" />
		</div>
	);
}
