import * as z from "zod";

export type Result<T, E> =
    | { ok: true; value: T }
    | { ok: false; error: E };

export const Ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const Err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export function mapResult<T, U, E>(
    res: Result<T, E>,
    fn: (value: T) => U
): Result<U, E> {
    return res.ok ? Ok(fn(res.value)) : res;
}

export function flatMapResult<T, U, E>(
    res: Result<T, E>,
    fn: (value: T) => Result<U, E>
): Result<U, E> {
    return res.ok ? fn(res.value) : res;
}

export type ValidationError = Record<string, string>;

export function validateSchema<T extends z.ZodType>(
    schema: T,
    data: unknown
): Result<z.output<T>, ValidationError> {
    const parsed = schema.safeParse(data);

    if (!parsed.success) {
        const errors: ValidationError = {};
        for (const issue of parsed.error.issues) {
            const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
            errors[key] = issue.message;
        }
        return Err(errors);
    }

    return Ok(parsed.data);
}

export const validateWith =
    <T extends z.ZodType>(schema: T) =>
        (data: unknown): Result<z.output<T>, ValidationError> =>
            validateSchema(schema, data);
