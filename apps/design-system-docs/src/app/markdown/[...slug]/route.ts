import fs from 'fs/promises';
import path from 'path';
import { source, assertPublicPage } from '@/lib/source';

// Emitted at build time as static files: `/markdown/<docs slug>.md`. The
// copy-markdown button fetches these. Only pages in the public docs source get
// a file, so private content never has one.
export const dynamic = 'force-static';
export const dynamicParams = false;

const CONTENT_DIR = path.join(process.cwd(), 'content');

export function generateStaticParams() {
	return source.getPages().map(page => {
		assertPublicPage(page.url);
		const slugs = [...page.slugs];
		slugs[slugs.length - 1] = `${slugs[slugs.length - 1]}.md`;
		return { slug: slugs };
	});
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
	const { slug } = await params;
	const slugs = slug.map((part, i) => (i === slug.length - 1 ? part.replace(/\.md$/, '') : part));

	const page = source.getPage(slugs);
	if (!page) {
		return new Response('Not found', { status: 404 });
	}
	assertPublicPage(page.url);

	const content = await fs.readFile(path.join(CONTENT_DIR, page.path), 'utf-8');
	return new Response(content, {
		headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
	});
}
