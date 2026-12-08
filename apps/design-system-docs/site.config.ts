const siteConfig = {
	title: 'Marmo UI',
	description:
		'Marmo makes AI-built React + Tailwind apps look like one product: a free drift score that lists every off-system line, a $290 done-for-you audit, and a local MCP, Claude Code hook and CI check that keep the agent on your design system.',
	keywords: [
		'design drift',
		'ai-built app',
		'vibe coding',
		'ui audit',
		'design system linter',
		'ai design system',
		'mcp',
		'agentic ui',
		'claude code',
		'codex',
		'cursor',
		'gemini',
		'react',
		'design system',
		'components',
		'dashboards',
		'marmo',
		'next.js',
	],
	githubMainUrl: 'https://github.com/mahmoudilyan/marmoui',
	storybookMainUrl: 'https://68d5b2258627ede6122d680b-jbyxhbjayc.chromatic.com',
	figmaUrl: 'https://www.figma.com/design/fy2xB61FibtkLoGKLy4DM3/Marmo---UI',
	// Lemon Squeezy hosted checkout for the Pro variant. Rendered as an on-site
	// overlay by <BuyProButton /> (lemon.js + ?embed=1). Checkout success →
	// webhook writes the entitlement; buyer finishes at /welcome.
	buyNowUrl:
		process.env.NEXT_PUBLIC_LEMONSQUEEZY_CHECKOUT_URL ||
		'https://marmoui.lemonsqueezy.com/checkout/cart/182ca5d4-831d-4a61-add7-9c795cc32e46',
	previewUrl: 'https://www.figma.com/design/fy2xB61FibtkLoGKLy4DM3/Marmo---UI',
	docsUrl: '/docs/introduction/get-started',
	connectUrl: '/connect',
	pricingUrl: '/pricing',
	updatesUrl: '/updates',
	componentsUrl: '/components',
};

export default siteConfig;
