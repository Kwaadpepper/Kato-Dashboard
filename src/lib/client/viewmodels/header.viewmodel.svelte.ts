import {
	clockState,
	fullscreenState,
	localeState,
	marqueeState,
	preferencesState,
	pwaState,
	themeState,
	toggleFullscreen
} from '#lib/client';
import type { ClockConfig, MarqueeSpeed, SupportedLocale, Theme } from '#lib/client';
import type { NormalizedProbe } from '#lib/types';
import { formatClock, getTimeZoneShortLabel } from '#lib/client/stores/clock.store';
import {
	computeFreshness,
	computeProbeCounts,
	type Freshness,
	type HeaderConnectionStatus,
	type ProbeCounts
} from './header-logic.ts';

export interface ThemeOption {
	id: Theme;
	label: string;
	icon: string;
}

/**
 * Header view model: reactive reads from the shared client states (no manual
 * subscriptions) plus the 1s ticker that drives the clock and freshness.
 */
export class HeaderViewModel {
	nowMs = $state(Date.now());
	isSettingsOpen = $state(false);

	// --- Shared state passthroughs ---
	readonly locale = $derived<SupportedLocale>(localeState.current);
	readonly activeTheme = $derived<Theme>(themeState.mode);
	readonly clockConfig = $derived<ClockConfig>(clockState.config);
	readonly isSoundOn = $derived(preferencesState.soundEnabled);
	readonly isNotificationOn = $derived(preferencesState.notificationsEnabled);
	readonly notificationPermission = $derived(preferencesState.notificationPermission);
	readonly isAnonymized = $derived(preferencesState.anonymizeEnabled);
	readonly isFullscreenActive = $derived(fullscreenState.active);
	readonly marqueeSpeed = $derived<MarqueeSpeed>(marqueeState.speed);
	readonly marqueeDuration = $derived(marqueeState.duration);
	readonly canInstall = $derived(pwaState.canInstall);
	readonly isInstalled = $derived(pwaState.installed);
	readonly isStandaloneMode = $derived(pwaState.isStandalone);

	// --- Clock ---
	readonly currentTime = $derived(
		formatClock(new Date(this.nowMs), this.clockConfig, { locale: this.locale })
	);
	readonly compactTime = $derived(
		formatClock(new Date(this.nowMs), this.clockConfig, {
			forceNoSeconds: true,
			locale: this.locale
		})
	);
	readonly timeZoneBadge = $derived(
		this.clockConfig.timeZone !== 'local' ? getTimeZoneShortLabel(this.clockConfig.timeZone) : ''
	);

	/** Translate using the reactive locale. */
	t = (key: string, params?: Record<string, string | number>): string =>
		localeState.t(key, params);

	readonly notificationTitle = $derived.by(() => {
		if (this.notificationPermission === 'unsupported') {
			return this.t('header.notificationsUnsupportedTitle');
		}
		if (this.notificationPermission === 'denied') {
			return this.t('header.notificationsBlockedTitle');
		}
		return this.isNotificationOn
			? this.t('header.notificationsDisableTitle')
			: this.t('header.notificationsEnableTitle');
	});

	readonly notificationAria = $derived(
		this.isNotificationOn
			? this.t('header.notificationsDisableAria')
			: this.t('header.notificationsEnableAria')
	);

	readonly themeOptions = $derived<ThemeOption[]>([
		{ id: 'dark', label: this.t('settings.themeDark'), icon: '🌙' },
		{ id: 'light', label: this.t('settings.themeLight'), icon: '☀️' },
		{ id: 'amoled', label: this.t('settings.themeAmoled'), icon: '⬛' },
		{ id: 'auto', label: this.t('settings.themeAuto'), icon: '💻' }
	]);

	/** Starts the 1s ticker; returns the cleanup function. */
	mount = (): (() => void) => {
		this.nowMs = Date.now();
		const interval = setInterval(() => {
			this.nowMs = Date.now();
		}, 1000);
		return () => clearInterval(interval);
	};

	getCounts(probes: readonly NormalizedProbe[]): ProbeCounts {
		return computeProbeCounts(probes);
	}

	getFreshness(lastUpdate: string, connectionStatus: HeaderConnectionStatus): Freshness {
		return computeFreshness(lastUpdate, this.nowMs, connectionStatus);
	}

	openSettings = (): void => {
		this.isSettingsOpen = true;
	};
	closeSettings = (): void => {
		this.isSettingsOpen = false;
	};
	toggleSettings = (): void => {
		this.isSettingsOpen = !this.isSettingsOpen;
	};

	toggleSound = (): void => preferencesState.toggleSound();
	toggleNotifications = (): Promise<boolean> => preferencesState.toggleNotifications();
	toggleFullscreen = (): Promise<boolean> => toggleFullscreen();
	toggleAnonymize = (): void => preferencesState.toggleAnonymize();
	installPwa = (): Promise<boolean> => pwaState.install();
	applyTheme = (theme: Theme): void => themeState.apply(theme);
	setLocale = (locale: SupportedLocale): void => localeState.set(locale);
	setTimeFormat = (format: ClockConfig['format']): void => clockState.setFormat(format);
	setTimeZone = (timeZone: string): void => clockState.setTimeZone(timeZone);
	setShowSeconds = (show: boolean): void => clockState.setShowSeconds(show);
	setMarqueeSpeed = (speed: MarqueeSpeed): void => marqueeState.setSpeed(speed);
	setMarqueeDuration = (seconds: number): void => marqueeState.setDuration(seconds);
}
