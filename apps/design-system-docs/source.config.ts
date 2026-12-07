import { defineDocs, defineConfig } from 'fumadocs-mdx/config';
import { z } from 'zod';

// `content/patterns` is private Pro content (gitignored, synced onto some dev
// machines). The public site is a static export with no gate, so the folder is
// excluded from both collections. Do not remove these globs.
const PUBLIC_DOC_FILES = ['**/*.{md,mdx}', '!patterns/**'];
const PUBLIC_META_FILES = ['**/*.{json,yaml}', '!patterns/**'];

export const { docs, meta } = defineDocs({
	dir: 'content',
	meta: {
		files: PUBLIC_META_FILES,
	},
	docs: {
		files: PUBLIC_DOC_FILES,
		schema: z.object({
			title: z.string(),
			// Optional <title> override for search results; `title` stays the nav label.
			seoTitle: z.string().optional(),
			description: z.string(),
			category: z.string().optional(),
			status: z.enum(['stable', 'beta', 'alpha', 'deprecated']).optional(),
			links: z
				.object({
					storybook: z.string().optional(),
					github: z.string().optional(),
				})
				.optional(),
			keywords: z.array(z.string()).optional(),
			lastUpdated: z.union([z.string(), z.date()]).optional(),
			wideLayout: z.boolean().optional(),
		}),
	},
});

export default defineConfig({
	mdxOptions: {
		rehypeCodeOptions: {
			themes: {
				light: 'github-light',
				dark: 'github-dark',
			},
			// Optimize Shiki for dev mode - use lazy theme loading
			langs: [
				'tsx',
				'ts',
				'jsx',
				'js',
				'html',
				'css',
				'json',
				'md',
				'markdown',
				'bash',
				'sh',
				'shell',
			],
		},
	},
});
