import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@marmoui/ui';
import { MdCheck } from 'react-icons/md';
import siteConfig from '@/../site.config';
import { CodePanel } from '@/components/marketing/code-panel';
import { STRIPE_PORTAL_LOGIN_URL, SUPPORT_EMAIL } from '../pricing/checkout-links';

export const metadata: Metadata = {
	title: `Manage billing — ${siteConfig.title}`,
	description: 'Cancel, switch plans, update your card or download invoices for Marmo Drift Gate.',
	alternates: { canonical: '/manage' },
	robots: { index: false, follow: false },
};

const heading = "font-['Plus_Jakarta_Sans',sans-serif]";

/** Stripe's no-code portal login link, or an email fallback when it is not configured. */
const portalHref =
	STRIPE_PORTAL_LOGIN_URL ||
	`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Marmo billing')}`;

const portalTasks = [
	'Cancel your subscription. You are not charged again, and your key keeps working until the end of the paid period plus 14 days.',
	'Switch between monthly and annual, or between Pro and Team.',
	'Update your card and billing details, including your company tax ID.',
	'Download invoices and receipts for every payment.',
];

/**
 * Static billing page. There is no account system: Stripe's customer portal
 * signs people in by emailing them a link, so this page only points there.
 */
export default function ManagePage() {
	return (
		<div className="bg-bg">
			<div className="mx-auto max-w-7xl px-4 py-20 md:px-6 md:py-28">
				<div className="mx-auto max-w-2xl text-center">
					<p className={`mb-3 ${heading} text-[18px] font-semibold text-primary tracking-[-0.36px]`}>
						Drift Gate
					</p>
					<h1
						className={`${heading} text-[40px] font-bold text-ink-dark tracking-[-1.3px] leading-[1.1] md:text-[52px]`}
					>
						Manage billing
					</h1>
					<p className="mt-5 text-[18px] leading-[1.5] text-ink-light">
						Billing runs on Stripe. Enter the email you paid with and Stripe sends you a sign-in
						link to your billing portal.
					</p>
					<div className="mt-8 flex justify-center">
						<Button asChild variant="primary" size="lg">
							<a href={portalHref} {...(STRIPE_PORTAL_LOGIN_URL ? { rel: 'noreferrer' } : {})}>
								{STRIPE_PORTAL_LOGIN_URL ? 'Open the billing portal' : 'Email us about billing'}
							</a>
						</Button>
					</div>
				</div>

				<section
					aria-labelledby="portal-tasks"
					className="mx-auto mt-14 max-w-2xl rounded-[12px] border border-border-secondary bg-panel px-8 py-8"
				>
					<h2 id="portal-tasks" className={`${heading} text-[22px] font-bold text-ink-dark tracking-[-0.66px]`}>
						What you can do there
					</h2>
					<ul className="mt-4 space-y-2.5">
						{portalTasks.map(t => (
							<li key={t} className="flex items-start gap-2.5 text-[15px] leading-[1.5] text-ink-dark">
								<MdCheck className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
								{t}
							</li>
						))}
					</ul>
				</section>

				<section
					aria-labelledby="refresh-key"
					className="mx-auto mt-6 max-w-2xl rounded-[12px] border border-border-secondary bg-panel px-8 py-8"
				>
					<h2 id="refresh-key" className={`${heading} text-[22px] font-bold text-ink-dark tracking-[-0.66px]`}>
						Refresh your key
					</h2>
					<p className="mt-2 text-[15px] leading-relaxed text-ink-light">
						Changed plan, renewed, or fixed your GitHub owner? Pull a fresh key. The CLI also does
						this on its own when fewer than 10 days are left.
					</p>
					<CodePanel className="mt-4" label="terminal" code="npx marmoui license refresh" />
					<p className="mt-3 text-[14px] leading-relaxed text-ink-light">
						If the GitHub Action prints &ldquo;renewed key available&rdquo;, copy the new key into
						your MARMO_LICENSE secret.
					</p>
				</section>

				<p className="mx-auto mt-10 max-w-2xl text-center text-[14px] text-ink-light">
					Refunds within 14 days, no questions asked. Lost your key or need help? Email{' '}
					<a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary hover:underline">
						{SUPPORT_EMAIL}
					</a>
					. Plans and prices are on the{' '}
					<Link href="/pricing" className="font-medium text-primary hover:underline">
						pricing page
					</Link>
					.
				</p>
			</div>
		</div>
	);
}
