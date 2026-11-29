<script lang="ts">
	import { ProbeDetailViewModel } from '#lib/client/viewmodels/probe-detail.viewmodel.svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import type { NormalizedIncident, NormalizedProbe } from '#lib/types';
	import { anonymizeProbeId } from '#lib/domain/probes/anonymize';
	import { isSafeHttpUrl } from '#lib/shared/url';
	import Activity from 'lucide-svelte/icons/activity';
	import Clock from 'lucide-svelte/icons/clock';
	import ExternalLink from 'lucide-svelte/icons/external-link';
	import Shield from 'lucide-svelte/icons/shield';
	import X from 'lucide-svelte/icons/x';
	import ProbeEventHistory from './ProbeEventHistory.svelte';
	import ProbeTimeline24h from './ProbeTimeline24h.svelte';

	let {
		probe,
		incidents = [],
		onclose
	}: {
		probe: NormalizedProbe | null;
		incidents?: NormalizedIncident[];
		onclose: () => void;
	} = $props();

	const vm = new ProbeDetailViewModel(
		() => probe,
		() => incidents
	);

	const statusBadgeClass = $derived(
		probe?.status === 'down'
			? 'badge-error'
			: probe?.status === 'degraded'
				? 'badge-warning'
				: probe?.status === 'paused'
					? 'badge-neutral'
					: probe?.status === 'pending'
						? 'badge-info'
						: probe?.status === 'maintenance'
							? 'badge-accent'
							: 'badge-success'
	);

	const pct = (v: number | null) => (v !== null ? `${v.toFixed(2)}%` : '-');
</script>

<Modal
	open={probe !== null}
	variant="drawer-right"
	labelledBy="probe-detail-title"
	{onclose}
	boxClass="p-0 flex flex-col overflow-y-auto"
>
	{#if probe}
		<header class="flex items-start justify-between gap-4 border-b border-base-300 p-6">
			<div class="min-w-0 flex-1">
				{#if probe.group}
					<span class="badge badge-ghost mb-2 font-mono text-[11px]">{probe.group}</span>
				{/if}
				<h2 id="probe-detail-title" class="truncate text-xl font-bold" title={probe.name}>
					{probe.name}
				</h2>
				{#if probe.url}
					{#if isSafeHttpUrl(probe.url)}
						<a
							href={probe.url}
							target="_blank"
							rel="noopener noreferrer"
							class="link link-hover mt-1.5 inline-flex max-w-full items-center gap-1.5 truncate font-mono text-xs text-base-content/70 hover:text-success"
						>
							<span class="truncate">{probe.url}</span>
							<span class="sr-only"> {vm.t('common.opensInNewTab')}</span>
							<ExternalLink class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
						</a>
					{:else}
						<span
							class="mt-1.5 inline-flex max-w-full items-center gap-1.5 truncate font-mono text-xs text-base-content/70"
						>
							<span class="truncate">{probe.url}</span>
						</span>
					{/if}
				{/if}
			</div>
			<!-- svelte-ignore a11y_autofocus -->
			<button
				type="button"
				autofocus
				class="btn btn-ghost btn-sm btn-square shrink-0"
				onclick={onclose}
				aria-label={vm.t('detailModal.closeAria')}
			>
				<X class="h-5 w-5" aria-hidden="true" />
			</button>
		</header>

		<div class="flex-1 space-y-6 p-6">
			<div>
				<span class="mb-2 block text-xs font-semibold uppercase tracking-wider text-base-content/70">
					{vm.t('detailModal.currentStatus')}
				</span>
				<div class="badge badge-soft {statusBadgeClass} h-auto gap-2.5 px-3.5 py-1.5 text-sm font-semibold">
					<span
						class="h-2.5 w-2.5 rounded-full {vm.statusStyle.dotBgClass} {probe.status === 'down'
							? 'animate-pulse'
							: ''}"
					></span>
					<span>{vm.statusLabel}</span>
					<span class="font-mono text-xs uppercase opacity-75">({probe.status})</span>
				</div>

				{#if probe.status === 'down' && probe.downSince}
					<div class="alert alert-error alert-soft mt-3 p-3 text-xs" role="status">
						<Clock class="h-4 w-4 shrink-0" aria-hidden="true" />
						<span>{vm.t('detailModal.downSince', { duration: vm.downDuration })}</span>
					</div>
				{/if}
			</div>

			<div class="grid grid-cols-2 gap-3">
				<div class="rounded-xl border border-base-300 bg-base-100 p-4">
					<div class="mb-1.5 flex items-center gap-1.5 text-xs text-base-content/70">
						<Activity class="h-3.5 w-3.5" aria-hidden="true" />
						<span>{vm.t('detailModal.latency')}</span>
					</div>
					<p class="font-mono text-2xl font-bold">
						{probe.responseTime !== null && probe.responseTime >= 0 ? `${probe.responseTime} ms` : '-'}
					</p>
				</div>
				<div class="rounded-xl border border-base-300 bg-base-100 p-4">
					<div class="mb-1.5 flex items-center gap-1.5 text-xs text-base-content/70">
						<Clock class="h-3.5 w-3.5" aria-hidden="true" />
						<span>{vm.t('detailModal.uptime24h')}</span>
					</div>
					<p class="font-mono text-2xl font-bold text-success">{pct(probe.uptime24h)}</p>
				</div>
				<div class="rounded-xl border border-base-300 bg-base-100 p-4">
					<div class="mb-1.5 flex items-center gap-1.5 text-xs text-base-content/70">
						<Clock class="h-3.5 w-3.5" aria-hidden="true" />
						<span>{vm.t('detailModal.uptime7d')}</span>
					</div>
					<p class="font-mono text-lg font-bold">{pct(probe.uptime7d)}</p>
				</div>
				<div class="rounded-xl border border-base-300 bg-base-100 p-4">
					<div class="mb-1.5 flex items-center gap-1.5 text-xs text-base-content/70">
						<Shield class="h-3.5 w-3.5" aria-hidden="true" />
						<span>{vm.t('detailModal.criticality')}</span>
					</div>
					<p class="font-mono text-sm font-semibold uppercase">{probe.criticality}</p>
				</div>
			</div>

			<ProbeTimeline24h {vm} />
			<ProbeEventHistory {vm} />

			<dl class="space-y-2 rounded-xl border border-base-300 bg-base-100 p-4 font-mono text-xs text-base-content/70">
				<div class="flex justify-between">
					<dt>{vm.t('detailModal.probeId')}</dt>
					<dd class="select-all text-base-content">{anonymizeProbeId(probe.id, undefined, vm.isAnonymized)}</dd>
				</div>
				<div class="flex items-center justify-between">
					<dt>{vm.t('detailModal.source')}</dt>
					<dd class="flex items-center gap-1.5 text-base-content">
						{#if vm.sourceBadge}
							<span
								class="rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold {vm.sourceBadge.className}"
							>
								{vm.sourceBadge.initials}
							</span>
						{/if}
						<span>{probe.source}</span>
					</dd>
				</div>
				<div class="flex justify-between">
					<dt>{vm.t('detailModal.lastCheck')}</dt>
					<dd class="text-base-content">
						{new Date(probe.lastCheck).toLocaleTimeString(vm.locale === 'fr' ? 'fr-FR' : 'en-US')}
					</dd>
				</div>
			</dl>
		</div>

		<footer class="border-t border-base-300 p-6">
			<button type="button" class="btn btn-neutral w-full" onclick={onclose}>
				{vm.t('detailModal.closeBtn')}
			</button>
		</footer>
	{/if}
</Modal>
