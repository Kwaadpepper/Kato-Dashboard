<script lang="ts">
  import type { ProbeCounts } from "#lib/client/viewmodels/header-logic";

  let {
    counts,
    compact = false,
    t,
  }: {
    counts: ProbeCounts;
    compact?: boolean;
    t: (key: string, params?: Record<string, string | number>) => string;
  } = $props();

  type Entry = {
    key: "up" | "degraded" | "down" | "paused" | "pending" | "maintenance";
    title: string;
    aria: string;
    dot: string;
    /** Hidden in compact mode while zero */
    alwaysInStandard: boolean;
  };

  const entries: Entry[] = [
    {
      key: "up",
      title: "badgeUpTitle",
      aria: "badgeUpAria",
      dot: "bg-emerald-500",
      alwaysInStandard: true,
    },
    {
      key: "degraded",
      title: "badgeDegradedTitle",
      aria: "badgeDegradedAria",
      dot: "bg-amber-500",
      alwaysInStandard: true,
    },
    {
      key: "down",
      title: "badgeDownTitle",
      aria: "badgeDownAria",
      dot: "bg-red-500",
      alwaysInStandard: true,
    },
    {
      key: "paused",
      title: "badgePausedTitle",
      aria: "badgePausedAria",
      dot: "bg-slate-400",
      alwaysInStandard: true,
    },
    {
      key: "pending",
      title: "badgePendingTitle",
      aria: "badgePendingAria",
      dot: "bg-blue-500",
      alwaysInStandard: false,
    },
    {
      key: "maintenance",
      title: "badgeMaintenanceTitle",
      aria: "badgeMaintenanceAria",
      dot: "bg-violet-500",
      alwaysInStandard: false,
    },
  ];

  const visible = $derived(
    entries.filter((e) => {
      const count = counts[e.key];
      return e.alwaysInStandard ? !compact || count > 0 : count > 0;
    }),
  );
</script>

<!-- Counter badges: hidden below 480px -->
<div
  class="hidden min-[480px]:flex items-center gap-1 sm:gap-1.5 flex-wrap"
  role="group"
  aria-label={t("header.statusCountsGroup")}
>
  {#each visible as e (e.key)}
    {@const count = counts[e.key]}
    <span
      class="badge status-badge-{e.key} gap-1 px-1.5 sm:px-2 text-[10px] sm:text-xs font-medium font-mono shrink-0 {e.key ===
        'down' && count > 0
        ? 'animate-pulse'
        : ''}"
      title={t(`header.${e.title}`, { count })}
      aria-label={t(`header.${e.aria}`, { count })}
    >
      <span class="w-1.5 h-1.5 rounded-full {e.dot}" aria-hidden="true"></span>
      <span>{count}</span>
    </span>
  {/each}
</div>
