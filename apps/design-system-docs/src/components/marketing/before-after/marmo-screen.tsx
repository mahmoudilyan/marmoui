'use client';

import * as React from 'react';
import {
	Badge,
	Button,
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
	Input,
	Label,
} from '@marmoui/ui';
import { cn } from '@/lib/utils';
import { Marker } from './shared';

/**
 * The "With Marmo" half: the same billing card as drifted-screen.tsx, built
 * from real @marmoui/ui components and theme tokens. Props checked against
 * packages/ui/src/components (Button variant/size, Badge variant, Input size,
 * Card parts, Label htmlFor). Markers sit on the same spots as the numbered
 * findings on the "before" screen.
 */
export function MarmoBillingScreen({
	compact = false,
	markers = true,
	fill = false,
}: {
	/** Hide the form block, for tight spots (hero, toggle). */
	compact?: boolean;
	/** Show the numbered "fixed" markers. */
	markers?: boolean;
	/**
	 * Stretch to the parent's height and pin the footer to the bottom, so the
	 * card matches DriftedBillingScreen's size when they are overlaid
	 * (BeforeAfterSlider).
	 */
	fill?: boolean;
}) {
	const emailId = React.useId();
	return (
		<Card className={cn('relative', fill && 'flex h-full flex-col')}>
			{markers && <Marker n={3} side="after" className="-left-3 -top-3" />}
			<CardHeader className="flex-row items-center justify-between">
				<CardTitle className="text-base text-ink-dark">Billing</CardTitle>
				<Badge variant="success">Active</Badge>
			</CardHeader>

			<CardContent className="space-y-4">
				<div className="flex items-center justify-between gap-2 rounded border border-border-secondary bg-bg p-3">
					<div className="flex min-w-0 items-center gap-2">
						{markers && <Marker n={6} side="after" inline />}
						<div className="min-w-0">
							<p className="text-sm font-semibold text-ink-dark">Growth plan</p>
							<p className="truncate text-xs text-ink-light">$49 per month · renews Jan 8</p>
						</div>
					</div>
					<Button variant="secondary" size="sm" className="shrink-0">
						Upgrade
					</Button>
				</div>

				{!compact && (
					<div className="space-y-1.5">
						<div className="flex items-center gap-2">
							{markers && <Marker n={5} side="after" inline />}
							<Label htmlFor={emailId} className="text-ink">
								Billing email
							</Label>
						</div>
						<Input id={emailId} defaultValue="ops@acme.dev" />
					</div>
				)}
			</CardContent>

			<CardFooter className={cn('flex-wrap gap-2 border-t border-border-secondary', fill && 'mt-auto')}>
				<span className="flex items-center gap-1.5">
					{markers && <Marker n={2} side="after" inline />}
					<Button variant="link" size="sm" className="px-0">
						Download invoice
					</Button>
				</span>
				<span className="ml-auto flex gap-2">
					<Button variant="secondary" size="sm">
						Cancel
					</Button>
					<span className="flex items-center gap-1.5">
						{markers && <Marker n={1} side="after" inline />}
						<Button size="sm">Save changes</Button>
					</span>
				</span>
			</CardFooter>
			{markers && <Marker n={4} side="after" className="-bottom-3 -right-3" />}
		</Card>
	);
}
