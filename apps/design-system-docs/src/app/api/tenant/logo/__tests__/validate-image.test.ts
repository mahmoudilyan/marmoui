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

	it('accepts a legit attribute name containing "on" + letters + "=" as a substring', () => {
		const text =
			'<svg xmlns="http://www.w3.org/2000/svg"><pattern patternContentUnits="objectBoundingBox"></pattern></svg>';
		expect(svgIsSafe(text)).toBe(true);
	});

	it('rejects a javascript: href smuggled via decimal character references', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(1)">x</a></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects a javascript: href smuggled via hex character references', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6A;avascript:alert(1)">x</a></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects svg containing a non-predefined named entity reference', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><title>&xxe;</title></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects svg containing a custom entity declaration', () => {
		const text =
			'<!DOCTYPE svg [<!ENTITY xxe "pwned">]><svg xmlns="http://www.w3.org/2000/svg"><title>&xxe;</title></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects a protocol-relative external <use> href', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><use href="//evil.com/logo.svg#x"/></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects a backslash-backslash protocol-relative external <use> href', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><use href="\\\\evil.com/logo.svg#x"/></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('rejects a backslash-slash protocol-relative external <use> href', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><use href="\\/evil.com/logo.svg#x"/></svg>';
		expect(svgIsSafe(text)).toBe(false);
	});

	it('does not false-positive on an xmlns attribute containing "http"', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10"/></svg>';
		expect(svgIsSafe(text)).toBe(true);
	});

	it('accepts svg using only the predefined &amp; entity in a text attribute', () => {
		const text = '<svg xmlns="http://www.w3.org/2000/svg"><title>Fish &amp; Chips</title></svg>';
		expect(svgIsSafe(text)).toBe(true);
	});
});
