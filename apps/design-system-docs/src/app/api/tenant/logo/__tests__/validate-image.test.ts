import { describe, expect, it } from 'vitest';
import { svgIsSafe, validateImageContent } from '../../../../../lib/validate-image';

describe('validateImageContent', () => {
	it('accepts a valid png magic-byte header', () => {
		const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
		expect(validateImageContent('image/png', bytes)).toBe(true);
	});

	it('rejects a jpeg declared as png', () => {
		const bytes = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0]);
		expect(validateImageContent('image/png', bytes)).toBe(false);
	});

	it('accepts a plain svg with no preamble', () => {
		const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', 'utf8');
		expect(validateImageContent('image/svg+xml', bytes)).toBe(true);
	});

	it('accepts an svg with a leading xml prolog and comment', () => {
		const bytes = Buffer.from(
			'<?xml version="1.0" encoding="UTF-8"?>\n<!-- generated -->\n<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>',
			'utf8',
		);
		expect(validateImageContent('image/svg+xml', bytes)).toBe(true);
	});
});

describe('svgIsSafe', () => {
	it('rejects svg containing a <script> tag', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects svg containing an onload= event handler', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('accepts a plain svg with no disallowed content', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
		expect(svgIsSafe(text)).toBe(true);
	});
});
