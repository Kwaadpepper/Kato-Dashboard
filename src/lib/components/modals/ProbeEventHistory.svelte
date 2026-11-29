<script lang="ts">
	import type { ProbeDetailViewModel } from '#lib/client/viewmodels/probe-detail.viewmodel.svelte';
	import { formatDurationCompact, formatEventDateTime } from '#lib/utils/probe-history';
	import CircleCheck from 'lucide-svelte/icons/circle-check';

	let { vm }: { vm: ProbeDetailViewModel } = $props();

	function dotClass(status: string): string {
		return status === 'down' ? 'bg-error' : status === 'degraded' ? 'bg-warning' : 'bg-success';
	}

	function titleClass(status: string): string {
		return status === 'down' ? 'text-error' : status === 'degraded' ? 'text-warning' : 'text-success';
	}
</script>

<section class="space-y-2.5 rounded-xl border border-base-300 bg-base-100 p-3">
	<span class="block font-mono text-[11px] font-semibold uppercase tracking-wider text-base-content/70">
		{vm.t('detailModal.eventsLog')}
	</span>

	{#if vm.historyEvents.length === 0}
		<div class="flex items-center gap-3 px-1 py-2 text-xs">
			<div
				class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-success/40 bg-success/10"
			>
				<CircleCheck class="h-4 w-4 text-success" aria-hidden="true" />
			</div>
			<div class="min-w-0">
				<p class="text-xs font-semibold text-success">{vm.t('detailModal.noInterruption')}</p>
				<p class="text-[11px] text-base-content/70">{vm.t('detailModal.continuousOperation')}</p>
			</div>
		</div>
	{:else}
		<ul class="max-h-56 space-y-2 overflow-y-auto pr-1">
			{#each vm.historyEvents as event (event.id)}
				<li
					class="flex items-start justify-between gap-3 rounded-lg border border-base-300 bg-base-200 p-2.5 font-mono text-xs"
				>
					<div class="flex min-w-0 flex-1 items-start gap-2.5">
						<span
							class="mt-1 h-2.5 w-2.5 shrink-0 rounded-full {dotClass(event.status)} {event.resolvedAt === null
								? 'animate-ping'
								: ''}"
						></span>
						<div class="min-w-0 flex-1">
							<p class="font-bold {titleClass(event.status)}">
								{#if event.resolvedAt === null}
									{vm.t('detailModal.ongoingOutage')}
								{:else if event.status === 'down'}
									{vm.t('detailModal.resolvedOutage')}
								{:else}
									{vm.t('detailModal.instability')}
								{/if}
							</p>
							<p class="mt-0.5 text-[11px] text-base-content/70">
								{vm.t('detailModal.startedAt', {
									time: formatEventDateTime(event.timestamp, vm.nowTime, vm.locale)
								})}
							</p>
							{#if event.resolvedAt}
								<p class="mt-0.5 text-[11px] text-success">
									{vm.t('detailModal.resolvedAt', {
										time: formatEventDateTime(event.resolvedAt, vm.nowTime, vm.locale)
									})}
								</p>
							{/if}
							{#if event.cause}
								<p class="badge badge-ghost mt-1 h-auto whitespace-normal py-0.5 font-sans text-[10px]">
									{event.cause}
								</p>
							{/if}
						</div>
					</div>

					<div class="shrink-0 text-right">
						{#if event.resolvedAt === null}
							<span class="badge badge-error badge-soft animate-pulse text-[10px] font-bold">
								{vm.t('detailModal.ongoingBadge', {
									duration: formatDurationCompact(event.duration ?? 0, vm.locale)
								})}
							</span>
						{:else if event.duration}
							<span class="badge badge-ghost text-[10px]">
								{formatDurationCompact(event.duration, vm.locale)}
							</span>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
