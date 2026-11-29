/**
 * Thin Svelte 5 bridge: turns any pure store (`read` + `subscribe`) into a rune
 * so components read `state.value` reactively, with no `onMount` boilerplate.
 *
 * The subscription is eager and lives for the app lifetime (stores are singletons).
 */
export interface ReactiveState<T> {
	readonly value: T;
	/** Re-reads the underlying store (e.g. after a silent `init`). */
	sync(): void;
}

export function createReactiveState<T>(
	read: () => T,
	subscribe: (notify: () => void) => () => void
): ReactiveState<T> {
	let value = $state(read());
	const sync = (): void => {
		value = read();
	};
	subscribe(sync);
	return {
		get value() {
			return value;
		},
		sync
	};
}
