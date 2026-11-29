<script lang="ts">
	import type { ProbeDetailViewModel } from '#lib/client/viewmodels/probe-detail.viewmodel.svelte';
	import { getSlotBgClass } from '#lib/client/viewmodels/probe-detail-logic';
	import { formatDurationCompact } from '#lib/utils/probe-history';
	import History from 'lucide-svelte/icons/history';

	let { vm }: { vm: ProbeDetailViewModel } = $props();

	const stats = $derived(vm.historyStats);
	const hasIncidents = $derived((stats?.totalIncidents ?? 0) > 0);
</script>

<section class="space-y-3 pt-2">
	<div class="flex items-center justify-between">
		<span
			class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-base-content/70"
		>
			<History class="h-3.5 w-3.5" aria-hidden="true" />
			<span>{vm.t('detailModal.recentHistory')}</span>
		</span>
		<div class="flex items-center gap-2">
			{#if vm.isFetchingHistory}
				<span class="loading loading-spinner loading-xs text-base-content/70" aria-hidden="true"></span>
			{/if}
			<span class="badge badge-sm font-mono {hasIncidents ? 'badge-warning' : 'badge-success'} badge-soft">
				{hasIncidents && stats
					? vm.t('detailModal.outagesCount', {
							count: stats.totalIncidents,
							plural: stats.totalIncidents > 1 ? 's' : ''
						})
					: vm.t('detailModal.fullyAvailable')}
			</span>
		</div>
	</div>

	<div class="space-y-2.5 rounded-xl border border-base-300 bg-base-100 p-3.5">
		<div class="flex items-center justify-between font-mono text-[11px] text-base-content/70">
			<span>{vm.t('detailModal.twentyFourHoursAgo')}</span>
			<span class="font-semibold text-success">
				{stats
					? vm.t('detailModal.availablePercent', {
							percent: stats.availabilityPercentage.toFixed(2)
						})
					: '-'}
			</span>
			<span>{vm.t('detailModal.now')}</span>
		</div>

		<div
			class="flex h-6 w-full select-none items-center gap-1 py-0.5"
			role="img"
			aria-label={vm.t('detailModal.hourlyAvailabilityAria')}
		>
			{#each vm.slots as slot (slot.index)}
				<div
					class="h-full flex-1 cursor-pointer rounded-[1.5px] transition-transform duration-100 hover:scale-y-125 {getSlotBgClass(
						slot.status
					)}"
					title={slot.label}
				></div>
			{/each}
		</div>

		<div
			class="flex items-center justify-between border-t border-base-300 pt-1 font-mono text-[10px] text-base-content/70"
		>
			<div class="flex items-center gap-1.5">
				<span class="h-2 w-2 rounded-xs bg-success"></span>
				<span>{vm.t('detailModal.operational')}</span>
			</div>
			<div class="flex items-center gap-1.5">
				<span class="h-2 w-2 rounded-xs bg-warning"></span>
				<span>{vm.t('detailModal.degraded')}</span>
			</div>
			<div class="flex items-center gap-1.5">
				<span class="h-2 w-2 rounded-xs bg-error"></span>
				<span>{vm.t('detailModal.down')}</span>
			</div>
		</div>
	</div>

	<div class="stats grid-cols-3 w-full border border-base-300 bg-base-100 text-center">
		<div class="stat px-2 py-2.5">
			<div class="stat-title text-[10px] uppercase">{vm.t('detailModal.kpiIncidents')}</div>
			<div class="stat-value font-mono text-sm {hasIncidents ? 'text-warning' : 'text-success'}">
				{stats?.totalIncidents ?? 0}
			</div>
		</div>
		<div class="stat px-2 py-2.5">
			<div class="stat-title text-[10px] uppercase">{vm.t('detailModal.kpiDowntime')}</div>
			<div class="stat-value font-mono text-sm">
				{formatDurationCompact(stats?.downtimeSeconds ?? 0, vm.locale)}
			</div>
		</div>
		<div class="stat px-2 py-2.5">
			<div class="stat-title text-[10px] uppercase">{vm.t('detailModal.kpiStreak')}</div>
			<div class="stat-value font-mono text-sm">
				{formatDurationCompact(stats?.currentStreakSeconds ?? 0, vm.locale)}
			</div>
		</div>
	</div>
</section>
