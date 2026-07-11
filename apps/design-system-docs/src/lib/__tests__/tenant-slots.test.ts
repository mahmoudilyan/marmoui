import { describe, expect, it } from 'vitest';
import { isValidPageSlug, sanitizeSlots, slotsToOverrideText } from '../tenant-slots';

describe('isValidPageSlug', () => {
	it('accepts doc-tree slugs', () => {
		expect(isValidPageSlug('components/button')).toBe(true);
		expect(isValidPageSlug('foundation/color')).toBe(true);
	});
	it('rejects traversal, empties, uppercase, deep nesting', () => {
		expect(isValidPageSlug('../etc/passwd')).toBe(false);
		expect(isValidPageSlug('components//button')).toBe(false);
		expect(isValidPageSlug('Components/Button')).toBe(false);
		expect(isValidPageSlug('')).toBe(false);
		expect(isValidPageSlug('a/b/c/d/e/f')).toBe(false);
	});
});

describe('sanitizeSlots', () => {
	it('keeps known keys, drops unknown, enforces types', () => {
		const out = sanitizeSlots({
			usageRules: 'Primary buttons only for the main action.',
			do: ['Use sentence case'],
			dont: ['Stack two primaries'],
			propDefaults: { variant: 'solid' },
			evil: 'x',
		});
		expect(out).toEqual({
			usageRules: 'Primary buttons only for the main action.',
			do: ['Use sentence case'],
			dont: ['Stack two primaries'],
			propDefaults: { variant: 'solid' },
		});
	});
	it('returns {} for garbage', () => {
		expect(sanitizeSlots(null)).toEqual({});
		expect(sanitizeSlots({ do: 'not-an-array', propDefaults: 3 })).toEqual({});
	});
	it('caps lengths', () => {
		const out = sanitizeSlots({ usageRules: 'x'.repeat(5000) });
		expect(out.usageRules!.length).toBe(4000);
	});
	it('caps propDefaults key and value lengths', () => {
		const out = sanitizeSlots({
			propDefaults: { [`k${'a'.repeat(99)}`]: 'v'.repeat(500) },
		});
		const [key, value] = Object.entries(out.propDefaults!)[0];
		expect(key.length).toBe(60);
		expect(value.length).toBe(300);
	});
});

describe('slotsToOverrideText', () => {
	it('renders a deterministic block', () => {
		expect(
			slotsToOverrideText({ usageRules: 'Rule.', do: ['A'], dont: ['B'], propDefaults: { size: 'md' } })
		).toBe('Usage rules: Rule.\nDo:\n- A\nDon\'t:\n- B\nProp defaults:\n- size: md');
	});
	it('returns null when empty', () => {
		expect(slotsToOverrideText({})).toBeNull();
	});
});
