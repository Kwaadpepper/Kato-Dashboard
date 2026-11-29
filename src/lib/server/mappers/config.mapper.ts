import type { ClientSettingsDTO } from '../../dtos/dashboard.dto.ts';
import type { ClientDefaultsConfig } from '../../types/config.type.ts';

/**
 * Projects only the public client default settings across the server -> client boundary.
 * Server-only fields (auth secrets, adapter credentials, network binding) never cross this edge.
 */
export function toClientSettingsDTO(settings: ClientDefaultsConfig): ClientSettingsDTO {
	return {
		locale: settings.locale,
		theme: settings.theme,
		timeFormat: settings.timeFormat,
		timeZone: settings.timeZone,
		showSeconds: settings.showSeconds,
		soundEnabled: settings.soundEnabled,
		notificationsEnabled: settings.notificationsEnabled,
		marqueeSpeed: settings.marqueeSpeed,
		sortMode: settings.sortMode
	};
}
