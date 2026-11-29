<script lang="ts">
  import { afterNavigate, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { pullToRefresh, resizeObserver } from "#lib/client";
  import { DashboardViewModel } from "#lib/client/viewmodels";
  import Header from "#lib/components/header/Header.svelte";
  import IncidentBar from "#lib/components/incidents/IncidentBar.svelte";
  import DetailModal from "#lib/components/modals/DetailModal.svelte";
  import HelpModal from "#lib/components/modals/HelpModal.svelte";
  import ProbeGrid from "#lib/components/probe/ProbeGrid.svelte";
  import SkipLink from "#lib/components/ui/SkipLink.svelte";
  import ArrowDown from "lucide-svelte/icons/arrow-down";
  import LoaderCircle from "lucide-svelte/icons/loader-circle";
  import { onMount } from "svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  // svelte-ignore state_referenced_locally
  const vm = new DashboardViewModel(
    data.initialState,
    page.url.searchParams.get("tv") === "1",
    page.url.searchParams.get("anonymize") === "1" ||
      page.url.searchParams.get("anonymize") === "true",
  );

  let gridContainer: HTMLElement | null = $state(null);
  let dashboardContainer: HTMLElement | null = $state(null);

  function cleanTvParamFromUrl(): void {
    if (typeof window === "undefined") return;
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has("tv")) {
      currentUrl.searchParams.delete("tv");
      void goto(
        currentUrl.pathname + (currentUrl.search ? currentUrl.search : ""),
        { replaceState: true, reset: false },
      );
    }
  }

  onMount(() =>
    vm.mount({
      getGridContainer: () => gridContainer,
      cleanTvParamFromUrl,
      initialTvParam: page.url.searchParams.get("tv") === "1",
      initialAnonymizeParam:
        page.url.searchParams.get("anonymize") === "1" ||
        page.url.searchParams.get("anonymize") === "true",
    }),
  );

  afterNavigate(({ to }) => {
    vm.handleNavigate(to?.url, () => gridContainer);
  });
</script>

<svelte:window
  bind:innerWidth={vm.innerWidth}
  onkeydown={(e) => vm.handleKeydown(e, () => dashboardContainer)}
/>

<svelte:head>
  <title>
    {vm.locale
      ? vm.t("common.pageTitle", { count: vm.sortedProbes.length })
      : ""}
  </title>
</svelte:head>

<!-- Accessibility skip links (WCAG 2.1) -->
<SkipLink hasIncidents={vm.activeIncidentCount > 0} />

<!-- Strict fullscreen zero-scroll container (100vw / 100vh) on desktop -->
<div
  id="tv-container"
  bind:this={dashboardContainer}
  onclickcapture={vm.handleClickCapture}
  onauxclickcapture={vm.handleClickCapture}
  oncontextmenucapture={vm.handleContextMenuCapture}
  class="h-screen w-screen overflow-hidden flex flex-col transition-colors duration-500 text-[var(--kato-text-primary)] select-none {vm.isCriticalDownRatio
    ? 'bg-red-950/20'
    : 'bg-[var(--kato-bg-primary)]'} {vm.containerFlashing
    ? 'animate-kato-border-flash'
    : ''} {vm.isTvMode ? 'tv-mode' : ''} {vm.isCompactHeader
    ? 'pt-8'
    : 'pt-12'} pb-8 sm:pb-10"
>
  <!-- Fixed Header -->
  <Header
    probes={vm.displayedProbes}
    lastUpdate={vm.lastUpdate}
    compact={vm.isCompactHeader}
    connectionStatus={vm.connectionStatus}
    isMobile={vm.isMobile}
    forceZeroScroll={vm.forceZeroScroll}
    ontoggleZeroScroll={vm.toggleZeroScroll}
    onopenhelp={vm.openHelp}
  />

  <!-- "Connection lost" alert banner on server or network disruption -->
  {#if vm.connectionStatus !== "connected"}
    <div
      class="fixed {vm.isCompactHeader
        ? 'top-8'
        : 'top-12'} left-0 right-0 z-40 bg-red-600 text-white font-medium text-xs sm:text-sm py-1 px-4 flex items-center justify-center gap-2 shadow-lg backdrop-blur-xs transition-all animate-pulse"
      role="alert"
      aria-live="assertive"
    >
      <span
        class="w-2 h-2 rounded-full bg-white animate-ping"
        aria-hidden="true"
      ></span>
      <span class="font-bold">{vm.t("common.connectionLost")}</span>
      <span class="text-red-100 text-xs hidden sm:inline"
        >{vm.t("common.reconnecting")}</span
      >
    </div>
  {/if}

  <!-- Main grid area supervised by ResizeObserver (isolated anti burn-in drift) -->
  <main
    id="main-content"
    tabindex="-1"
    bind:this={gridContainer}
    use:resizeObserver={{ onResize: vm.handleResize }}
    use:pullToRefresh={{
      enabled: vm.isMobile,
      onPullChange: vm.setPullDistance,
      onRefresh: vm.refresh,
    }}
    class="flex-1 w-full h-full relative focus:outline-none {vm.isTvMode
      ? 'animate-kato-drift'
      : ''} {vm.layout.overflows
      ? 'overflow-y-auto overflow-x-hidden'
      : 'overflow-hidden'}"
  >
    <!-- Native mobile pull-to-refresh indicator -->
    {#if vm.isMobile && (vm.isPulling || vm.isRefreshing)}
      <div
        class="w-full flex items-center justify-center gap-2 py-2 text-xs font-mono bg-base-200/95 border-b border-base-300 transition-all duration-150 select-none shrink-0"
        style="height: {vm.isRefreshing ? 42 : Math.max(30, vm.pullDistance)}px;"
      >
        {#if vm.isRefreshing}
          <LoaderCircle class="w-4 h-4 text-success animate-spin" />
          <span class="text-base-content/80">{vm.t("pullToRefresh.refreshing")}</span>
        {:else if vm.pullDistance >= 50}
          <ArrowDown
            class="w-4 h-4 text-success rotate-180 transition-transform duration-200"
          />
          <span class="text-success font-semibold"
            >{vm.t("pullToRefresh.release")}</span
          >
        {:else}
          <ArrowDown
            class="w-4 h-4 text-base-content/60 transition-transform duration-200"
          />
          <span class="text-base-content/60"
            >{vm.t("pullToRefresh.pull", { distance: vm.pullDistance })}</span
          >
        {/if}
      </div>
    {/if}

    {#if vm.sortedProbes.length > 0}
      <ProbeGrid
        probes={vm.sortedProbes}
        layout={vm.layout}
        previousStatuses={vm.previousStatuses}
        flashingProbeIds={vm.flashingProbeIds}
        onselect={vm.selectProbe}
      />
    {:else}
      <div
        class="w-full h-full flex flex-col items-center justify-center text-base-content/50 font-mono text-sm"
      >
        <span
          class="w-6 h-6 border-2 border-success border-t-transparent rounded-full animate-spin mb-3"
        ></span>
        {vm.t("common.loading")}
      </div>
    {/if}
  </main>

  <!-- Fixed lower IncidentBar -->
  <IncidentBar incidents={vm.displayedIncidents} tvMode={vm.isTvMode} />
</div>

<!-- Fullscreen modal on mobile / Side-panel on desktop -->
<DetailModal
  probe={vm.displayedSelectedProbe}
  incidents={vm.displayedIncidents}
  onclose={vm.closeDetail}
/>

<!-- Accessible markdown help modal -->
<HelpModal isOpen={vm.isHelpOpen} onclose={vm.closeHelp} />
