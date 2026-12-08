import { LandingPage } from '@/components/marketing/landing-page';
import { HOME_FAQS } from '@/components/marketing/home-faqs';
import type { Metadata } from 'next';
import siteConfig from '@/../site.config';
import { getTestimonials } from '@/sanity/queries';
import { AUDIT } from './services/constants';

const SITE_URL = 'https://www.marmoui.com';

const title = 'Marmo: make your AI-built app look like one product';
const description =
	'Claude Code and Cursor hardcode colors and invent spacing. Get a free drift score for your React + Tailwind app, or a $290 audit with a ranked fix list.';
const ogTitle = 'You built it with AI. Now make it look like one product.';

export const metadata: Metadata = {
	title: { absolute: title },
	description,
	keywords: siteConfig.keywords,
	alternates: { canonical: '/' },
	openGraph: {
		type: 'website',
		url: SITE_URL,
		siteName: siteConfig.title,
		title: ogTitle,
		description,
	},
	twitter: { card: 'summary', title: ogTitle, description },
};

const jsonLd = [
	{
		'@context': 'https://schema.org',
		'@type': 'Organization',
		name: siteConfig.title,
		url: SITE_URL,
		description: siteConfig.description,
		sameAs: [siteConfig.githubMainUrl],
	},
	{
		'@context': 'https://schema.org',
		'@type': 'Service',
		'@id': `${SITE_URL}${AUDIT.href}`,
		name: AUDIT.name,
		serviceType: 'Design drift audit for AI-built React apps',
		description: AUDIT.schemaDescription,
		url: `${SITE_URL}${AUDIT.href}`,
		provider: { '@type': 'Organization', name: siteConfig.title, url: SITE_URL },
		offers: { '@type': 'Offer', price: AUDIT.price, priceCurrency: 'USD', url: `${SITE_URL}${AUDIT.href}` },
	},
	{
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: HOME_FAQS.map(f => ({
			'@type': 'Question',
			name: f.q,
			acceptedAnswer: { '@type': 'Answer', text: f.a },
		})),
	},
];

export default async function HomePage() {
	const testimonials = await getTestimonials();
	return (
		<>
			{jsonLd.map((ld, i) => (
				<script
					key={i}
					type="application/ld+json"
					dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }}
				/>
			))}
			<LandingPage testimonials={testimonials} />
		</>
	);
}
