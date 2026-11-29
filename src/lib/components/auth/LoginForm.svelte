<script lang="ts">
	import { localeState } from '#lib/client';

	let { hasError = false }: { hasError?: boolean } = $props();
</script>

<div class="min-h-screen w-full flex items-center justify-center p-4 bg-base-100 select-none">
	<div class="card bg-base-200 border border-base-300 shadow-2xl w-full max-w-sm mx-auto">
		<div class="card-body p-8">
			<h1 class="text-2xl font-black tracking-widest text-base-content text-center mb-2">
				KATO
				<span class="sr-only">{localeState.t('login.securityBadge')}</span>
			</h1>

			<form method="POST" class="space-y-4">
				<div>
					<label for="password" class="sr-only">{localeState.t('login.passwordLabel')}</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input
						id="password"
						name="password"
						type="password"
						required
						autofocus
						autocomplete="current-password"
						placeholder={localeState.t('login.passwordPlaceholder')}
						aria-invalid={hasError}
						aria-describedby={hasError ? "login-error" : undefined}
						class="input w-full font-mono text-sm"
					/>
				</div>

				<button type="submit" class="btn btn-primary w-full">
					{localeState.t('login.unlock')}
				</button>

				{#if hasError}
					<div
						id="login-error"
						class="alert alert-error text-xs font-semibold justify-center"
						role="alert"
						aria-live="assertive"
					>
						{localeState.t('login.invalidPassword')}
					</div>
				{/if}
			</form>
		</div>
	</div>
</div>
