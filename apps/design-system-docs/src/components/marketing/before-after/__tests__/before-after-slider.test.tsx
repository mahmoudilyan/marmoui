import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BeforeAfterSlider } from '../before-after-slider';
import {
	clampPosition,
	hintPositionAt,
	positionFromKey,
	positionFromPointer,
	sliderValueText,
} from '../slider-math';

describe('slider math', () => {
	it('clamps to 0-100 and falls back to 50 for NaN', () => {
		expect(clampPosition(-5)).toBe(0);
		expect(clampPosition(140)).toBe(100);
		expect(clampPosition(Number.NaN)).toBe(50);
	});

	it('maps pointer x inside the frame to a percentage', () => {
		const rect = { left: 100, width: 400 };
		expect(positionFromPointer(100, rect)).toBe(0);
		expect(positionFromPointer(300, rect)).toBe(50);
		expect(positionFromPointer(900, rect)).toBe(100);
		expect(positionFromPointer(10, { left: 0, width: 0 })).toBe(50);
	});

	it('handles slider keys and ignores the rest', () => {
		expect(positionFromKey('ArrowRight', false, 50)).toBe(52);
		expect(positionFromKey('ArrowUp', false, 50)).toBe(52);
		expect(positionFromKey('ArrowLeft', false, 50)).toBe(48);
		expect(positionFromKey('ArrowLeft', true, 50)).toBe(40);
		expect(positionFromKey('PageUp', false, 95)).toBe(100);
		expect(positionFromKey('PageDown', false, 3)).toBe(0);
		expect(positionFromKey('Home', false, 50)).toBe(0);
		expect(positionFromKey('End', false, 50)).toBe(100);
		expect(positionFromKey('Tab', false, 50)).toBeNull();
	});

	it('describes both sides in the value text', () => {
		expect(sliderValueText(62.4, 'Without Marmo', 'With Marmo')).toBe('62% Without Marmo, 38% With Marmo');
	});

	it('runs the hint path and ends where it started', () => {
		const path = [56, 78, 34, 56];
		expect(hintPositionAt(0, path, 100)).toBe(56);
		expect(hintPositionAt(100, path, 100)).toBe(78);
		expect(hintPositionAt(200, path, 100)).toBe(34);
		expect(hintPositionAt(10_000, path, 100)).toBe(56);
		// Ease in and out: halfway in time is halfway in distance, and the turns are slow.
		expect(hintPositionAt(50, path, 100)).toBeCloseTo(67);
		expect(hintPositionAt(95, path, 100) - hintPositionAt(90, path, 100)).toBeLessThan(0.5);
		expect(hintPositionAt(105, path, 100) - hintPositionAt(100, path, 100)).toBeGreaterThan(-0.5);
	});
});

describe('BeforeAfterSlider SSR', () => {
	const html = renderToStaticMarkup(
		<BeforeAfterSlider
			before={<p>B</p>}
			after={<p>A</p>}
			beforeLabel="Without Marmo"
			afterLabel="With Marmo"
			description="Two cards"
		/>
	);

	it('renders a 50% split before hydration', () => {
		expect(html).toContain('--pos:50%');
		expect(html).toContain('aria-valuenow="50"');
		expect(html).toContain('aria-valuetext="50% Without Marmo, 50% With Marmo"');
	});

	it('exposes a keyboard slider and keeps the layers inert', () => {
		expect(html).toContain('role="slider"');
		expect(html).toContain('tabindex="0"');
		expect(html).toContain('aria-label="Compare Without Marmo and With Marmo"');
		expect(html).toMatch(/<div class="grid"[^>]*inert/);
		expect(html).toContain('<figcaption class="sr-only">Two cards</figcaption>');
		expect(html).not.toContain('<input');
	});
});
