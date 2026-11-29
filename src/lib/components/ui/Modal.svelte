<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open,
		onclose,
		variant = 'center',
		labelledBy,
		ariaLabel,
		boxClass = '',
		children
	}: {
		open: boolean;
		onclose: () => void;
		variant?: 'center' | 'drawer-right';
		labelledBy?: string;
		ariaLabel?: string;
		boxClass?: string;
		children: Snippet;
	} = $props();

	let dialogEl: HTMLDialogElement | undefined = $state();
	let boxEl: HTMLDivElement | undefined = $state();

	// Declarative light-dismiss (Chromium/Firefox); typed spread for DOM typings
	const closedByAttr = { closedby: 'any' } as Record<string, string>;

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) dialogEl.showModal();
		else if (!open && dialogEl.open) dialogEl.close();
	});

	// Native close event (Escape, light dismiss, form method=dialog)
	function handleClose() {
		if (open) onclose();
	}

	// Safari fallback: require both pointerdown and pointerup outside the box
	const needsFallback =
		typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype);
	let downOutside = false;

	function isOutside(e: PointerEvent): boolean {
		if (!boxEl) return false;
		const r = boxEl.getBoundingClientRect();
		return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
	}

	function handlePointerDown(e: PointerEvent) {
		if (!needsFallback) return;
		downOutside = isOutside(e);
	}

	function handlePointerUp(e: PointerEvent) {
		if (!needsFallback) return;
		const shouldClose = downOutside && isOutside(e);
		downOutside = false;
		if (shouldClose) dialogEl?.close();
	}

	const boxVariant = $derived(
		variant === 'drawer-right'
			? 'w-full max-w-none h-full max-h-none rounded-none sm:w-[28rem] sm:max-w-[90vw] sm:rounded-l-2xl sm:rounded-r-none'
			: 'w-11/12 max-w-2xl max-h-[85vh]'
	);
</script>

<dialog
	bind:this={dialogEl}
	class="modal open:bg-black/70 open:backdrop-blur-xs {variant === 'drawer-right'
		? 'modal-end sm:items-stretch sm:justify-items-end'
		: 'modal-middle'}"
	aria-labelledby={labelledBy}
	aria-label={labelledBy ? undefined : ariaLabel}
	{...closedByAttr}
	onclose={handleClose}
	onpointerdown={handlePointerDown}
	onpointerup={handlePointerUp}
>
	<div
		bind:this={boxEl}
		class="modal-box bg-base-200 text-base-content border border-base-300 {boxVariant} {boxClass}"
	>
		{@render children()}
	</div>
</dialog>
