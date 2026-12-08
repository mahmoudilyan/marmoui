import type { Metadata } from 'next';
import { ComponentsShowcase } from '@/components/marketing/components-showcase';
import siteConfig from '@/../site.config';

export const metadata: Metadata = {
	title: { absolute: 'No design system yet? 70+ MIT React components | Marmo' },
	description:
		'70+ MIT React components with a free MCP that gives Claude Code, Cursor and Codex every real prop. Pair it with the drift score to keep new screens on it.',
	keywords: [...siteConfig.keywords, 'component library', 'showcase'],
};

export default function ComponentsPage() {
	return <ComponentsShowcase />;
}
