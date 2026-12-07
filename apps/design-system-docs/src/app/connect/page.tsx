import type { Metadata } from 'next';
import Link from 'next/link';
import siteConfig from '@/../site.config';

export const metadata: Metadata = {
	title: `Connect — ${siteConfig.title}`,
	description:
		'Connect Claude Code, Codex, Cursor, or Gemini CLI to Marmo UI with one command: npx marmoui init. No account and no token needed.',
	alternates: { canonical: '/connect' },
};

const steps = [
	{
		title: 'Run the command in your project',
		body: 'It detects the AI clients you use and writes the Marmo UI config for each one, merging into existing files without touching anything else.',
	},
	{
		title: 'Restart your agent',
		body: 'Clients read their MCP config at startup, so restart Claude Code, Cursor, or whichever client you use.',
	},
	{
		title: 'Ask for a screen',
		body: 'Try: “Build a billing dashboard with a data table and usage charts using Marmo UI.”',
	},
];

/**
 * /connect — static setup page. One command, no account, no token.
 */
export default function ConnectPage() {
	return (
		<main className="mx-auto w-full max-w-2xl px-6 py-16">
			<h1 className="text-2xl font-semibold tracking-tight text-ink">Connect your AI agent</h1>
			<p className="mt-2 text-sm text-ink-light">
				One command sets up Claude Code, Codex, Cursor, Gemini CLI, and more. It is free and needs
				no account and no token.
			</p>

			<div className="mt-10 overflow-hidden rounded-xl border border-border bg-[#0d0d0d]">
				<div className="border-b border-white/10 px-4 py-2.5">
					<p className="font-mono text-[11px] font-medium text-white/50">
						terminal · free, no account needed
					</p>
				</div>
				<div className="p-5 font-mono text-[13px] leading-loose">
					<p className="text-white/90">
						<span className="text-white/40">$</span> npx marmoui init
					</p>
				</div>
			</div>

			<ol className="mt-10 space-y-6">
				{steps.map((step, i) => (
					<li key={step.title} className="flex gap-4">
						<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-ink">
							{i + 1}
						</span>
						<div>
							<h2 className="text-base font-medium text-ink">{step.title}</h2>
							<p className="mt-1 text-sm text-ink-light">{step.body}</p>
						</div>
					</li>
				))}
			</ol>

			<div className="mt-12 rounded-xl border border-border bg-panel p-6">
				<h2 className="text-base font-medium text-ink">Need more detail?</h2>
				<p className="mt-1 text-sm text-ink-light">
					Per-client manual setup and troubleshooting are in the{' '}
					<Link
						href="/docs/introduction/install-agent"
						className="font-medium text-primary hover:underline"
					>
						install guide
					</Link>
					. To generate in your own brand, add a{' '}
					<Link href="/docs/tools/design-md" className="font-medium text-primary hover:underline">
						DESIGN.md
					</Link>{' '}
					to your repo. Stuck? Open an issue on{' '}
					<a
						href={`${siteConfig.githubMainUrl}/issues`}
						target="_blank"
						rel="noreferrer"
						className="font-medium text-primary hover:underline"
					>
						GitHub
					</a>
					.
				</p>
			</div>
		</main>
	);
}
