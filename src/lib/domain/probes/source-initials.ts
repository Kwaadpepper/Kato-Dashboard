/**
 * Extracts 2 to 4 uppercase initials from a source name.
 *
 * Examples:
 * - "Status Page" -> "SP"
 * - "CloudWatch" -> "CW"
 * - "StatusPage (dev)" -> "SPD"
 * - "kuma_prod" -> "KP"
 * - "kuma-1" -> "K1"
 * - "prometheus" -> "PRO"
 */
export function getSourceInitials(sourceName: string): string {
	const trimmed = sourceName.trim();
	if (!trimmed) return 'SRC';

	// Check for parenthetical identifier like "StatusPage (prod)" -> "SPP"
	const parenMatch = trimmed.match(/^([^(]+)\(([^)]+)\)$/);
	if (parenMatch) {
		const mainInitials = getSourceInitials(parenMatch[1]).slice(0, 2);
		const rawSub = parenMatch[2].trim();
		const subTokens = rawSub.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_-]+/).filter(Boolean);
		let subInitials: string;
		if (subTokens.length >= 2) {
			subInitials = subTokens.map((t) => t[0]).join('').slice(0, 2);
		} else if (rawSub.length <= 2) {
			subInitials = rawSub;
		} else {
			subInitials = rawSub[0];
		}
		return (mainInitials + subInitials).toUpperCase().slice(0, 4);
	}

	// Split camelCase / PascalCase words like "AcmeMonitor" -> "Acme Monitor"
	const spaced = trimmed.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

	// Split by space, underscore, or hyphen
	const tokens = spaced.split(/[\s_-]+/).filter(Boolean);

	if (tokens.length >= 2) {
		// Take first letter or alphanumeric char of each token
		const letters = tokens.map((t) => t[0]).join('');
		return letters.toUpperCase().slice(0, 4);
	}

	// Single token: take up to 3-4 chars
	const single = tokens[0] || trimmed;
	if (single.length <= 4) {
		return single.toUpperCase();
	}

	const clean = single.toUpperCase();
	return clean.slice(0, 3);
}
