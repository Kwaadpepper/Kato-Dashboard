import type { Action } from 'svelte/action';

export type ClickOutsideCloseReason = 'outside' | 'escape';

export interface ClickOutsideParams {
	/** Listeners are only active while enabled (default: true). */
	enabled?: boolean;
	/** Close when `Escape` is pressed (default: true). */
	closeOnEscape?: boolean;
	/** Called on a click outside `node` or when `Escape` is pressed. */
	onClose: (reason: ClickOutsideCloseReason) => void;
}

/**
 * Closes a menu / popover on outside click (capture phase) or `Escape`.
 *
 * @example <div use:clickOutside={{ enabled: open, onClose: () => (open = false) }}>
 */
export const clickOutside: Action<HTMLElement, ClickOutsideParams> = (node, initial) => {
	let params = initial;
	let attached = false;

	const onClick = (event: MouseEvent): void => {
		if (event.target instanceof Node && !node.contains(event.target)) {
			params.onClose('outside');
		}
	};
	const onKeydown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape' && (params.closeOnEscape ?? true)) {
			event.preventDefault();
			event.stopPropagation();
			params.onClose('escape');
		}
	};

	function sync(): void {
		const shouldAttach = params.enabled ?? true;
		if (shouldAttach === attached) return;
		attached = shouldAttach;
		if (shouldAttach) {
			document.addEventListener('click', onClick, true);
			document.addEventListener('keydown', onKeydown);
		} else {
			document.removeEventListener('click', onClick, true);
			document.removeEventListener('keydown', onKeydown);
		}
	}

	sync();

	return {
		update(next) {
			params = next;
			sync();
		},
		destroy() {
			params = { ...params, enabled: false };
			sync();
		}
	};
};
