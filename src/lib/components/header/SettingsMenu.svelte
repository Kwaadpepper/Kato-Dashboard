<script lang="ts">
  import { clickOutside } from "#lib/client";
  import type { HeaderViewModel } from "#lib/client/viewmodels/header.viewmodel.svelte";
  import { LOCALE_OPTIONS } from "#lib/i18n";
  import { TIME_ZONE_PRESETS } from "#lib/client/stores/clock.store";
  import {
    MARQUEE_SPEED_PRESETS,
    type MarqueeSpeed,
  } from "#lib/client/stores/marquee.store";
  import AppWindow from "lucide-svelte/icons/app-window";
  import Bell from "lucide-svelte/icons/bell";
  import BellOff from "lucide-svelte/icons/bell-off";
  import Check from "lucide-svelte/icons/check";
  import CircleHelp from "lucide-svelte/icons/circle-help";
  import Download from "lucide-svelte/icons/download";
  import Eye from "lucide-svelte/icons/eye";
  import EyeOff from "lucide-svelte/icons/eye-off";
  import Maximize from "lucide-svelte/icons/maximize";
  import Minimize from "lucide-svelte/icons/minimize";
  import Settings from "lucide-svelte/icons/settings";

  let { vm, onopenhelp }: { vm: HeaderViewModel; onopenhelp?: () => void } =
    $props();

  const t = (key: string, params?: Record<string, string | number>) =>
    vm.t(key, params);
  let buttonEl = $state<HTMLButtonElement | null>(null);

  const iconClass = "w-3.5 h-3.5";
  const active = "text-success font-medium";

  function marqueeLabel(key: string): string {
    return key === "slow"
      ? t("settings.marqueeSlow")
      : key === "normal"
        ? t("settings.marqueeNormal")
        : t("settings.marqueeFast");
  }
  function marqueeDesc(key: string): string {
    return key === "slow"
      ? t("settings.marqueeSlowDesc")
      : key === "normal"
        ? t("settings.marqueeNormalDesc")
        : t("settings.marqueeFastDesc");
  }
</script>

<div
  class="relative"
  use:clickOutside={{
    enabled: vm.isSettingsOpen,
    onClose: (reason) => {
      vm.closeSettings();
      if (reason === "escape") buttonEl?.focus();
    },
  }}
>
  <button
    bind:this={buttonEl}
    type="button"
    onclick={vm.toggleSettings}
    class="btn btn-ghost btn-xs btn-square"
    title={t("header.settingsTitle")}
    aria-label={t("header.settingsAria")}
    aria-expanded={vm.isSettingsOpen}
    aria-haspopup="dialog"
    aria-controls="settings-dropdown"
  >
    <Settings class="w-3.5 h-3.5 sm:w-4 sm:h-4" />
  </button>

  {#if vm.isSettingsOpen}
    <div
      id="settings-dropdown"
      role="region"
      aria-label={t("header.settingsAria")}
      class="absolute right-0 top-full mt-2 w-60 max-h-[80vh] overflow-y-auto z-50 bg-base-200 border border-base-300 rounded-box shadow-2xl text-xs font-sans"
    >
      <ul class="menu menu-xs w-full p-1">
        <!-- Language -->
        <li class="menu-title text-base-content/70">{t("settings.sectionLanguage")}</li>
        {#each LOCALE_OPTIONS as opt (opt.id)}
          <li>
            <button
              type="button"
              class="flex items-center justify-between {vm.locale === opt.id ? active : ''}"
              onclick={() => vm.setLocale(opt.id)}
            >
              <span class="flex items-center gap-2">
                <span>{opt.flag}</span><span>{opt.label}</span>
              </span>
              {#if vm.locale === opt.id}<Check class={iconClass} />{/if}
            </button>
          </li>
        {/each}

        <!-- Display -->
        <li class="menu-title text-base-content/70">{t("settings.sectionDisplay")}</li>
        <li>
          <button
            type="button"
            class="flex items-center justify-between {vm.isFullscreenActive ? active : ''}"
            onclick={() => void vm.toggleFullscreen()}
            aria-label={vm.isFullscreenActive
              ? t("header.fullscreenExitAria")
              : t("header.fullscreenEnterAria")}
          >
            <span class="flex items-center gap-2">
              {#if vm.isFullscreenActive}
                <Minimize class={iconClass} />
                <span>{t("settings.fullscreenActive")}</span>
              {:else}
                <Maximize class={iconClass} />
                <span>{t("settings.fullscreenInactive")}</span>
              {/if}
            </span>
            {#if vm.isFullscreenActive}<Check class={iconClass} />{/if}
          </button>
        </li>
        <li>
          <button
            type="button"
            class="flex items-center justify-between {vm.isAnonymized ? active : ''}"
            onclick={vm.toggleAnonymize}
            aria-label={vm.isAnonymized
              ? t("settings.anonymizeDisableAria")
              : t("settings.anonymizeEnableAria")}
          >
            <span class="flex items-center gap-2">
              {#if vm.isAnonymized}
                <EyeOff class={iconClass} />
                <span>{t("settings.anonymizeActive")}</span>
              {:else}
                <Eye class={iconClass} />
                <span>{t("settings.anonymizeInactive")}</span>
              {/if}
            </span>
            {#if vm.isAnonymized}<Check class={iconClass} />{/if}
          </button>
        </li>

        <!-- Notifications -->
        <li class="menu-title text-base-content/70">{t("settings.sectionNotifications")}</li>
        <li>
          <button
            type="button"
            class="flex items-center justify-between {vm.isNotificationOn ? active : ''}"
            onclick={() => void vm.toggleNotifications()}
            aria-label={vm.notificationAria}
          >
            <span class="flex items-center gap-2">
              {#if vm.isNotificationOn}
                <Bell class={iconClass} />
                <span>{t("settings.notificationsActive")}</span>
              {:else if vm.notificationPermission === "denied"}
                <BellOff class="{iconClass} text-error" />
                <span class="text-error"
                  >{t("settings.notificationsBlocked")}</span
                >
              {:else if vm.notificationPermission === "unsupported"}
                <BellOff class="{iconClass} opacity-50" />
                <span class="opacity-50"
                  >{t("settings.notificationsUnsupported")}</span
                >
              {:else}
                <BellOff class={iconClass} />
                <span>{t("settings.notificationsInactive")}</span>
              {/if}
            </span>
            {#if vm.isNotificationOn}<Check class={iconClass} />{/if}
          </button>
        </li>

        <!-- PWA -->
        <li class="menu-title text-base-content/70">{t("settings.sectionPwa")}</li>
        {#if vm.isStandaloneMode}
          <li class="text-success font-medium">
            <span class="flex items-center justify-between">
              <span class="flex items-center gap-2">
                <AppWindow class={iconClass} />
                <span>{t("settings.pwaStandalone")}</span>
              </span>
              <Check class={iconClass} />
            </span>
          </li>
        {:else if vm.canInstall}
          <li>
            <button
              type="button"
              class={active}
              onclick={() => void vm.installPwa()}
            >
              <Download class={iconClass} />
              <span>{t("settings.installPwa")}</span>
            </button>
          </li>
        {:else if vm.isInstalled}
          <li class="text-success font-medium">
            <span>
              <Check class={iconClass} />
              <span>{t("settings.pwaInstalled")}</span>
            </span>
          </li>
        {:else}
          <li class="menu-disabled">
            <span>
              <AppWindow class={iconClass} />
              <span>{t("settings.installPwa")}</span>
            </span>
          </li>
        {/if}

        <!-- Theme -->
        <li class="menu-title text-base-content/70">{t("settings.sectionTheme")}</li>
        {#each vm.themeOptions as opt (opt.id)}
          <li>
            <button
              type="button"
              class="flex items-center justify-between {vm.activeTheme === opt.id ? active : ''}"
              onclick={() => vm.applyTheme(opt.id)}
            >
              <span class="flex items-center gap-2">
                <span>{opt.icon}</span><span>{opt.label}</span>
              </span>
              {#if vm.activeTheme === opt.id}<Check class={iconClass} />{/if}
            </button>
          </li>
        {/each}

        <!-- Marquee -->
        <li class="menu-title text-base-content/70 flex-row items-center justify-between">
          <span>{t("settings.sectionMarquee")}</span>
          <span class="font-mono text-success">{vm.marqueeDuration}s</span>
        </li>
        {#each Object.entries(MARQUEE_SPEED_PRESETS) as [key, preset] (key)}
          <li>
            <button
              type="button"
              class="flex items-center justify-between {vm.marqueeSpeed === key ? active : ''}"
              onclick={() => vm.setMarqueeSpeed(key as MarqueeSpeed)}
              title={marqueeDesc(key)}
            >
              <span class="flex items-center gap-2">
                <span>{preset.icon}</span>
                <span>{marqueeLabel(key)} ({preset.duration}s)</span>
              </span>
              {#if vm.marqueeSpeed === key}<Check class={iconClass} />{/if}
            </button>
          </li>
        {/each}
      </ul>

      <!-- Marquee speed slider -->
      <div
        class="px-3 py-2 border-t border-base-300 flex flex-col gap-1.5 bg-base-300/30"
      >
        <label
          for="marquee-duration-slider"
          class="flex items-center justify-between text-[11px] opacity-70"
        >
          <span>{t("settings.marqueeLimit")}</span>
          <span class="font-mono font-bold">{vm.marqueeDuration}s</span>
        </label>
        <input
          id="marquee-duration-slider"
          type="range"
          min="15"
          max="120"
          step="5"
          value={vm.marqueeDuration}
          oninput={(e) => {
            const val = parseInt((e.target as HTMLInputElement).value, 10);
            if (!isNaN(val)) vm.setMarqueeDuration(val);
          }}
          class="range range-success range-xs w-full"
          aria-label={t("settings.marqueeAria")}
        />
        <div class="flex justify-between text-[9px] opacity-70">
          <span>{t("settings.marqueeFastLabel")}</span>
          <span>{t("settings.marqueeSlowLabel")}</span>
        </div>
      </div>

      <!-- Clock & timezone -->
      <ul class="menu menu-xs w-full p-1 border-t border-base-300">
        <li class="menu-title text-base-content/70 flex-row items-center justify-between">
          <span>{t("settings.sectionClock")}</span>
          <span class="font-mono text-success">{vm.clockConfig.format}</span>
        </li>
      </ul>
      <div class="px-3 py-1.5 flex items-center justify-between gap-2">
        <span class="opacity-70">{t("settings.clockFormat")}</span>
        <div class="join">
          {#each ["24h", "12h"] as const as fmt (fmt)}
            <button
              type="button"
              class="btn btn-xs join-item font-mono {vm.clockConfig.format ===
              fmt
                ? 'btn-success'
                : 'btn-ghost'}"
              onclick={() => vm.setTimeFormat(fmt)}
              aria-label={fmt === "24h"
                ? t("settings.clock24hAria")
                : t("settings.clock12hAria")}
            >
              {fmt}
            </button>
          {/each}
        </div>
      </div>
      <div class="px-3 py-1.5 flex items-center justify-between gap-2">
        <span class="opacity-70">{t("settings.clockSeconds")}</span>
        <button
          type="button"
          class="btn btn-xs font-mono gap-1 {vm.clockConfig.showSeconds
            ? 'btn-outline btn-success'
            : 'btn-ghost'}"
          onclick={() => vm.setShowSeconds(!vm.clockConfig.showSeconds)}
          aria-label={vm.clockConfig.showSeconds
            ? t("settings.secondsHideAria")
            : t("settings.secondsShowAria")}
        >
          {#if vm.clockConfig.showSeconds}
            <Check class="w-3 h-3" />
            <span>{t("settings.secondsShown")}</span>
          {:else}
            <span>{t("settings.secondsHidden")}</span>
          {/if}
        </button>
      </div>
      <div class="px-3 py-1.5 pb-2 flex flex-col gap-1">
        <label for="timezone-select" class="opacity-70 text-[11px]">
          {t("settings.clockTimezone")}
        </label>
        <select
          id="timezone-select"
          value={vm.clockConfig.timeZone}
          onchange={(e) =>
            vm.setTimeZone((e.target as HTMLSelectElement).value)}
          class="select select-xs w-full"
          aria-label={t("settings.timezoneSelectAria")}
        >
          {#each TIME_ZONE_PRESETS as tz (tz.id)}
            <option value={tz.id}>{tz.label}</option>
          {/each}
        </select>
      </div>

      <!-- Help -->
      <ul class="menu menu-xs w-full p-1 border-t border-base-300">
        <li class="menu-title text-base-content/70">{t("settings.sectionHelp")}</li>
        <li>
          <button
            type="button"
            class="flex items-center justify-between"
            onclick={() => {
              vm.closeSettings();
              onopenhelp?.();
            }}
          >
            <span class="flex items-center gap-2">
              <CircleHelp class="{iconClass} text-success" />
              <span>{t("settings.openHelp")}</span>
            </span>
            <kbd class="kbd kbd-xs">?</kbd>
          </button>
        </li>
      </ul>
    </div>
  {/if}
</div>
