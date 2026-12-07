'use client';

import * as React from 'react';
import Link from 'next/link';
import {
	Alert,
	AlertContent,
	AlertDescription,
	AlertTitle,
	Badge,
	Button,
	Input,
	Spinner,
} from '@marmoui/ui';
import { CopyButton } from '@/components/copy-button';
import { CodePanel } from '@/components/marketing/code-panel';
import { SUPPORT_EMAIL } from '../pricing/checkout-links';

const CLAIM_ENDPOINT = 'https://api.marmoui.com/v1/claim';
const REQUEST_TIMEOUT_MS = 15_000;

/** Stripe Checkout Session ids look like cs_test_… / cs_live_…; reject anything else before calling the API. */
const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{8,255}$/;

/** Same-tab storage so a reload still works after the id is removed from the address bar. */
const SESSION_STORAGE_KEY = 'marmo-claim-session';

/**
 * Read the Checkout Session id once, then remove it from the address bar.
 *
 * The id works as a bearer credential for /v1/claim, so it must not linger in
 * the URL (history, screenshots, anything that records location.href). The
 * Payment Link success URL should use the fragment form
 * `/claim#session_id={CHECKOUT_SESSION_ID}`: a fragment is never sent to a
 * server. The query form `?session_id=` is still accepted.
 */
function takeSessionId(): string {
	const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('session_id');
	const fromQuery = new URLSearchParams(window.location.search).get('session_id');
	const fromUrl = fromHash || fromQuery;
	if (fromUrl) {
		try {
			window.sessionStorage.setItem(SESSION_STORAGE_KEY, fromUrl);
		} catch {
			// Storage blocked: the key is still shown now; a reload will need the email link.
		}
		window.history.replaceState(window.history.state, '', window.location.pathname);
		return fromUrl;
	}
	try {
		return window.sessionStorage.getItem(SESSION_STORAGE_KEY) ?? '';
	} catch {
		return '';
	}
}

/** Opaque, stable purchase id for analytics: never the session id itself. */
async function opaqueTransactionId(sessionId: string): Promise<string | null> {
	try {
		const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`marmo-purchase:${sessionId}`));
		return Array.from(new Uint8Array(digest).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
	} catch {
		return null;
	}
}

type Claimed = { key: string; plan: string; org: string; exp: number | null };

type State =
	| { status: 'init' }
	| { status: 'missing' }
	| { status: 'loading' }
	| { status: 'error'; message: string; retryable: boolean }
	| { status: 'ok'; data: Claimed };

const PLAN_LABEL: Record<string, string> = {
	pro: 'Pro',
	team: 'Team',
	lifetime: 'Founding Lifetime Pro',
};

/** Validate the API response shape instead of trusting it blindly. */
function parseClaim(json: unknown): Claimed | null {
	if (!json || typeof json !== 'object') return null;
	const o = json as Record<string, unknown>;
	if (typeof o.key !== 'string' || !o.key.startsWith('MARMO-')) return null;
	if (typeof o.plan !== 'string' || typeof o.org !== 'string') return null;
	if (o.exp !== null && typeof o.exp !== 'number') return null;
	return { key: o.key, plan: o.plan, org: o.org, exp: o.exp as number | null };
}

function formatExpiry(exp: number | null): string {
	if (exp === null) return 'Never (lifetime)';
	return new Date(exp * 1000).toLocaleDateString(undefined, {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});
}

async function fetchClaim(sessionId: string, signal: AbortSignal): Promise<State> {
	let res: Response;
	try {
		res = await fetch(`${CLAIM_ENDPOINT}?session_id=${encodeURIComponent(sessionId)}`, {
			method: 'GET',
			headers: { accept: 'application/json' },
			signal,
		});
	} catch {
		if (signal.aborted) return { status: 'error', message: 'The request timed out.', retryable: true };
		return { status: 'error', message: 'Could not reach the license server.', retryable: true };
	}

	let body: unknown = null;
	try {
		body = await res.json();
	} catch {
		// Non-JSON body: fall through to the status-based message.
	}

	if (res.ok) {
		const data = parseClaim(body);
		return data
			? { status: 'ok', data }
			: { status: 'error', message: 'The license server sent an unexpected response.', retryable: true };
	}

	const apiError =
		body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
			? (body as { error: string }).error
			: '';
	if (res.status === 404) {
		return {
			status: 'error',
			message: apiError || 'This checkout session was not found.',
			retryable: false,
		};
	}
	if (res.status >= 500 || res.status === 429) {
		return { status: 'error', message: apiError || 'The license server is busy.', retryable: true };
	}
	return {
		status: 'error',
		message: apiError || 'This checkout session cannot be claimed yet.',
		retryable: true,
	};
}

function ContactLine() {
	return (
		<p className="text-[14px] text-ink-light">
			Lost your key? Email{' '}
			<a href={`mailto:${SUPPORT_EMAIL}?subject=Marmo%20license%20key`} className="font-medium text-primary hover:underline">
				{SUPPORT_EMAIL}
			</a>{' '}
			with the email you paid with.
		</p>
	);
}

/**
 * Reads `session_id` from the URL on the client (static export: there is no
 * server), removes it from the address bar, exchanges it for a signed license
 * key, and shows install snippets. The claim endpoint is idempotent, so a
 * reload in the same tab shows the same key. Analytics and ad pixels are not
 * loaded on /claim (see components/analytics-gate.tsx).
 */
export function ClaimKey() {
	const [state, setState] = React.useState<State>({ status: 'init' });
	const [attempt, setAttempt] = React.useState(0);
	const sessionIdRef = React.useRef<string | null>(null);

	React.useEffect(() => {
		if (sessionIdRef.current === null) sessionIdRef.current = takeSessionId();
		const sessionId = sessionIdRef.current;
		if (!SESSION_ID_RE.test(sessionId)) {
			setState({ status: 'missing' });
			return;
		}

		const controller = new AbortController();
		const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
		let cancelled = false;
		setState({ status: 'loading' });

		fetchClaim(sessionId, controller.signal).then(next => {
			if (cancelled) return;
			setState(next);
			if (next.status === 'ok' && window.gtag) {
				// GA4 dedupes purchases by transaction_id, so a reload does not
				// double-count. Only a one-way hash of the session id is sent.
				const plan = next.data.plan;
				void opaqueTransactionId(sessionId).then(transactionId => {
					window.gtag?.('event', 'purchase', {
						...(transactionId ? { transaction_id: transactionId } : {}),
						currency: 'USD',
						items: [{ item_id: `marmo-drift-${plan}`, item_name: `Marmo Drift Gate ${plan}` }],
					});
				});
			}
		});

		return () => {
			cancelled = true;
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [attempt]);

	if (state.status === 'init' || state.status === 'loading') {
		return (
			<div className="flex flex-col items-center gap-3 rounded-[12px] border border-border-secondary bg-panel px-8 py-12 text-center">
				<Spinner size="lg" />
				<p className="text-[15px] text-ink-light">Fetching your license key…</p>
			</div>
		);
	}

	if (state.status === 'missing') {
		return (
			<div className="rounded-[12px] border border-border-secondary bg-panel px-8 py-10 text-center">
				<h2 className="text-[20px] font-semibold text-ink-dark">No checkout session in this link</h2>
				<p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-ink-light">
					This page opens after checkout with a session id in the address. If you just paid, use
					the link in your confirmation email; the key is in that email too.
				</p>
				<div className="mt-6 flex justify-center">
					<Button asChild variant="secondary" size="lg">
						<Link href="/pricing">See pricing</Link>
					</Button>
				</div>
				<div className="mt-6">
					<ContactLine />
				</div>
			</div>
		);
	}

	if (state.status === 'error') {
		return (
			<div className="space-y-6">
				<Alert variant="destructive">
					<AlertContent>
						<AlertTitle>We could not fetch your key</AlertTitle>
						<AlertDescription>
							{state.message} Your payment is not affected, and the key was also emailed to you.
						</AlertDescription>
					</AlertContent>
				</Alert>
				<div className="flex flex-wrap items-center gap-3">
					{state.retryable && (
						<Button variant="primary" size="lg" onClick={() => setAttempt(a => a + 1)}>
							Try again
						</Button>
					)}
					<Button asChild variant="secondary" size="lg">
						<Link href="/pricing">Back to pricing</Link>
					</Button>
				</div>
				<ContactLine />
			</div>
		);
	}

	const { key, plan, org, exp } = state.data;
	const actionYaml = `# .github/workflows/drift.yml
name: Drift Gate
on: pull_request
permissions:
  contents: read
  pull-requests: write # for the sticky PR comment
jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: mahmoudilyan/marmo-drift-action@v1
        with:
          license-key: \${{ secrets.MARMO_LICENSE }}
          fail-on: error`;

	return (
		<div className="space-y-8">
			<Alert variant="success">
				<AlertContent>
					<AlertTitle>Thanks, your purchase is confirmed</AlertTitle>
					<AlertDescription>
						Your key is below. We also emailed it to you, so you can close this page safely.
					</AlertDescription>
				</AlertContent>
			</Alert>

			<dl className="grid gap-4 rounded-[12px] border border-border-secondary bg-panel p-6 sm:grid-cols-3">
				<div>
					<dt className="text-[13px] text-ink-light">Plan</dt>
					<dd className="mt-1">
						<Badge variant="info">{PLAN_LABEL[plan] ?? plan}</Badge>
					</dd>
				</div>
				<div>
					<dt className="text-[13px] text-ink-light">GitHub owner</dt>
					<dd className="mt-1 font-mono text-[15px] text-ink-dark">{org}</dd>
				</div>
				<div>
					<dt className="text-[13px] text-ink-light">Valid until</dt>
					<dd className="mt-1 text-[15px] text-ink-dark">{formatExpiry(exp)}</dd>
				</div>
			</dl>

			<div>
				<label htmlFor="license-key" className="text-[14px] font-semibold text-ink-dark">
					License key
				</label>
				<div className="mt-2 flex items-center gap-2">
					<Input
						id="license-key"
						readOnly
						value={key}
						onFocus={e => e.currentTarget.select()}
						className="font-mono"
						spellCheck={false}
					/>
					<CopyButton value={key} className="shrink-0" />
				</div>
				<p className="mt-2 text-[13px] text-ink-light">
					{exp === null
						? 'Lifetime keys never expire.'
						: 'Subscription keys refresh themselves while your subscription is active.'}{' '}
					Treat the key like a password: keep it in a secret, not in your repo.
				</p>
			</div>

			<section aria-labelledby="install-title" className="space-y-4">
				<h2 id="install-title" className="text-[20px] font-semibold text-ink-dark">
					Install it
				</h2>
				<div>
					<h3 className="mb-2 text-[15px] font-semibold text-ink-dark">1. CLI on your machine</h3>
					<CodePanel label="terminal" code={`npx marmoui license activate ${key}`} />
				</div>
				<div>
					<h3 className="mb-2 text-[15px] font-semibold text-ink-dark">2. GitHub Action</h3>
					<p className="mb-2 text-[14px] leading-relaxed text-ink-light">
						Add the key as a repository or organisation secret named MARMO_LICENSE (Settings →
						Secrets and variables → Actions), then add this workflow. Pull requests from forks get
						no secrets, so they run in free mode.
					</p>
					<CodePanel label=".github/workflows/drift.yml" code={actionYaml} />
				</div>
				<div>
					<h3 className="mb-2 text-[15px] font-semibold text-ink-dark">3. Claude Code hook</h3>
					<CodePanel label="terminal" code="npx marmoui hook install" />
				</div>
				<p className="text-[14px] text-ink-light">
					Full setup, flags and config are in the{' '}
					<Link href="/docs/tools/drift" className="font-medium text-primary hover:underline">
						Drift Gate docs
					</Link>
					. Manage or cancel your subscription on the{' '}
					<Link href="/manage" className="font-medium text-primary hover:underline">
						billing page
					</Link>
					.
				</p>
			</section>

			<ContactLine />
		</div>
	);
}
