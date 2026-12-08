// marmo-drift-ignore-file -- deliberate bad example: the "before" screen shows design drift on purpose

/*
 * WHY THIS FILE IS OFF-SYSTEM ON PURPOSE
 *
 * This is the "Without Marmo" half of the before/after visuals: a billing
 * card the way an AI agent often writes it when nothing checks its output.
 * Every hardcoded hex, palette class, arbitrary px value, odd radius and raw
 * <button>/<input> below is intentional, so visitors see real drift rendered
 * for real. Do not "fix" it and do not copy from it.
 *
 * The numbered markers (in the flow, or on the card corners outside its
 * edge, so they never cover text) map to BILLING_FINDINGS in drift-examples.ts. Those
 * findings were checked by running `npx marmoui drift` (0.3.0) on a copy of
 * this file without the ignore comment; keep them in sync if you edit the
 * markup. The fixed version is marmo-screen.tsx.
 */

import { Marker } from './shared';

export function DriftedBillingScreen({
	compact = false,
	markers = true,
	fill = false,
}: {
	/** Hide the form block, for tight spots (hero, toggle). */
	compact?: boolean;
	/** Show the numbered finding markers. */
	markers?: boolean;
	/**
	 * Stretch to the parent's height and pin the action row to the bottom, so
	 * the card matches MarmoBillingScreen's size when they are overlaid
	 * (BeforeAfterSlider).
	 */
	fill?: boolean;
}) {
	return (
		<div
			className={
				'relative rounded-[10px] border border-gray-300 bg-white p-[13px] shadow-[0_2px_9px_rgba(0,0,0,0.13)]' +
				(fill ? ' flex h-full flex-col' : '')
			}
		>
			{markers && <Marker n={3} side="before" className="-left-3 -top-3" />}
			<div className="flex items-center justify-between">
				<h3 className="text-[17px] font-bold text-slate-900">Billing</h3>
				<span className="rounded-full bg-green-200 px-[7px] py-[1px] text-[11px] text-green-800">Active</span>
			</div>

			<div className="mt-[18px] flex items-center justify-between gap-2 rounded-sm border border-blue-200 bg-blue-50 p-[13px]">
				<div className="flex min-w-0 items-center gap-2">
					{markers && <Marker n={6} side="before" inline />}
					<div className="min-w-0">
						<p className="text-[15px] font-semibold text-gray-800">Growth plan</p>
						<p className="truncate text-[13px] text-gray-500">$49 per month · renews Jan 8</p>
					</div>
				</div>
				<button className="shrink-0 rounded-3xl bg-gradient-to-r from-indigo-500 to-purple-600 px-[22px] py-[7px] text-[13px] font-semibold text-white">
					Upgrade
				</button>
			</div>

			{!compact && (
				<div className="mt-[18px]">
					<div className="flex items-center gap-2">
						{markers && <Marker n={5} side="before" inline />}
						<label className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">Billing email</label>
					</div>
					<input
						aria-label="Billing email"
						defaultValue="ops@acme.dev"
						className="mt-[5px] block w-full border border-[#ccc] px-[5px] py-[3px] text-[14px] text-gray-900"
					/>
				</div>
			)}

			{fill && <div aria-hidden className="flex-1" />}
			<div className="mt-[18px] flex flex-wrap items-center gap-[9px]">
				<span className="flex items-center gap-1.5">
					{markers && <Marker n={2} side="before" inline />}
					<button className="text-[13px] text-blue-500 underline">Download invoice</button>
				</span>
				<span className="ml-auto flex gap-[9px]">
					<button className="rounded-none border border-gray-400 bg-gray-100 px-[11px] py-[6px] text-[14px] text-gray-700">
						Cancel
					</button>
					<span className="flex items-center gap-1.5">
						{markers && <Marker n={1} side="before" inline />}
						<button
							className="rounded-[10px] px-[15px] py-[6px] text-[14px] font-medium text-white"
							style={{ backgroundColor: '#3b82f6' }}
						>
							Save changes
						</button>
					</span>
				</span>
			</div>
			{markers && <Marker n={4} side="before" className="-bottom-3 -right-3" />}
		</div>
	);
}
