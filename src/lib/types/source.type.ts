import * as z from 'zod';
import type { Brand } from './brand.type.ts';

/** Active monitoring source identifier (e.g. "kuma_prod", "primary") */
export type SourceId = Brand<string, 'SourceId'>;

export const sourceIdSchema = z
	.string()
	.trim()
	.min(1)
	.refine((_): _ is SourceId => true);

export interface NormalizedSource {
	id: SourceId;
	name: string;
	description?: string;
}

/** Brands a source identifier string as SourceId. */
export function toSourceId(name: string): SourceId {
	return sourceIdSchema.parse(name);
}
