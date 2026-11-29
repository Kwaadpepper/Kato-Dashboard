import * as z from 'zod';
import { validateWith } from '../utils/validation.ts';

const loginSchema = z.object({
	password: z.string().min(1, 'Password is required')
});

export function loginRequest(formData: FormData) {
	return validateWith(loginSchema)({
		password: formData.get('password')
	});
}
