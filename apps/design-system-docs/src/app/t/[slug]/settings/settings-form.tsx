'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function SettingsForm({
	slug,
	initialName,
	initialScope,
	initialLogoUrl,
}: {
	slug: string;
	initialName: string;
	initialScope: 'blended' | 'isolated';
	initialLogoUrl: string | null;
}) {
	const router = useRouter();
	const [name, setName] = useState(initialName);
	const [scope, setScope] = useState(initialScope);
	const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
	const [status, setStatus] = useState<'idle' | 'busy' | 'error' | 'unauthed'>('idle');

	function failFrom(res: Response | null) {
		setStatus(res?.status === 401 ? 'unauthed' : 'error');
	}

	async function save() {
		setStatus('busy');
		let res: Response;
		try {
			res = await fetch('/api/tenant', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name, mcpScope: scope }),
			});
		} catch {
			failFrom(null);
			return;
		}
		if (!res.ok) {
			failFrom(res);
			return;
		}
		setStatus('idle');
		router.refresh();
	}

	async function uploadLogo(file: File) {
		setStatus('busy');
		let res: Response;
		try {
			const form = new FormData();
			form.set('file', file);
			res = await fetch('/api/tenant/logo', { method: 'POST', body: form });
		} catch {
			failFrom(null);
			return;
		}
		if (!res.ok) {
			failFrom(res);
			return;
		}
		const json = (await res.json()) as { logoUrl: string };
		setLogoUrl(json.logoUrl);
		setStatus('idle');
		router.refresh();
	}

	return (
		<div className="mt-8 flex flex-col gap-8">
			<div>
				<label htmlFor="tenant-settings-name" className="block text-xs font-semibold text-ink">
					Workspace name
				</label>
				<input
					id="tenant-settings-name"
					value={name}
					onChange={e => setName(e.target.value)}
					className="mt-1 w-full rounded-md border border-border-secondary bg-panel p-2.5 text-sm text-ink"
				/>
			</div>

			<fieldset>
				<legend className="text-xs font-semibold text-ink">MCP scope</legend>
				<p className="mt-1 text-xs text-ink-light">
					Blended serves your design system plus Marmo Core fallback. Isolated serves only your
					design system — and freezes automatic upstream sync (you'll be notified of Marmo updates
					instead).
				</p>
				<div className="mt-3 flex gap-3">
					{(['blended', 'isolated'] as const).map(v => (
						<label
							key={v}
							className={`flex-1 cursor-pointer rounded-lg border p-3 text-sm ${
								scope === v ? 'border-primary-600 bg-primary-50' : 'border-border-secondary bg-panel'
							}`}
						>
							<input
								type="radio"
								name="scope"
								value={v}
								checked={scope === v}
								onChange={() => setScope(v)}
								className="mr-2"
							/>
							{v === 'blended' ? 'Blended (default)' : 'Isolated — own MCP only'}
						</label>
					))}
				</div>
			</fieldset>

			<div>
				<label className="block text-xs font-semibold text-ink">Logo</label>
				{logoUrl ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img src={logoUrl} alt="Current logo" className="mt-2 h-10 w-auto" />
				) : (
					<p className="mt-1 text-xs text-ink-muted">No logo yet.</p>
				)}
				<input
					type="file"
					accept="image/png,image/jpeg,image/svg+xml,image/webp"
					onChange={e => e.target.files?.[0] && uploadLogo(e.target.files[0])}
					className="mt-2 block text-xs text-ink"
				/>
			</div>

			{status === 'error' && <p className="text-xs font-medium text-red-600">Something failed — retry.</p>}
			{status === 'unauthed' && (
				<p className="text-xs font-medium text-red-600">
					Your session expired —{' '}
					<a href="/signin" className="underline">
						sign in
					</a>{' '}
					and try again.
				</p>
			)}
			<div>
				<button
					type="button"
					onClick={save}
					disabled={status === 'busy'}
					className="rounded-md bg-primary-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
				>
					{status === 'busy' ? 'Saving…' : 'Save settings'}
				</button>
				<a href={`/t/${slug}`} className="ml-3 text-xs font-medium text-ink-light hover:text-ink">
					Back to design system
				</a>
			</div>
		</div>
	);
}
