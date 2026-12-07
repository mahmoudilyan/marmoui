export function Badge({ tone }: { tone: 'info' | 'danger' | 'ok' }) {
	if (tone === 'danger') return <span className="rounded-md bg-red-100 text-red-600 px-2">Error</span>;
	if (tone === 'ok') return <span className="rounded-md bg-green-500 text-white px-2">OK</span>;
	return (
		<span className="rounded-md bg-blue-500 text-gray-500 border border-gray-200 px-2">
			<i className="bg-[#4f46e5] text-[#123456]">Info</i>
		</span>
	);
}
