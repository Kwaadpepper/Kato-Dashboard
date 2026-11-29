import type { Action } from 'svelte/action';

export interface ResizeObserverParams {
	/** Debounce for measurements after the first one (default: 150ms). */
	debounceMs?: number;
	/** Called with the content size. The first valid measurement is immediate. */
	onResize: (size: { width: number; height: number }) => void;
}

/**
 * Debounced `ResizeObserver`. The first non-empty measurement is delivered
 * immediately; subsequent ones are debounced. Empty (0-sized) rects are ignored.
 */
export const resizeObserver: Action<HTMLElement, ResizeObserverParams> = (node, initial) => {
	let params = initial;
	let first = true;
	let timer: ReturnType<typeof setTimeout> | null = null;

	const observer = new ResizeObserver((entries) => {
		const entry = entries[0];
		if (!entry) return;
		const { width, height } = entry.contentRect;
		if (width <= 0 || height <= 0) return;

		if (first) {
			first = false;
			params.onResize({ width, height });
			return;
		}

		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			params.onResize({ width, height });
		}, params.debounceMs ?? 150);
	});
	observer.observe(node);

	return {
		update(next) {
			params = next;
		},
		destroy() {
			if (timer) clearTimeout(timer);
			observer.disconnect();
		}
	};
};
