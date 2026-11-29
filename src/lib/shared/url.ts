/**
 * Cleans a URL for condensed, readable display in monitoring cards.
 * Strips protocol (http://, https://) and trailing slash if redundant.
 */
export function cleanDisplayUrl(url?: string | null): string {
	if (!url) return '';
	let cleaned = url.trim();

	// Strip protocol
	cleaned = cleaned.replace(/^https?:\/\//i, '');

	// Strip trailing slash if single (e.g. domain.com/ -> domain.com)
	if (cleaned.endsWith('/') && !cleaned.slice(0, -1).includes('/')) {
		cleaned = cleaned.slice(0, -1);
	}

	return cleaned;
}

/**
 * Validates that a URL uses an explicit http:// or https:// scheme so it is safe
 * to render as an external anchor href (blocks javascript:, data:, or bare host:port).
 */
export function isSafeHttpUrl(url?: string | null): boolean {
	if (!url) return false;
	try {
		const parsed = new URL(url.trim());
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}
