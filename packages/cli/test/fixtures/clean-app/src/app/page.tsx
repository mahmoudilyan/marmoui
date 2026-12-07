import { Button } from '@/components/ui/button';

const items = ['Plan', 'Build', 'Ship'];

export default function Page() {
	return (
		<main className="min-h-screen bg-background text-foreground">
			<header className="flex items-center justify-between border-b border-border px-6 py-4">
				<a href="#content" className="text-sm font-semibold">
					Skip to content
				</a>
				<Button variant="ghost">Sign in</Button>
			</header>
			<section id="content" className="mx-auto max-w-3xl px-6 py-16">
				<h1 className="text-4xl font-bold">Clean app</h1>
				<p className="mt-4 text-muted-foreground">Everything here uses the theme tokens.</p>
				<ul className="mt-8 grid gap-4">
					{items.map(item => (
						<li key={item} className="card rounded-md border border-border p-4">
							{item}
						</li>
					))}
				</ul>
				<Button className="mt-8">Get started</Button>
				{/* Issue #1234 tracks the copy review; not a color. */}
				<p className="mt-2 text-xs text-muted-foreground">Ticket #1234 · see &#169; notice</p>
			</section>
		</main>
	);
}
