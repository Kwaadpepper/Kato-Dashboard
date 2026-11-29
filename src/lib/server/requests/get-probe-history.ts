import * as z from 'zod';
import { probeIdSchema } from '../../types/probe.type.ts';
import { validateWith } from '../../shared/result.ts';

const getProbeHistorySchema = z.object({
	id: probeIdSchema
});

export function getProbeHistoryRequest(params: Record<string, string | undefined>) {
	return validateWith(getProbeHistorySchema)(params);
}
