'use client';

import { Badge, Button, Input } from '@marmoui/ui';
import { cn } from '@/lib/utils';
import { BILLING_FINDINGS, BILLING_SCAN } from './drift-examples';
import { DriftedBillingScreen } from './drifted-screen';
import { MarmoBillingScreen } from './marmo-screen';
import { Caption, Chip, FindingsChip, Marker, Pane } from './shared';
import { SliderUI } from './slider-ui';

/**
 * A strip of the design system the rest of the app already uses (real
 * @marmoui/ui Button, Input and Badge). Drift only shows against a
 * reference, so the strip sits above both screens: the left card clashes
 * with it, the right card matches it.
 */
function SystemStrip() {
	return (
		<div className="mb-4 rounded-xl border border-border-secondary bg-panel px-4 py-3 md:mb-6">
			<p className="text-xs font-semibold text-ink-dark">
				Your app today: the Settings page, already on your design system
			</p>
			<div inert className="mt-3 flex flex-wrap items-center gap-2">
				<Button size="sm">Save</Button>
				<Button variant="secondary" size="sm">
					Cancel
				</Button>
				<Button variant="link" size="sm" className="px-0">
					View history
				</Button>
				<Badge variant="success">Active</Badge>
				<Input aria-label="Example field" defaultValue="team@acme.dev" className="w-48 max-w-full" />
			</div>
		</div>
	);
}

/**
 * Side-by-side rendered UI (stacked on mobile). Left: a billing card the way
 * an agent ships it with nothing checking. Right: the same card built with
 * @marmoui/ui components and tokens. Numbered markers on both screens map
 * to the legend below, so the effect is visible at a glance.
 *
 * Both screens are inert: they are pictures of an app, not controls on this
 * page. The legend carries the same information as text.
 */
export function BeforeAfterUI({
	className,
	showLegend = true,
	showCaption = true,
	layout = 'side-by-side',
}: {
	className?: string;
	/**
	 * `side-by-side`: two panes (stacked on mobile). `slider`: one frame with
	 * a draggable divider (SliderUI); the before side keeps its markers, so
	 * the legend still maps to the picture.
	 */
	layout?: 'side-by-side' | 'slider';
	/** Numbered list of what changed, under the screens. */
	showLegend?: boolean;
	/** Source note under the legend. */
	showCaption?: boolean;
}) {
	return (
		<div className={cn('w-full', className)}>
			<SystemStrip />
			{layout === 'slider' ? (
				<SliderUI className="mx-auto max-w-3xl" />
			) : (
				<div className="grid items-start gap-4 md:grid-cols-2 md:gap-6">
					<Pane
						side="before"
						title="Without Marmo: the agent's new Billing card"
						meta={<FindingsChip side="before" count={BILLING_SCAN.findings} />}
						bodyClassName="bg-bg p-4 sm:p-6"
					>
						<p className="sr-only">
							A billing card with design drift: four different button styles, a hardcoded blue,
							off-scale padding, mismatched corner radii and an unstyled text field.
						</p>
						<div inert>
							<DriftedBillingScreen />
						</div>
					</Pane>
					<Pane
						side="after"
						title="With Marmo: same card, your components"
						meta={<FindingsChip side="after" count={0} />}
						bodyClassName="bg-bg p-4 sm:p-6"
					>
						<p className="sr-only">
							The same billing card built with the design system: one Button component in three
							variants, theme colors, spacing from the scale, one radius and a labelled Input.
						</p>
						<div inert>
							<MarmoBillingScreen />
						</div>
					</Pane>
				</div>
			)}

			{showLegend && (
				<ol className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="What changed">
					{BILLING_FINDINGS.map(f => (
						<li key={f.n} className="flex gap-3">
							<Marker n={f.n} side="before" inline className="mt-0.5" />
							<div className="min-w-0 text-sm leading-relaxed">
								<p className="font-semibold text-ink-dark">
									<span className="sr-only">{f.n}. </span>
									{f.title}
								</p>
								<p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink-light">
									<Chip side="before">{f.before}</Chip>
									<span aria-hidden>→</span>
									<span className="sr-only">becomes</span>
									<Chip side="after">{f.after}</Chip>
								</p>
								<p className="mt-1 font-mono text-xs text-ink-light">{f.rule}</p>
							</div>
						</li>
					))}
				</ol>
			)}

			{showCaption && (
				<Caption>
					Both screens are rendered live on this page. <code className="font-mono">npx marmoui drift</code>{' '}
					finds {BILLING_SCAN.findings} findings in the left card ({BILLING_SCAN.errors} errors,{' '}
					{BILLING_SCAN.warnings} warnings, {BILLING_SCAN.info} info) and none in the right one. The right
					card uses Marmo UI token names (bg-bg, text-ink-light); in a shadcn repo the same fix reads
					bg-muted text-muted-foreground.
				</Caption>
			)}
		</div>
	);
}
