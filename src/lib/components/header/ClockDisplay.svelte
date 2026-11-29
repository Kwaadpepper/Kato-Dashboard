<script lang="ts">
  import type { ConnectionStatus } from "#lib/client";
  import type { Freshness } from "#lib/client/viewmodels/header-logic";
  import type { HeaderViewModel } from "#lib/client/viewmodels/header.viewmodel.svelte";

  let {
    vm,
    freshness,
    compact = false,
    connectionStatus = "connected",
  }: {
    vm: HeaderViewModel;
    freshness: Freshness;
    compact?: boolean;
    connectionStatus?: ConnectionStatus;
  } = $props();

  const t = (key: string, params?: Record<string, string | number>) =>
    vm.t(key, params);
  const lost = $derived(connectionStatus !== "connected");
</script>

<!-- Clock: full format on desktop, compact on mobile -->
<span
  class="opacity-70 font-mono text-xs sm:text-sm flex items-center gap-1 shrink-0"
  aria-label={t("header.clockAria", {
    format: vm.clockConfig.format,
    timeZone: vm.clockConfig.timeZone,
    time: vm.currentTime,
  })}
>
  <span class="inline md:hidden">{vm.compactTime}</span>
  <span class="hidden md:inline">{vm.currentTime}</span>
  {#if vm.timeZoneBadge}
    <span class="badge badge-neutral badge-xs font-semibold shrink-0">
      {vm.timeZoneBadge}
    </span>
  {/if}
</span>

<!-- Freshness: standard/TV mode, and always on alert/disconnect -->
{#if !compact || freshness.isRed}
  <span
    class="{lost
      ? 'flex'
      : 'hidden min-[480px]:flex'} font-mono text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-md border items-center gap-1 shrink-0 {freshness.cssClass}"
    title={lost
      ? t("header.freshnessLostTitle")
      : t("header.freshnessDelayTitle")}
    aria-label={lost
      ? t("header.freshnessLostAria", { seconds: freshness.seconds })
      : t("header.freshnessDelayAria", { seconds: freshness.seconds })}
  >
    {#if lost}
      <span
        class="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping"
        aria-hidden="true"
      ></span>
    {/if}
    ↻ {freshness.seconds}s
  </span>
{/if}
