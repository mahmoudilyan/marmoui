import propsData from '@/data/component-props.json';

interface PropInfo {
	name: string;
	type: string;
	required: boolean;
	description?: string;
	defaultValue?: string;
}

interface PropsTableProps {
	componentName: string;
}

const allProps = propsData as unknown as Record<string, { props?: PropInfo[] } | undefined>;

/**
 * Server component: reads the generated props JSON at build time and renders
 * the table straight into the page HTML. No client fetch, so it works on a
 * static host and the props are visible to crawlers.
 */
export function PropsTable({ componentName }: PropsTableProps) {
	const props = allProps[componentName]?.props ?? [];

	if (props.length === 0) {
		return null;
	}

	return (
		<div className="my-8">
			<h2 className="text-2xl font-semibold mb-4">Props</h2>
			<div className="overflow-x-auto">
				<table className="w-full border-collapse">
					<thead>
						<tr className="border-b">
							<th className="text-left py-3 px-4 font-semibold bg-bg">Prop</th>
							<th className="text-left py-3 px-4 font-semibold bg-bg">Type</th>
							<th className="text-left py-3 px-4 font-semibold bg-bg">Default</th>
							<th className="text-left py-3 px-4 font-semibold bg-bg">Description</th>
						</tr>
					</thead>
					<tbody>
						{props.map(prop => (
							<tr key={prop.name} className="border-b hover:bg-bg transition-colors">
								<td className="py-3 px-4">
									<code className="text-sm font-mono bg-secondary px-2 py-1 rounded">
										{prop.name}
										{prop.required && <span className="text-destructive ml-1">*</span>}
									</code>
								</td>
								<td className="py-3 px-4">
									<code className="text-xs font-mono text-ink break-all">{prop.type}</code>
								</td>
								<td className="py-3 px-4">
									{prop.defaultValue ? (
										<code className="text-xs font-mono bg-secondary px-2 py-1 rounded">
											{prop.defaultValue}
										</code>
									) : (
										<span className="text-muted-foreground text-sm">-</span>
									)}
								</td>
								<td className="py-3 px-4 text-sm text-muted-foreground">{prop.description || '-'}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<p className="text-xs text-muted-foreground mt-4">
				<span className="text-destructive">*</span> Required prop
			</p>
		</div>
	);
}
