/**
 * Generic persisted store (pure TypeScript, no Svelte runes).
 *
 * Centralizes what every client-side preference module used to re-implement:
 * - SSR-safe `localStorage` access (`try/catch`, no `window` on the server)
 * - validation of stored / default values
 * - priority `localStorage > bffDefault > fallback`
 * - `Set<Listener>` with isolated error handling
 * - optional `onApply` side-effect hook (DOM sync, etc.)
 */

export type StoreListener<T> = (value: T) => void;

export interface PersistedStoreOptions<T> {
	/** Log prefix, e.g. `Theme` -> `[Theme] ...` */
	label: string;
	/** `localStorage` key. When omitted, the store is memory-only. */
	key?: string;
	/** Value used when neither storage nor BFF default provides a valid value. */
	fallback: T;
	/** Parses a raw stored string. Returns `undefined` when invalid. */
	parse?: (raw: string) => T | undefined;
	/** Serializes a value for storage (default: `String(value)`). */
	serialize?: (value: T) => string;
	/** Validates a value supplied by the BFF or `set()`. Default: always valid. */
	validate?: (value: T) => boolean;
	/** Side-effect invoked whenever the value is applied (set / init). */
	onApply?: (value: T) => void;
}

export interface SetOptions {
	/** Write to `localStorage` (default: true) */
	persist?: boolean;
	/** Notify subscribers (default: true) */
	notify?: boolean;
}

export interface SubscribeOptions {
	/** Invoke the listener immediately with the current value (default: true) */
	immediate?: boolean;
}

export interface PersistedStore<T> {
	/** Current in-memory value. */
	get(): T;
	/** Reads the raw persisted value, `undefined` when absent / invalid / unavailable. */
	readStored(): T | undefined;
	/** Resolves `localStorage > bffDefault > fallback` without mutating the store. */
	resolve(bffDefault?: T): T;
	/** Resolves and silently stores the value (no persist, no notification, no `onApply`). */
	refresh(bffDefault?: T): T;
	/** Resolves, applies (`onApply`) and notifies subscribers. Does not persist. */
	init(bffDefault?: T): T;
	/** Updates the value. Invalid values are ignored. Returns `true` when accepted. */
	set(value: T, options?: SetOptions): boolean;
	/** Notifies subscribers with the current value. */
	notify(): void;
	subscribe(listener: StoreListener<T>, options?: SubscribeOptions): () => void;
}

/** Returns `localStorage` when available (browser), `null` on the server / when blocked. */
export function getSafeStorage(): Storage | null {
	if (typeof window === 'undefined') return null;
	try {
		return localStorage;
	} catch {
		return null;
	}
}

export function createPersistedStore<T>(options: PersistedStoreOptions<T>): PersistedStore<T> {
	const { label, key, fallback, parse, serialize, validate, onApply } = options;
	const listeners = new Set<StoreListener<T>>();
	let current: T = fallback;

	const isValid = (value: T): boolean => (validate ? validate(value) : true);

	function readStored(): T | undefined {
		if (!key || typeof window === 'undefined') return undefined;
		try {
			const raw = localStorage.getItem(key);
			if (raw === null) return undefined;
			const parsed = parse ? parse(raw) : undefined;
			return parsed !== undefined && isValid(parsed) ? parsed : undefined;
		} catch (err) {
			console.warn(`[${label}] Error reading localStorage:`, err);
			return undefined;
		}
	}

	function resolve(bffDefault?: T): T {
		const stored = readStored();
		if (stored !== undefined) return stored;
		if (bffDefault !== undefined && isValid(bffDefault)) return bffDefault;
		return fallback;
	}

	function notify(): void {
		for (const listener of listeners) {
			try {
				listener(current);
			} catch (err) {
				console.error(`[${label}] Listener error:`, err);
			}
		}
	}

	function persistValue(value: T): void {
		if (!key || typeof window === 'undefined') return;
		try {
			localStorage.setItem(key, serialize ? serialize(value) : String(value));
		} catch (err) {
			console.warn(`[${label}] Error writing to localStorage:`, err);
		}
	}

	function set(value: T, opts: SetOptions = {}): boolean {
		if (!isValid(value)) return false;
		const { persist = true, notify: shouldNotify = true } = opts;
		current = value;
		if (persist) persistValue(value);
		onApply?.(value);
		if (shouldNotify) notify();
		return true;
	}

	return {
		get: () => current,
		readStored,
		resolve,
		refresh(bffDefault) {
			current = resolve(bffDefault);
			return current;
		},
		init(bffDefault) {
			const value = resolve(bffDefault);
			set(value, { persist: false });
			return current;
		},
		set,
		notify,
		subscribe(listener, subscribeOptions = {}) {
			const { immediate = true } = subscribeOptions;
			listeners.add(listener);
			if (immediate) listener(current);
			return () => {
				listeners.delete(listener);
			};
		}
	};
}
