// Pure helpers for validating uploaded logo image content against its
// declared MIME type. No server deps so these are unit-testable in
// isolation and reusable outside the route handler.

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const WEBP_RIFF = [0x52, 0x49, 0x46, 0x46]; // 'RIFF'
const WEBP_WEBP = [0x57, 0x45, 0x42, 0x50]; // 'WEBP'

function matchesBytes(bytes: Buffer, offset: number, expected: number[]): boolean {
	if (bytes.length < offset + expected.length) return false;
	for (let i = 0; i < expected.length; i++) {
		if (bytes[offset + i] !== expected[i]) return false;
	}
	return true;
}

/** Strips an optional UTF-8 BOM, then leading whitespace, XML prologs,
 * doctypes, and comments, so `<svg` can be found at the start. */
function stripSvgPreamble(text: string): string {
	let s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
	for (;;) {
		const trimmed = s.replace(/^\s+/, '');
		if (trimmed.startsWith('<?xml')) {
			const end = trimmed.indexOf('?>');
			if (end === -1) return trimmed;
			s = trimmed.slice(end + 2);
			continue;
		}
		if (trimmed.startsWith('<!--')) {
			const end = trimmed.indexOf('-->');
			if (end === -1) return trimmed;
			s = trimmed.slice(end + 3);
			continue;
		}
		if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype')) {
			const end = trimmed.indexOf('>');
			if (end === -1) return trimmed;
			s = trimmed.slice(end + 1);
			continue;
		}
		return trimmed;
	}
}

/** Verifies file content matches its declared MIME type via magic bytes
 * (raster formats) or a lenient structural check (SVG). */
export function validateImageContent(type: string, bytes: Buffer): boolean {
	switch (type) {
		case 'image/png':
			return matchesBytes(bytes, 0, PNG_MAGIC);
		case 'image/jpeg':
			return matchesBytes(bytes, 0, JPEG_MAGIC);
		case 'image/webp':
			return matchesBytes(bytes, 0, WEBP_RIFF) && matchesBytes(bytes, 8, WEBP_WEBP);
		case 'image/svg+xml': {
			let text: string;
			try {
				text = bytes.toString('utf8');
			} catch {
				return false;
			}
			return stripSvgPreamble(text).toLowerCase().startsWith('<svg');
		}
		default:
			return false;
	}
}

const SVG_DENYLIST: RegExp[] = [
	/<script/i,
	/javascript:/i,
	// Anchored to attribute position: requires a preceding whitespace, quote,
	// or `<` so legit attribute names like `patternContentUnits` (which
	// contain "on" + letters + "=" as a substring) aren't misflagged.
	/[\s"'<]on[a-z]+\s*=/i,
	/<foreignObject/i,
	/href\s*=\s*["']?\s*data:/i,
	// External <use> references: catches http:, https:, and protocol-relative
	// (//host/...) hrefs, which browsers resolve just like an absolute URL.
	// Also matches backslash variants (\\, \/) which WHATWG URL parser normalizes to //.
	/<use[^>]+href\s*=\s*["']?\s*(?:https?:|[\\/]{2})/i,
	// XML character/entity references can smuggle a javascript:/data: URI
	// past the substring checks above (e.g. `&#106;avascript:`), since they
	// decode at render time. Reject any reference beyond the five predefined
	// XML entities (amp, lt, gt, quot, apos) — logo SVGs don't need them.
	/&#/i,
	/&(?!amp;|lt;|gt;|quot;|apos;)[a-z][a-z0-9]*;/i,
	// Custom entity declarations in an internal DTD subset (classic XXE/entity
	// expansion vector).
	/<!ENTITY/i,
];

/** Conservative denylist check for SVG payloads. False positives on
 * exotic-but-legit SVGs are acceptable for a logo upload. */
export function svgIsSafe(text: string): boolean {
	return !SVG_DENYLIST.some((pattern) => pattern.test(text));
}
