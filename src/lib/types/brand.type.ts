declare const BRAND: unique symbol;

/**
 * Compile-time nominal brand for domain Value Objects and Identifiers.
 * Zero runtime overhead; prevents accidentally mixing primitives across domain concepts.
 */
export type Brand<T, Name extends string> = T & { readonly [BRAND]: Name };
