'use client';

import * as React from 'react';
import { MdCompareArrows } from 'react-icons/md';
import { cn } from '@/lib/utils';
import { SideLabel } from './shared';
import {
	clampPosition,
	hintPositionAt,
	positionFromKey,
	positionFromPointer,
	sliderValueText,
} from './slider-math';

/** Leg length of the one-time "it moves" hint: three legs, about 2.1s. */
const HINT_LEG_MS = 700;
/** Starts after the hero entrance (400ms rise plus up to 160ms delay) settles. */
const HINT_DELAY_MS = 900;
/** How far the hint sweeps each way, in percent of the frame. */
const HINT_SWING = 22;
/** A touch has to travel this far sideways before it counts as a drag. */
const TOUCH_SLOP_PX = 4;

type Drag = {
	pointerId: number;
	/** False while a touch might still turn into a vertical page scroll. */
	active: boolean;
	startX: number;
};

/**
 * Wipe comparison: `before` and `after` overlaid in one grid cell, with a
 * vertical divider and a round handle the visitor drags (or moves with the
 * keyboard) to reveal more of one side.
 *
 * - Both layers share a grid cell, so the frame is as tall as the taller one
 *   and nothing shifts while dragging. Give both the same width and let them
 *   stretch (`h-full`) to line up at the seam.
 * - The before layer is clipped with `clip-path: inset()` driven by a CSS
 *   variable (`--pos`), written straight to the DOM: no React render per
 *   frame, no reflow. 50% (or `defaultPosition`) is in the SSR markup, so
 *   the static export shows a correct split before hydration.
 * - Pointer: mouse drags start anywhere in the frame. Touch starts a drag on
 *   the handle right away; elsewhere it waits for sideways movement, and
 *   `touch-action: pan-y` hands vertical swipes to the page, so the page
 *   still scrolls on phones.
 * - Keyboard: the handle is a `role="slider"` (Arrow keys 2%, Shift+Arrow or
 *   PageUp/PageDown 10%, Home/End). A div slider, not `<input type="range">`,
 *   because Marmo's own raw-control rule flags raw inputs on this page.
 * - A one-time hint plays when the frame is 60% in view, unless the visitor
 *   prefers reduced motion or already touched it: from the start position it
 *   sweeps right (more of the before side), then left (more of the after
 *   side), then settles back, easing in and out of each turn.
 *
 * Both layers are inert pictures; `description` (sr-only) says what they
 * show.
 */
export function BeforeAfterSlider({
	before,
	after,
	beforeLabel,
	afterLabel,
	beforeBadge,
	afterBadge,
	label,
	description,
	defaultPosition = 50,
	hint = true,
	hintKey,
	className,
	layerClassName,
}: {
	/** Left side, revealed from the left edge up to the divider. */
	before: React.ReactNode;
	/** Right side, underneath; shows to the right of the divider. */
	after: React.ReactNode;
	beforeLabel: string;
	afterLabel: string;
	/** Optional chip next to the before label (e.g. "58 findings"). */
	beforeBadge?: React.ReactNode;
	afterBadge?: React.ReactNode;
	/** Accessible name of the handle. */
	label?: string;
	/** Screen-reader description of both layers (sr-only figcaption). */
	description?: React.ReactNode;
	/** Starting divider position, 0-100. */
	defaultPosition?: number;
	/** Play the one-time hint when the slider scrolls into view. */
	hint?: boolean;
	/** sessionStorage key so the hint plays once per tab session, not once per mount. */
	hintKey?: string;
	className?: string;
	/** Extra classes on each layer (padding, background). */
	layerClassName?: string;
}) {
	const start = clampPosition(defaultPosition);
	const frameRef = React.useRef<HTMLElement>(null);
	const handleRef = React.useRef<HTMLDivElement>(null);
	const posRef = React.useRef(start);
	const dragRef = React.useRef<Drag | null>(null);
	/** Set on the first pointer or key interaction; stops (and skips) the hint. */
	const touchedRef = React.useRef(false);

	const ariaLabel = label ?? `Compare ${beforeLabel} and ${afterLabel}`;

	const apply = React.useCallback(
		(next: number) => {
			const pos = clampPosition(next);
			posRef.current = pos;
			frameRef.current?.style.setProperty('--pos', `${pos}%`);
			const handle = handleRef.current;
			if (handle) {
				handle.setAttribute('aria-valuenow', String(Math.round(pos)));
				handle.setAttribute('aria-valuetext', sliderValueText(pos, beforeLabel, afterLabel));
			}
		},
		[beforeLabel, afterLabel]
	);

	const applyPointer = (clientX: number) => {
		const frame = frameRef.current;
		if (frame) apply(positionFromPointer(clientX, frame.getBoundingClientRect()));
	};

	const capture = (el: Element, pointerId: number) => {
		try {
			el.setPointerCapture(pointerId);
		} catch {
			// The pointer may already be gone (fast taps); dragging still works without capture.
		}
	};

	const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		touchedRef.current = true;
		const onHandle = !!handleRef.current?.contains(e.target as Node);
		const active = e.pointerType === 'mouse' || onHandle;
		dragRef.current = { pointerId: e.pointerId, active, startX: e.clientX };
		if (active) {
			capture(e.currentTarget, e.pointerId);
			if (e.pointerType === 'mouse') e.preventDefault(); // no text selection or image drag
			handleRef.current?.focus({ preventScroll: true });
			if (!onHandle) applyPointer(e.clientX);
		}
	};

	const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== e.pointerId) return;
		if (!drag.active) {
			if (Math.abs(e.clientX - drag.startX) < TOUCH_SLOP_PX) return;
			drag.active = true;
			capture(e.currentTarget, e.pointerId);
		}
		applyPointer(e.clientX);
	};

	const endDrag = (e: React.PointerEvent<HTMLElement>) => {
		const drag = dragRef.current;
		if (!drag || drag.pointerId !== e.pointerId) return;
		// A touch tap that never moved: jump the divider to where it landed.
		if (e.type === 'pointerup' && !drag.active) applyPointer(e.clientX);
		dragRef.current = null;
		if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
			e.currentTarget.releasePointerCapture(e.pointerId);
		}
	};

	const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
		const next = positionFromKey(e.key, e.shiftKey, posRef.current);
		if (next === null) return;
		e.preventDefault();
		touchedRef.current = true;
		apply(next);
	};

	// One-time hint. Client only, so SSR and the static export stay at `start`.
	React.useEffect(() => {
		const frame = frameRef.current;
		if (!hint || !frame || typeof IntersectionObserver === 'undefined') return;
		if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
		if (hintKey) {
			try {
				if (window.sessionStorage.getItem(hintKey)) return;
			} catch {
				// Storage blocked: play the hint, it is harmless.
			}
		}

		const path = [start, clampPosition(start + HINT_SWING), clampPosition(start - HINT_SWING), start];
		const total = (path.length - 1) * HINT_LEG_MS;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let raf = 0;

		const observer = new IntersectionObserver(
			entries => {
				if (!entries.some(entry => entry.isIntersecting)) return;
				observer.disconnect();
				timer = setTimeout(() => {
					if (touchedRef.current) return;
					if (hintKey) {
						try {
							window.sessionStorage.setItem(hintKey, '1');
						} catch {
							// Ignore: the hint just may play again next mount.
						}
					}
					const t0 = performance.now();
					const tick = (now: number) => {
						if (touchedRef.current) return;
						const elapsed = now - t0;
						apply(hintPositionAt(elapsed, path, HINT_LEG_MS));
						if (elapsed < total) raf = requestAnimationFrame(tick);
					};
					raf = requestAnimationFrame(tick);
				}, HINT_DELAY_MS);
			},
			{ threshold: 0.6 }
		);
		observer.observe(frame);
		return () => {
			observer.disconnect();
			if (timer) clearTimeout(timer);
			cancelAnimationFrame(raf);
		};
	}, [hint, hintKey, start, apply]);

	const layer = cn('col-start-1 row-start-1 flex min-w-0 flex-col bg-bg p-4 sm:p-8', layerClassName);

	return (
		<figure
			ref={frameRef}
			style={{ '--pos': `${start}%` } as React.CSSProperties}
			className={cn(
				'relative m-0 cursor-ew-resize touch-pan-y select-none overflow-hidden rounded-xl border border-border bg-panel shadow-lg',
				className
			)}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={endDrag}
			onPointerCancel={endDrag}
			onKeyDown={() => {
				touchedRef.current = true;
			}}
		>
			{description && <figcaption className="sr-only">{description}</figcaption>}

			<div className="grid" aria-hidden inert>
				{/* After: full frame, underneath. Label top right. */}
				<div className={layer}>
					<div className="mb-4 flex min-h-6 flex-wrap items-center justify-end gap-2">
						<SideLabel side="after" dot={false}>
							{afterLabel}
						</SideLabel>
						{afterBadge}
					</div>
					<div className="grid min-w-0 flex-1 grid-cols-1">{after}</div>
				</div>
				{/* Before: on top, clipped to the left of the divider. Label top left. */}
				<div className={layer} style={{ clipPath: 'inset(0 calc(100% - var(--pos)) 0 0)' }}>
					<div className="mb-4 flex min-h-6 flex-wrap items-center justify-start gap-2">
						<SideLabel side="before" dot={false}>
							{beforeLabel}
						</SideLabel>
						{beforeBadge}
					</div>
					<div className="grid min-w-0 flex-1 grid-cols-1">{before}</div>
				</div>
			</div>

			<div
				aria-hidden
				className="pointer-events-none absolute inset-y-0 left-[var(--pos)] z-20 w-0.5 -translate-x-1/2 bg-primary-solid ring-1 ring-panel"
			/>
			<div
				ref={handleRef}
				role="slider"
				tabIndex={0}
				aria-label={ariaLabel}
				aria-orientation="horizontal"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(start)}
				aria-valuetext={sliderValueText(start, beforeLabel, afterLabel)}
				onKeyDown={onKeyDown}
				className="absolute left-[var(--pos)] top-1/2 z-30 flex size-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full border-2 border-primary-solid bg-panel text-ink-primary shadow-md outline-none focus-visible:ring-2 focus-visible:ring-primary-bright focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-safe:transition-shadow"
			>
				<MdCompareArrows aria-hidden className="size-5" />
			</div>
		</figure>
	);
}
