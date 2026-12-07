import type { NextConfig } from 'next';
import { createMDX } from 'fumadocs-mdx/next';

const nextConfig: NextConfig = {
	// Static export: the whole site ships as plain files in `out/` (hosted on
	// Cloudflare Pages). No server, no middleware, no route handlers that read
	// the request. Redirects live in `public/_redirects`.
	output: 'export',
	images: {
		// No image optimizer without a server.
		unoptimized: true,
	},
	turbopack: {
		root: process.env.NEXT_TURBOPACK_ROOT || undefined,
		rules: {
			'*.svg': {
				loaders: [
					{
						loader: '@svgr/webpack',
						options: {
							icon: true,
						},
					},
				],
				as: '*.js',
			},
		},
	},
	reactStrictMode: true,
	// Performance optimizations
	compiler: {
		removeConsole: process.env.NODE_ENV === 'production',
	},
	experimental: {
		optimizePackageImports: [
			'@marmoui/ui',
			'fumadocs-ui',
			'fumadocs-core',
			'fumadocs-mdx',
			'react-icons',
		],
		optimizeCss: true,
		// Enable faster refresh
		optimisticClientCache: true,
	},
	transpilePackages: ['@marmoui/ui'],
};

const withMDX = createMDX();

export default withMDX(nextConfig);
