'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TenantPageSlots } from '@/lib/tenant-slots';

/** Owner-facing page editor: markdown prose + the structured slots that feed
 * MCP generation (free prose does not — Q5-B). */
export function TenantPageEditor({
	pageSlug,
	initialContent,
	initialSlots,
}: {
	pageSlug: string;
	initialContent: string | null;
	initialSlots: TenantPageSlots;
}) {
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [content, setContent] = useState(initialContent ?? '');
	const [usageRules, setUsageRules] = useState(initialSlots.usageRules ?? '');
	const [doText, setDoText] = useState((initialSlots.do ?? []).join('\n'));
	const [dontText, setDontText] = useState((initialSlots.dont ?? []).join('\n'));
	const [state, setState] = useState<'idle' | 'saving' | 'error' | 'unauthed'>('idle');

	if (!pageSlug) return null;

	async function save() {
		setState('saving');
		let res: Response;
		try {
			res = await fetch(`/api/tenant/pages/${pageSlug}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					content,
					slots: {
						usageRules: usageRules || undefined,
						do: doText.split('\n').filter(Boolean),
						dont: dontText.split('\n').filter(Boolean),
					},
				}),
			});
		} catch {
			setState('error');
			return;
		}
		if (!res.ok) {
			setState(res.status === 401 ? 'unauthed' : 'error');
			return;
		}
		setState('idle');
		setOpen(false);
		router.refresh();
	}

	if (!open) {
		return (
			<button
				type="button"
				onClick={() => setOpen(true)}
				className="rounded-md border border-border-secondary bg-panel px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/30"
			>
				{initialContent === null ? 'Edit page' : 'Edit your version'}
			</button>
		);
	}

	return (
		<div
			className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-6"
			role="dialog"
			aria-modal="true"
			aria-labelledby="tenant-editor-title"
			onKeyDown={e => {
				if (e.key === 'Escape' && state !== 'saving') setOpen(false);
			}}
		>
			<div className="w-full max-w-2xl rounded-xl border border-border-secondary bg-bg p-6 shadow-xl">
				<h2 id="tenant-editor-title" className="text-sm font-bold text-ink">
					Edit "{pageSlug}"
				</h2>
				<p className="mt-1 text-xs text-ink-light">
					Prose is shown on this page. Only the structured fields below feed your MCP generation.
				</p>
				<label htmlFor="tenant-editor-content" className="mt-4 block text-xs font-semibold text-ink">
					Page content (markdown)
				</label>
				<textarea
					id="tenant-editor-content"
					value={content}
					onChange={e => setContent(e.target.value)}
					rows={12}
					autoFocus
					className="mt-1 w-full rounded-md border border-border-secondary bg-panel p-3 font-mono text-xs text-ink"
				/>
				<label htmlFor="tenant-editor-rules" className="mt-4 block text-xs font-semibold text-ink">
					Usage rules (feeds MCP)
				</label>
				<textarea
					id="tenant-editor-rules"
					value={usageRules}
					onChange={e => setUsageRules(e.target.value)}
					rows={3}
					className="mt-1 w-full rounded-md border border-border-secondary bg-panel p-3 text-xs text-ink"
				/>
				<div className="mt-4 grid grid-cols-2 gap-4">
					<div>
						<label htmlFor="tenant-editor-do" className="block text-xs font-semibold text-ink">
							Do (one per line)
						</label>
						<textarea
							id="tenant-editor-do"
							value={doText}
							onChange={e => setDoText(e.target.value)}
							rows={4}
							className="mt-1 w-full rounded-md border border-border-secondary bg-panel p-3 text-xs text-ink"
						/>
					</div>
					<div>
						<label htmlFor="tenant-editor-dont" className="block text-xs font-semibold text-ink">
							Don't (one per line)
						</label>
						<textarea
							id="tenant-editor-dont"
							value={dontText}
							onChange={e => setDontText(e.target.value)}
							rows={4}
							className="mt-1 w-full rounded-md border border-border-secondary bg-panel p-3 text-xs text-ink"
						/>
					</div>
				</div>
				{state === 'error' && (
					<p className="mt-3 text-xs font-medium text-red-600">Save failed — try again.</p>
				)}
				{state === 'unauthed' && (
					<p className="mt-3 text-xs font-medium text-red-600">
						Your session expired —{' '}
						<a href="/signin" className="underline">
							sign in
						</a>{' '}
						and try again.
					</p>
				)}
				<div className="mt-5 flex justify-end gap-2">
					<button
						type="button"
						onClick={() => setOpen(false)}
						className="rounded-md px-3 py-1.5 text-xs font-semibold text-ink-light hover:text-ink"
					>
						Cancel
					</button>
					<button
						type="button"
						onClick={save}
						disabled={state === 'saving'}
						className="rounded-md bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
					>
						{state === 'saving' ? 'Saving…' : 'Save page'}
					</button>
				</div>
			</div>
		</div>
	);
}
