import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Renders tenant-authored page prose (ADR-0008). SECURITY: tenant content is
 * untrusted input in a shared process — it must only ever be rendered through
 * this component. No rehype-raw, no MDX evaluation, no dangerouslySetInnerHTML.
 * Styling rides the existing `.docs-prose` cascade.
 */
export function TenantMarkdown({ content }: { content: string }) {
	return (
		<div className="docs-prose w-full flex-1 min-w-0 [&>:first-child]:mt-0">
			<Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
		</div>
	);
}
