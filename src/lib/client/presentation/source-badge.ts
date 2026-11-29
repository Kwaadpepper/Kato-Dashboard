/**
 * Presentation helper for deterministic source badges across dark, light, and amoled themes.
 */

import { getSourceInitials } from '../../domain/probes/source-initials.ts';
import { hashString } from '../../shared/hash.ts';

export interface SourceBadge {
	initials: string;
	source: string;
	className: string;
}

/**
 * Curated palette of 7 non-conflicting accent styles (excludes green/red/amber).
 * Uses `[[data-theme=light]_&]:` overrides for WCAG AA contrast on light backgrounds
 * while keeping crisp luminous badges on dark and AMOLED surfaces.
 */
const SOURCE_PALETTE = [
	'border-cyan-500/50 bg-cyan-500/15 text-cyan-300 [[data-theme=light]_&]:border-cyan-400/60 [[data-theme=light]_&]:bg-cyan-100 [[data-theme=light]_&]:text-cyan-800',
	'border-violet-500/50 bg-violet-500/15 text-violet-300 [[data-theme=light]_&]:border-violet-400/60 [[data-theme=light]_&]:bg-violet-100 [[data-theme=light]_&]:text-violet-800',
	'border-sky-500/50 bg-sky-500/15 text-sky-300 [[data-theme=light]_&]:border-sky-400/60 [[data-theme=light]_&]:bg-sky-100 [[data-theme=light]_&]:text-sky-800',
	'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-300 [[data-theme=light]_&]:border-fuchsia-400/60 [[data-theme=light]_&]:bg-fuchsia-100 [[data-theme=light]_&]:text-fuchsia-800',
	'border-indigo-500/50 bg-indigo-500/15 text-indigo-300 [[data-theme=light]_&]:border-indigo-400/60 [[data-theme=light]_&]:bg-indigo-100 [[data-theme=light]_&]:text-indigo-800',
	'border-teal-500/50 bg-teal-500/15 text-teal-300 [[data-theme=light]_&]:border-teal-400/60 [[data-theme=light]_&]:bg-teal-100 [[data-theme=light]_&]:text-teal-800',
	'border-pink-500/50 bg-pink-500/15 text-pink-300 [[data-theme=light]_&]:border-pink-400/60 [[data-theme=light]_&]:bg-pink-100 [[data-theme=light]_&]:text-pink-800'
] as const;

/**
 * Returns the source badge descriptor including initials and deterministic color styling.
 */
export function getSourceBadge(
	source: string | null | undefined,
	customInitials?: string | null
): SourceBadge {
	const rawSource = (source || 'Default').trim();
	const normalizedCustom = customInitials?.trim().toUpperCase();
	const initials = normalizedCustom || getSourceInitials(rawSource);
	const colorIndex = hashString(rawSource.toLowerCase()) % SOURCE_PALETTE.length;

	return {
		initials,
		source: rawSource,
		className: SOURCE_PALETTE[colorIndex]
	};
}
