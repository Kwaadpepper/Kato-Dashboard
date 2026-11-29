<script lang="ts">
	import { marked } from 'marked';
	import X from 'lucide-svelte/icons/x';
	import CircleHelp from 'lucide-svelte/icons/circle-help';
	import helpFr from '#lib/assets/help/help.fr.md?raw';
	import helpEn from '#lib/assets/help/help.en.md?raw';
	import { localeState } from '#lib/client';
	import Modal from '#lib/components/ui/Modal.svelte';

	let { isOpen = false, onclose }: { isOpen: boolean; onclose: () => void } = $props();

	const rawMarkdown = $derived(localeState.current === 'fr' ? helpFr : helpEn);
	const parsedHtml = $derived(marked.parse(rawMarkdown, { async: false }) as string);
</script>

<Modal
	open={isOpen}
	{onclose}
	variant="center"
	labelledBy="help-modal-title"
	boxClass="p-5 sm:p-6 flex flex-col gap-4 rounded-2xl shadow-2xl"
>
	<div class="flex items-center justify-between pb-3 border-b border-base-300 shrink-0">
		<div class="flex items-center gap-3">
			<div class="p-2 rounded-lg bg-primary/10 border border-primary/30 text-primary">
				<CircleHelp class="w-5 h-5" aria-hidden="true" />
			</div>
			<div>
				<h2 id="help-modal-title" class="text-base font-bold text-base-content">
					{localeState.t('helpModal.title')}
				</h2>
				<p class="text-xs text-base-content/70">{localeState.t('helpModal.subtitle')}</p>
			</div>
		</div>

		<!-- svelte-ignore a11y_autofocus -->
		<button
			type="button"
			autofocus
			onclick={onclose}
			class="btn btn-ghost btn-sm btn-square"
			aria-label={localeState.t('helpModal.closeAria')}
		>
			<X class="w-4 h-4" aria-hidden="true" />
		</button>
	</div>

	<div class="help-markdown-content overflow-y-auto pr-2 flex-1 text-xs leading-relaxed text-base-content/80">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html parsedHtml}
	</div>

	<div class="pt-3 border-t border-base-300 flex items-center justify-between text-xs text-base-content/70 shrink-0">
		<span>{localeState.t('helpModal.tip', { key: localeState.current === 'fr' ? 'Échap' : 'Esc' })}</span>
		<button type="button" onclick={onclose} class="btn btn-primary btn-sm">
			{localeState.t('helpModal.closeBtn')}
		</button>
	</div>
</Modal>

<style>
	/* Markdown prose styled with DaisyUI semantic tokens (dark/light/amoled) */
	.help-markdown-content :global(h1) {
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--color-base-content);
		margin-bottom: 0.5rem;
	}

	.help-markdown-content :global(h2) {
		font-size: 0.95rem;
		font-weight: 600;
		color: var(--color-primary);
		margin-top: 1.25rem;
		margin-bottom: 0.5rem;
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.help-markdown-content :global(p) {
		margin-bottom: 0.75rem;
		color: color-mix(in oklab, var(--color-base-content) 75%, transparent);
	}

	.help-markdown-content :global(strong) {
		color: var(--color-base-content);
		font-weight: 600;
	}

	.help-markdown-content :global(hr) {
		border-color: var(--color-base-300);
		margin: 1rem 0;
	}

	.help-markdown-content :global(table) {
		width: 100%;
		border-collapse: collapse;
		margin: 0.75rem 0;
		border-radius: 0.5rem;
		overflow: hidden;
		border: 1px solid var(--color-base-300);
		background-color: var(--color-base-100);
	}

	.help-markdown-content :global(th) {
		background-color: var(--color-base-300);
		color: var(--color-base-content);
		font-weight: 600;
		text-align: left;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--color-base-300);
		font-size: 0.75rem;
	}

	.help-markdown-content :global(td) {
		padding: 0.45rem 0.75rem;
		border-bottom: 1px solid var(--color-base-300);
		font-size: 0.75rem;
		color: color-mix(in oklab, var(--color-base-content) 75%, transparent);
	}

	.help-markdown-content :global(tr:last-child td) {
		border-bottom: none;
	}

	.help-markdown-content :global(code) {
		background-color: var(--color-base-300);
		border: 1px solid var(--color-base-300);
		color: var(--color-primary);
		font-family: monospace;
		font-weight: 600;
		font-size: 0.7rem;
		padding: 0.15rem 0.35rem;
		border-radius: 0.25rem;
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
	}

	.help-markdown-content :global(ul) {
		list-style-type: disc;
		padding-left: 1.25rem;
		margin-bottom: 0.75rem;
	}

	.help-markdown-content :global(ol) {
		list-style-type: decimal;
		padding-left: 1.25rem;
		margin-bottom: 0.75rem;
	}

	.help-markdown-content :global(li) {
		margin-bottom: 0.35rem;
		color: color-mix(in oklab, var(--color-base-content) 75%, transparent);
	}
</style>
