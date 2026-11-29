import type { Action } from 'svelte/action';

export interface PullToRefreshParams {
	/** Gesture is ignored while disabled, e.g. on desktop (default: true). */
	enabled?: boolean;
	/** Pull distance (px) at which releasing triggers a refresh (default: 50). */
	threshold?: number;
	/** Maximum reported pull distance in px (default: 80). */
	maxDistance?: number;
	/** Reports the current pull distance (0 when idle / released). */
	onPullChange?: (distance: number) => void;
	/** Called when the gesture is released past the threshold. */
	onRefresh: () => void | Promise<void>;
}

/**
 * Mobile pull-to-refresh touch gesture. Only starts when `node` is scrolled to the top.
 * Calls `onRefresh` when released beyond `threshold`; further gestures are ignored
 * until the returned promise settles.
 */
export const pullToRefresh: Action<HTMLElement, PullToRefreshParams> = (node, initial) => {
	let params = initial;
	let startY = 0;
	let pulling = false;
	let refreshing = false;
	let distance = 0;

	const report = (value: number): void => {
		distance = value;
		params.onPullChange?.(value);
	};
	const isEnabled = (): boolean => params.enabled ?? true;

	function onTouchStart(e: TouchEvent): void {
		if (!isEnabled() || refreshing || node.scrollTop > 0) return;
		const touch = e.touches[0];
		if (!touch) return;
		startY = touch.clientY;
		pulling = true;
	}

	function onTouchMove(e: TouchEvent): void {
		if (!pulling || refreshing) return;
		const touch = e.touches[0];
		if (!touch) return;
		if (node.scrollTop > 0) {
			pulling = false;
			report(0);
			return;
		}
		const diff = touch.clientY - startY;
		report(diff > 0 ? Math.min(params.maxDistance ?? 80, Math.floor(diff * 0.45)) : 0);
	}

	async function onTouchEnd(): Promise<void> {
		if (!pulling || refreshing) return;
		pulling = false;
		if (distance >= (params.threshold ?? 50)) {
			refreshing = true;
			try {
				await params.onRefresh();
			} finally {
				refreshing = false;
			}
		}
		report(0);
	}

	node.addEventListener('touchstart', onTouchStart, { passive: true });
	node.addEventListener('touchmove', onTouchMove, { passive: true });
	node.addEventListener('touchend', onTouchEnd);
	node.addEventListener('touchcancel', onTouchEnd);

	return {
		update(next) {
			params = next;
		},
		destroy() {
			node.removeEventListener('touchstart', onTouchStart);
			node.removeEventListener('touchmove', onTouchMove);
			node.removeEventListener('touchend', onTouchEnd);
			node.removeEventListener('touchcancel', onTouchEnd);
		}
	};
};
