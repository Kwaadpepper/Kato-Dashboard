<script lang="ts">
	import type { ActionData } from './$types';
	import LoginForm from '#lib/components/auth/LoginForm.svelte';
	import { localeState } from '#lib/client';

	let { form }: { form: ActionData } = $props();
</script>

<svelte:head>
	<title>{localeState.t('login.title')}</title>
</svelte:head>

<LoginForm hasError={Boolean(form?.error)} />
