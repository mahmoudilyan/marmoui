import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TenantMarkdown } from '../tenant-markdown';

describe('TenantMarkdown security', () => {
	it('does not render raw <script> tags', () => {
		const html = renderToStaticMarkup(<TenantMarkdown content={'<script>alert(1)</script>'} />);
		expect(html).not.toContain('<script');
	});

	it('does not render raw <img> tags or a live onerror attribute', () => {
		const html = renderToStaticMarkup(
			<TenantMarkdown content={'<img src=x onerror=alert(1)>'} />
		);
		// No live <img> element is emitted at all — react-markdown escapes the
		// raw HTML into inert text instead of parsing it into a DOM node.
		expect(html).not.toContain('<img');
		// The escaped text may still contain the word "onerror" as harmless
		// prose, but it must never appear as a live attribute inside a tag.
		expect(html).not.toMatch(/<img[^>]*onerror/i);
	});

	it('still renders GFM markdown as markup', () => {
		const html = renderToStaticMarkup(
			<TenantMarkdown
				content={'# Hello\n\n**bold** and ~~gone~~\n\n| a | b |\n| - | - |\n| 1 | 2 |'}
			/>
		);
		expect(html).toContain('<h1');
		expect(html).toContain('<strong');
		expect(html).toContain('<del');
		expect(html).toContain('<table');
	});

	it('sanitizes javascript: URLs in links', () => {
		const html = renderToStaticMarkup(
			<TenantMarkdown content={'[link](javascript:alert(1))'} />
		);
		expect(html).not.toContain('javascript:');
	});
});
