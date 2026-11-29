<script lang="ts">
	import { localeState } from '#lib/client';

	let { hasIncidents = false }: { hasIncidents?: boolean } = $props();
</script>

<nav aria-label={localeState.t('skipLink.navAria')} class="relative z-50">
	<a href="#main-content" class="skip-link sr-only focus:not-sr-only">
		{localeState.t('skipLink.mainContent')}
	</a>
	{#if hasIncidents}
		<a
			href="#incident-bar"
			class="skip-link sr-only focus:not-sr-only"
			style="left: 280px !important;"
		>
			{localeState.t('skipLink.incidentBar')}
		</a>
	{/if}
</nav>
