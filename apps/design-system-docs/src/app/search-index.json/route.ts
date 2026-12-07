import { NextResponse } from 'next/server';
import { buildSearchIndex } from '@/lib/content';

// Emitted once at build time as the static file `/search-index.json`.
export const dynamic = 'force-static';

export async function GET() {
	const searchIndex = await buildSearchIndex();

	const leaked = searchIndex.find(item => item.path.startsWith('patterns'));
	if (leaked) {
		throw new Error(`Private content leak: "${leaked.path}" reached the public search index.`);
	}

	return NextResponse.json(searchIndex);
}
