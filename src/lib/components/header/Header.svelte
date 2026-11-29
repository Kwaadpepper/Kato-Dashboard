<script lang="ts">
  import type { ConnectionStatus } from "#lib/client";
  import { getScoreColor } from "#lib/client/viewmodels/header-logic";
  import { HeaderViewModel } from "#lib/client/viewmodels/header.viewmodel.svelte";
  import type { NormalizedProbe } from "#lib/types";
  import Bell from "lucide-svelte/icons/bell";
  import BellOff from "lucide-svelte/icons/bell-off";
  import CircleHelp from "lucide-svelte/icons/circle-help";
  import Download from "lucide-svelte/icons/download";
  import Grid2x2 from "lucide-svelte/icons/grid-2x2";
  import Maximize from "lucide-svelte/icons/maximize";
  import Minimize from "lucide-svelte/icons/minimize";
  import Smartphone from "lucide-svelte/icons/smartphone";
  import Volume2 from "lucide-svelte/icons/volume-2";
  import VolumeX from "lucide-svelte/icons/volume-x";
  import { onMount } from "svelte";
  import ClockDisplay from "./ClockDisplay.svelte";
  import SettingsMenu from "./SettingsMenu.svelte";
  import StatusBadges from "./StatusBadges.svelte";

  let {
    probes = [],
    lastUpdate = "",
    compact = false,
    connectionStatus = "connected",
    isMobile = false,
    forceZeroScroll = true,
    ontoggleZeroScroll,
    onopenhelp,
  }: {
    probes: NormalizedProbe[];
    lastUpdate?: string;
    compact?: boolean;
    connectionStatus?: ConnectionStatus;
    isMobile?: boolean;
    forceZeroScroll?: boolean;
    ontoggleZeroScroll?: () => void;
    onopenhelp?: () => void;
  } = $props();

  const vm = new HeaderViewModel();
  const t = vm.t;

  onMount(() => vm.mount());

  const counts = $derived(vm.getCounts(probes));
  const freshness = $derived(vm.getFreshness(lastUpdate, connectionStatus));
  const scoreColor = $derived(getScoreColor(counts.upRatio));

  const iconClass = "w-3.5 h-3.5 sm:w-4 sm:h-4";
  const btn = "btn btn-ghost btn-xs btn-square";
  const on = "text-success hover:text-success";
</script>

<header
  class="fixed top-0 left-0 right-0 z-50 w-full bg-base-200/90 backdrop-blur-sm border-b border-base-300 text-base-content flex items-center px-4 justify-between transition-colors duration-150 select-none {compact
    ? 'h-8 text-xs'
    : 'h-12 text-sm'}"
>
  <div class="flex items-center gap-3 sm:gap-4 min-w-0">
    <!-- KATO Logo (Main h1 title, WCAG 2.1) -->
    <h1
      class="hidden md:inline font-bold tracking-wider select-none shrink-0 {compact
        ? 'text-sm font-extrabold'
        : 'text-lg'}"
    >
      KATO
      <span class="sr-only"> - High-density monitoring dashboard</span>
    </h1>

    <!-- Overall score: {up}/{total} UP -->
    <span
      class="font-mono font-bold shrink-0 {compact
        ? 'text-xs'
        : 'text-sm sm:text-base'} {counts.upRatio <= 80 ? 'animate-pulse' : ''}"
      style="color: {scoreColor};"
      aria-label={t("header.scoreAria", {
        countUp: counts.up,
        total: counts.total,
      })}
    >
      {counts.up}/{counts.total} UP
    </span>

    <StatusBadges {counts} {compact} {t} />
  </div>

  <div class="flex-1"></div>

  <div class="flex items-center gap-2 sm:gap-3 shrink-0">
    <ClockDisplay {vm} {freshness} {compact} {connectionStatus} />

    <!-- Mobile mode toggle: Zero-Scroll Grid / Touch scroll -->
    {#if isMobile}
      <button
        type="button"
        onclick={ontoggleZeroScroll}
        class="{btn} {forceZeroScroll ? on : ''}"
        title={forceZeroScroll
          ? t("header.zeroScrollActiveTitle")
          : t("header.touchActiveTitle")}
        aria-label={forceZeroScroll
          ? t("header.zeroScrollActiveAria")
          : t("header.touchActiveAria")}
      >
        {#if forceZeroScroll}
          <Grid2x2 class={iconClass} />
        {:else}
          <Smartphone class={iconClass} />
        {/if}
      </button>
    {/if}

    <!-- Sound toggle -->
    <button
      type="button"
      onclick={vm.toggleSound}
      class="{btn} {vm.isSoundOn ? on : ''}"
      title={vm.isSoundOn
        ? t("header.soundDisableTitle")
        : t("header.soundEnableTitle")}
      aria-label={vm.isSoundOn
        ? t("header.soundDisableAria")
        : t("header.soundEnableAria")}
    >
      {#if vm.isSoundOn}
        <Volume2 class={iconClass} />
      {:else}
        <VolumeX class={iconClass} />
      {/if}
    </button>

    <!-- Desktop notifications toggle -->
    <button
      type="button"
      onclick={() => void vm.toggleNotifications()}
      class="{btn} {vm.isNotificationOn
        ? on
        : vm.notificationPermission === 'denied'
          ? 'text-error/60 hover:text-error'
          : ''}"
      title={vm.notificationTitle}
      aria-label={vm.notificationAria}
    >
      {#if vm.isNotificationOn}
        <Bell class={iconClass} />
      {:else}
        <BellOff class={iconClass} />
      {/if}
    </button>

    <!-- Fullscreen toggle -->
    <button
      type="button"
      onclick={() => void vm.toggleFullscreen()}
      class="{btn} {vm.isFullscreenActive ? on : ''}"
      title={vm.isFullscreenActive
        ? t("header.fullscreenExitTitle")
        : t("header.fullscreenEnterTitle")}
      aria-label={vm.isFullscreenActive
        ? t("header.fullscreenExitAria")
        : t("header.fullscreenEnterAria")}
    >
      {#if vm.isFullscreenActive}
        <Minimize class={iconClass} />
      {:else}
        <Maximize class={iconClass} />
      {/if}
    </button>

    <!-- PWA Install button -->
    {#if vm.canInstall}
      <button
        type="button"
        onclick={() => void vm.installPwa()}
        class="{btn} {on}"
        title={t("settings.installPwa")}
        aria-label={t("settings.installPwa")}
      >
        <Download class={iconClass} />
      </button>
    {/if}

    <!-- Help & shortcuts button (?) -->
    <button
      type="button"
      onclick={() => onopenhelp?.()}
      class={btn}
      title="{t('helpModal.title')} (?)"
      aria-label="{t('helpModal.title')} (?)"
    >
      <CircleHelp class={iconClass} />
    </button>

    <SettingsMenu {vm} {onopenhelp} />
  </div>
</header>
