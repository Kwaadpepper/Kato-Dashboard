<script lang="ts">
  import { initClientApp, localeState, themeState } from "#lib/client";
  import { onMount } from "svelte";
  import type { LayoutData } from "./$types";
  import "../app.css";

  let {
    data,
    children,
  }: { data: LayoutData; children: import("svelte").Snippet } = $props();

  onMount(() => {
    initClientApp(data.defaultSettings);
  });
</script>

<svelte:head>
  <title>Kato - High-Density Wallboard Monitoring</title>
</svelte:head>

<div
  class="min-h-screen w-full flex flex-col transition-colors duration-200 bg-base-100 text-base-content"
  data-theme={themeState.resolved}
  data-theme-mode={themeState.mode}
  data-lang={localeState.current}
>
  {@render children()}
</div>
