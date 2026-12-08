/**
 * Pure helpers for BeforeAfterSlider, kept free of React and the DOM so they
 * can be unit tested in node (see __tests__/slider-math.test.ts).
 *
 * Position is a percentage, 0-100: how much of the frame (from the left
 * edge) shows the "before" layer.
 */

export const SLIDER_MIN = 0;
export const SLIDER_MAX = 100;
/** Arrow-key step. */
export const SLIDER_STEP = 2;
/** Shift+Arrow and PageUp/PageDown step. */
export const SLIDER_BIG_STEP = 10;

export function clampPosition(pos: number): number {
	if (!Number.isFinite(pos)) return 50;
	return Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, pos));
}

/** Pointer x (clientX) to a position inside a box (getBoundingClientRect). */
export function positionFromPointer(clientX: number, rect: { left: number; width: number }): number {
	if (rect.width <= 0) return 50;
	return clampPosition(((clientX - rect.left) / rect.width) * 100);
}

/**
 * The next position for a key press on the handle, or null when the key is
 * not one the slider handles (so the caller leaves it alone: Tab etc.).
 * Up/Right grow the "before" side, matching how a native range input moves.
 */
export function positionFromKey(key: string, shiftKey: boolean, current: number): number | null {
	const step = shiftKey ? SLIDER_BIG_STEP : SLIDER_STEP;
	switch (key) {
		case 'ArrowLeft':
		case 'ArrowDown':
			return clampPosition(current - step);
		case 'ArrowRight':
		case 'ArrowUp':
			return clampPosition(current + step);
		case 'PageDown':
			return clampPosition(current - SLIDER_BIG_STEP);
		case 'PageUp':
			return clampPosition(current + SLIDER_BIG_STEP);
		case 'Home':
			return SLIDER_MIN;
		case 'End':
			return SLIDER_MAX;
		default:
			return null;
	}
}

/** "62% Without Marmo, 38% With Marmo" for aria-valuetext. */
export function sliderValueText(pos: number, beforeLabel: string, afterLabel: string): string {
	const before = Math.round(clampPosition(pos));
	return `${before}% ${beforeLabel}, ${SLIDER_MAX - before}% ${afterLabel}`;
}

/** Slow start, slow finish: each leg of the hint turns smoothly instead of lurching. */
export function easeInOutCubic(t: number): number {
	const x = Math.min(1, Math.max(0, t));
	return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Position at `elapsed` ms along a keyframe path (e.g. 56 -> 78 -> 34 -> 56)
 * where each leg takes `legMs` and eases in and out. Returns the last keyframe once
 * the path is done.
 */
export function hintPositionAt(elapsed: number, keyframes: readonly number[], legMs: number): number {
	if (keyframes.length === 0) return 50;
	if (keyframes.length === 1 || legMs <= 0) return keyframes[keyframes.length - 1];
	const legs = keyframes.length - 1;
	const t = Math.max(0, elapsed) / legMs;
	if (t >= legs) return keyframes[legs];
	const leg = Math.floor(t);
	const from = keyframes[leg];
	const to = keyframes[leg + 1];
	return from + (to - from) * easeInOutCubic(t - leg);
}
