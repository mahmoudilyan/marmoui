import type { MetadataRoute } from 'next';

const SITE_URL = 'https://www.marmoui.com';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
	return {
		rules: [
			{
				userAgent: '*',
				allow: '/',
			},
			// Explicitly invite AI search/citation crawlers.
			{ userAgent: 'GPTBot', allow: '/' },
			{ userAgent: 'OAI-SearchBot', allow: '/' },
			{ userAgent: 'ClaudeBot', allow: '/' },
			{ userAgent: 'PerplexityBot', allow: '/' },
			{ userAgent: 'Google-Extended', allow: '/' },
		],
		sitemap: `${SITE_URL}/sitemap.xml`,
	};
}
