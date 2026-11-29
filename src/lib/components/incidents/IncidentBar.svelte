<script lang="ts">
  import { IncidentBarViewModel } from "#lib/client/viewmodels/incident-bar.viewmodel.svelte";
  import type { NormalizedIncident } from "#lib/types";
  import { formatIncidentDuration } from "#lib/utils/incident-queue";
  import ChevronDown from "lucide-svelte/icons/chevron-down";
  import ChevronUp from "lucide-svelte/icons/chevron-up";
  import Pause from "lucide-svelte/icons/pause";
  import Play from "lucide-svelte/icons/play";
  import { onMount } from "svelte";

  let {
    incidents = [],
    tvMode = false,
  }: {
    incidents: NormalizedIncident[];
    tvMode?: boolean;
  } = $props();

  // svelte-ignore state_referenced_locally
  const vm = new IncidentBarViewModel(incidents, tvMode);
  const t = vm.t;

  onMount(() => vm.destroy);

  // Synchronize incoming incidents before DOM render (same batch)
  $effect.pre(() => {
    vm.sync(incidents, tvMode);
  });

  // Refresh drawer timestamps only while expanded (mobile)
  $effect(() => {
    if (!vm.isExpanded || tvMode) return;
    return vm.startDrawerTimer();
  });

  const activeIncidents = $derived(
    incidents.filter((i) => i.resolvedAt === null),
  );
</script>

<svelte:window onkeydown={vm.handleWindowKeydown} />

{#snippet incidentItem(incident: (typeof vm.marqueeItems)[number])}
  <div
    class="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs sm:text-sm text-base-content font-mono"
  >
    <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-error shrink-0"
    ></span>
    <span class="font-bold truncate max-w-[140px] sm:max-w-none"
      >{incident.probeName}</span
    >
    <span class="text-[11px] sm:text-xs opacity-80">
      {incident.type === "down" ? "DOWN" : "DEGRADED"} ({incident.formattedDuration})
    </span>
  </div>
{/snippet}

{#if !vm.hasIncidents}
  <!-- NOMINAL: strict containment, no layout recalculation -->
  <footer
    id="incident-bar"
    class="fixed bottom-0 left-0 right-0 z-40 h-8 sm:h-10 bg-base-200 border-t border-base-300 text-base-content flex items-center justify-center select-none transition-colors duration-150"
    role="status"
    aria-live="polite"
    style="contain: layout paint; transform: translate3d(0, 0, 0);"
  >
    <span
      class="opacity-70 text-xs sm:text-sm font-medium flex items-center gap-2"
    >
      <span class="w-2 h-2 rounded-full bg-success"></span>
      {t("incidentBar.noIncidents")}
    </span>
  </footer>
{:else}
  <!-- CRITICAL: FIFO queue + GPU compositor marquee -->
  <footer
    id="incident-bar"
    class="fixed bottom-0 left-0 right-0 z-40 bg-base-200 border-t border-error/60 flex flex-col text-base-content select-none transition-[max-height] duration-200 shadow-2xl {vm.isExpanded
      ? 'max-h-80'
      : 'h-8 sm:h-10'}"
    role="alert"
    aria-live="assertive"
    style="contain: layout paint; transform: translate3d(0, 0, 0);"
  >
    <!-- Main bar: click to expand on mobile -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="h-8 sm:h-10 w-full flex items-center px-3 sm:px-4 cursor-pointer sm:cursor-default shrink-0 overflow-hidden"
      onclick={() => vm.toggleExpand(tvMode)}
    >
      <!-- Active alert counter -->
      <div
        class="flex items-center gap-1.5 sm:gap-2 font-bold text-[11px] sm:text-xs uppercase tracking-wider text-error shrink-0 pr-2.5 sm:pr-4 border-r border-error/60 mr-2 sm:mr-4"
      >
        <span class="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-error"></span>
        {t("incidentBar.incidentsCount", { count: vm.activeCount })}
        {#if vm.pendingCount > 0}
          <span
            class="badge badge-warning badge-xs font-mono font-semibold"
            title={t("incidentBar.inQueueTooltip")}
          >
            {t("incidentBar.inQueue", { count: vm.pendingCount })}
          </span>
        {/if}
      </div>

      <!-- Pause / Resume (WCAG 2.2.2) -->
      <button
        type="button"
        onclick={(e) => {
          e.stopPropagation();
          vm.togglePause();
        }}
        class="btn btn-ghost btn-xs btn-square mr-2 shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--kato-focus-ring)]"
        title={vm.isPaused
          ? t("incidentBar.resumeMarquee")
          : t("incidentBar.pauseMarquee")}
        aria-label={vm.isPaused
          ? t("incidentBar.resumeMarquee")
          : t("incidentBar.pauseMarquee")}
      >
        {#if vm.isPaused}
          <Play class="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
        {:else}
          <Pause class="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
        {/if}
      </button>

      <!-- Continuous marquee (0% -> -50% on GPU) -->
      <div
        class="flex-1 overflow-hidden relative"
        style="contain: layout paint; transform: translate3d(0, 0, 0);"
      >
        <div
          class="{tvMode
            ? 'animate-kato-marquee flex items-center will-change-transform'
            : 'flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar'} {vm.isPaused
            ? 'marquee-paused'
            : ''}"
          style="--kato-marquee-duration: {vm.marqueeDuration}s;"
          onanimationiteration={vm.handleAnimationIteration}
        >
          <div class="flex items-center gap-8 pr-8 shrink-0">
            {#each vm.marqueeItems as incident, idx (`b1-${incident.id}-${idx}`)}
              {@render incidentItem(incident)}
            {/each}
          </div>

          <!-- Block 2: duplicate for seamless loop (TV mode) -->
          {#if tvMode}
            <div
              class="flex items-center gap-8 pr-8 shrink-0"
              aria-hidden="true"
            >
              {#each vm.marqueeItems as incident, idx (`b2-${incident.id}-${idx}`)}
                {@render incidentItem(incident)}
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <!-- Mobile chevron (expand / collapse) -->
      {#if !tvMode}
        <button
          type="button"
          onclick={(e) => {
            e.stopPropagation();
            vm.toggleExpand(tvMode);
          }}
          class="btn btn-ghost btn-xs btn-square sm:hidden shrink-0 ml-2"
          aria-label={vm.isExpanded
            ? t("incidentBar.collapseAria")
            : t("incidentBar.expandAria")}
          aria-expanded={vm.isExpanded}
          aria-controls="incidents-drawer-list"
        >
          {#if vm.isExpanded}
            <ChevronDown class="w-4 h-4" />
          {:else}
            <ChevronUp class="w-4 h-4" />
          {/if}
        </button>
      {/if}
    </div>

    <!-- Expanded drawer on mobile -->
    {#if vm.isExpanded && !tvMode}
      <div
        id="incidents-drawer-list"
        class="border-t border-base-300 bg-base-200 overflow-y-auto max-h-64 p-3 space-y-2 divide-y divide-base-300"
      >
        {#each activeIncidents as incident (incident.id)}
          <div
            class="pt-2 first:pt-0 flex items-center justify-between gap-2 text-xs font-mono"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full bg-error shrink-0"></span>
              <span class="font-semibold truncate">{incident.probeName}</span>
            </div>
            <div class="shrink-0 flex items-center gap-2">
              <span class="badge badge-error badge-sm uppercase font-bold">
                {incident.type}
              </span>
              <span class="opacity-70 text-[11px]">
                {formatIncidentDuration(
                  incident.startedAt,
                  vm.drawerNow,
                  vm.locale,
                )}
              </span>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </footer>
{/if}
