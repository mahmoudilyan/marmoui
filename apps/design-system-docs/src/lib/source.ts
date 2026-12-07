import { docs, meta } from 'fumadocs-mdx:collections/server';
import { toFumadocsSource } from 'fumadocs-mdx/runtime/server';
import { loader } from 'fumadocs-core/source';

/**
 * `content/patterns` is private Pro content: gitignored, but synced onto some
 * dev machines. The site is a public static export with no server-side gate,
 * so anything the loader sees becomes a public HTML file.
 *
 * Three layers keep it out:
 *   1. `source.config.ts` excludes the folder from the fumadocs collections.
 *   2. The check below throws at build time if a patterns page gets through.
 *   3. `scripts/verify-static-export.mjs` scans `out/` after the build.
 */
const PRIVATE_URL_PREFIX = '/docs/patterns';

export function isPrivateDocsUrl(url: string): boolean {
	return url === PRIVATE_URL_PREFIX || url.startsWith(`${PRIVATE_URL_PREFIX}/`);
}

export function assertPublicPage(url: string): void {
	if (isPrivateDocsUrl(url)) {
		throw new Error(
			`Private content leak: "${url}" reached the public docs source. ` +
				'content/patterns must stay excluded in source.config.ts.'
		);
	}
}

export const source = loader({
	baseUrl: '/docs',
	source: toFumadocsSource(docs, meta),
});

for (const page of source.getPages()) {
	assertPublicPage(page.url);
}
