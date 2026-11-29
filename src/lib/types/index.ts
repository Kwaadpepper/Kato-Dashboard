// ============================================================================
// LOCALIZATION & I18N
// ============================================================================

import type { Temporal } from 'temporal-polyfill';
import type {
	DashboardDeltaDTO,
	DashboardStateDTO,
	SSEEventDTO
} from '../dtos/dashboard.dto.ts';
import type { IncidentDTO } from '../dtos/incident.dto.ts';
import type { ProbeDTO } from '../dtos/probe.dto.ts';
import type { StoredIncident } from './incident.type.ts';
import type { ProbeId, ProbeType, StoredProbe } from './probe.type.ts';

export type {
	ClientDefaultsConfig,
	ServerAuthConfig,
	ServerConfig,
	ServerNetworkConfig
} from './config.type.ts';
export type {
	DashboardDomainDelta,
	DashboardSnapshot,
	DashboardStreamEvent
} from './dashboard.type.ts';
export type {
	IncidentId,
	IncidentType,
	ProbeHistory,
	StoredIncident
} from './incident.type.ts';
export type {
	Criticality,
	ProbeEventId,
	ProbeId,
	ProbeResponseTime,
	ProbeSource,
	ProbeStatus,
	ProbeStatusEvent,
	ProbeType,
	StoredProbe,
	UptimePercentage
} from './probe.type.ts';
export type { NormalizedSource, SourceId } from './source.type.ts';

/** Legacy wire-type aliases for existing UI/adapter imports */
export type NormalizedProbe = ProbeDTO;
export type NormalizedIncident = IncidentDTO;

/**
 * Languages supported by the Kato application.
 */
export type SupportedLocale = 'en' | 'fr';

/**
 * Hourly slot for the 24-hour availability history bar.
 */
export interface UptimeBarSlot {
  /** Slot index (0 = H-24, 23 = current hour) */
  index: number;
  /** Slot start timestamp (ISO 8601) */
  startTime: string;
  /** Slot end timestamp (ISO 8601) */
  endTime: string;
  /** Observed status across this hour */
  status: 'up' | 'down' | 'degraded' | 'paused' | 'empty';
  /** Formatted tooltip / accessibility label */
  label: string;
  /** Number of incidents overlapping this slot */
  incidentCount: number;
  /** Cumulative downtime in seconds during this slot */
  downtimeSeconds: number;
}

// ============================================================================
// DASHBOARD STATE & REALTIME PROTOCOL ALIASES
// ============================================================================

/** Full dashboard state snapshot pushed during initial SSE handshake. */
export type DashboardState = DashboardStateDTO;

/** State delta broadcast over SSE on data changes. */
export type DashboardDelta = DashboardDeltaDTO;

/** Discriminated union of SSE events. */
export type SSEEvent = SSEEventDTO;

// ============================================================================
// MONITORING ADAPTER CONTRACT & INSTANCE CONFIGURATIONS
// ============================================================================

/**
 * Supported monitoring provider types.
 */
export type AdapterProviderType = ProbeType;

/**
 * Base repeatable configuration for any adapter instance.
 */
export interface BaseAdapterInstanceConfig {
  /** Unique instance identifier / alias (e.g. 'kuma_prod', 'robot_main', 'mock') */
  id: string;
  /** Provider type */
  type: AdapterProviderType;
  /** Polling interval in milliseconds (optional, falls back to provider default) */
  pollInterval?: number;
}

/**
 * Configuration for a Mock adapter instance.
 */
export interface MockAdapterInstanceConfig extends BaseAdapterInstanceConfig {
  type: 'mock';
  /** Number of simulated probes to generate (default: 50) */
  count?: number;
}

/**
 * Configuration for an Uptime Robot adapter instance.
 */
export interface UptimeRobotAdapterInstanceConfig extends BaseAdapterInstanceConfig {
  type: 'uptimerobot';
  /** Uptime Robot API Key (read-only or full-access) */
  apiKey: string;
  /** Optional custom API base URL override */
  baseUrl?: string;
}

/**
 * Configuration for an Uptime Kuma adapter instance.
 */
export interface UptimeKumaAdapterInstanceConfig extends BaseAdapterInstanceConfig {
  type: 'uptimekuma';
  /** Base URL of the Uptime Kuma server (e.g. https://kuma.example.com) */
  baseUrl: string;
  /** Bearer token / API key (required if API keys are configured in Kuma) */
  apiKey?: string;
}

/**
 * Discriminated union of repeatable adapter instance configurations.
 */
export type AdapterInstanceConfig =
  | MockAdapterInstanceConfig
  | UptimeRobotAdapterInstanceConfig
  | UptimeKumaAdapterInstanceConfig;

/**
 * Generic configuration dictionary passed to monitoring adapters.
 */
export interface AdapterConfig {
  [key: string]: string | number | boolean | undefined;
}

/**
 * Interface contract required for all monitoring adapters.
 */
export interface MonitoringAdapter {
  /** Unique adapter identifier or alias (e.g. "kuma_prod", "uptimerobot") */
  readonly name: string;
  /** Provider type (e.g. "uptimekuma", "uptimerobot", "mock") */
  readonly type?: ProbeType;
  /** Initializes the adapter with provider configuration */
  initialize(config: AdapterConfig): Promise<void>;
  /** Fetches all probes mapped at the provider edge into domain StoredProbe objects */
  fetchProbes(): Promise<StoredProbe[]>;
  /** Fetches domain incidents occurring since a given Temporal.Instant */
  fetchIncidents(since: Temporal.Instant): Promise<StoredIncident[]>;
  /** Returns the recommended polling interval in milliseconds */
  getPollingInterval(): number;
  /** Optional probe-level domain history fetcher for detailed view */
  fetchProbeHistory?(probeId: ProbeId): Promise<StoredIncident[]>;
}

// ============================================================================
// APPLICATION CONFIGURATION
// ============================================================================

/**
 * Global application instance configuration.
 */
export interface KatoAppConfig {
  /** Configured adapter instances */
  adapters: AdapterInstanceConfig[];
  /** Whether password protection is enabled */
  authEnabled: boolean;
  /** Master password hash/value (null when auth is disabled) */
  authPassword: string | null;
  /** HTTP server listen port */
  port: number;
  /** Network interface bind address */
  host: string;
  /** Default client configuration */
  defaultSettings: ClientDefaultSettings;
}

/**
 * Main application instance configuration (legacy compatibility).
 */
export interface KatoConfig {
  /** Active monitoring adapter */
  adapter: string;
  /** Whether password protection is enabled */
  authEnabled: boolean;
  /** Master password hash/value (null when auth is disabled) */
  authPassword: string | null;
  /** HTTP server listen port */
  port: number;
  /** Network interface bind address */
  host: string;
}

/**
 * Configuration options specific to the Uptime Robot adapter.
 */
export interface UptimeRobotConfig extends AdapterConfig {
  /** Uptime Robot API Key */
  apiKey: string;
  /** Polling interval in milliseconds */
  pollInterval: number;
}

// ============================================================================
// CLIENT STATE & GRID ENGINE
// ============================================================================

/**
 * Visual density level for the probe grid.
 * - `large`: 1-12 probes (expanded view with full metrics).
 * - `medium`: 13-48 probes (name, response time, uptime, badge).
 * - `compact`: 49-120 probes (truncated name, dot, latency).
 * - `micro`: 121-300 probes (compact rectangular pill).
 * - `pixel`: 300+ probes (high-density heatmap matrix).
 */
export type GridDensity = 'large' | 'medium' | 'compact' | 'micro' | 'pixel';

/**
 * Visual color theme.
 * - `dark`: Default dark theme (slate background).
 * - `light`: High-contrast light theme.
 * - `amoled`: Pure black (#000000) for OLED / TV power saving.
 * - `auto`: Automatically follows OS color scheme.
 */
export type Theme = 'dark' | 'light' | 'amoled' | 'auto';

/**
 * Clock display format.
 * - `24h`: 24-hour clock (e.g. 14:30:00).
 * - `12h`: 12-hour AM/PM clock (e.g. 02:30:00 PM).
 */
export type TimeFormat = '24h' | '12h';

/**
 * Incident marquee scrolling speed preset.
 */
export type MarqueeSpeed = 'slow' | 'normal' | 'fast';

/**
 * Probe sorting mode.
 */
export type SortMode = 'smart' | 'alpha' | 'group';

/**
 * Default client configuration provided by the BFF server from environment variables.
 */
export interface ClientDefaultSettings {
  /** Default active language */
  locale: SupportedLocale;
  /** Default color theme */
  theme: Theme;
  /** Default clock format */
  timeFormat: TimeFormat;
  /** Default timezone ('local', 'UTC', or IANA identifier) */
  timeZone: string;
  /** Whether to show seconds in clock by default */
  showSeconds: boolean;
  /** Whether audio alerts are enabled by default */
  soundEnabled: boolean;
  /** Whether browser desktop notifications are enabled by default */
  notificationsEnabled: boolean;
  /** Incident marquee scrolling speed */
  marqueeSpeed: MarqueeSpeed;
  /** Default probe sort mode */
  sortMode: SortMode;
}

/**
 * User preferences persisted client-side in LocalStorage.
 */
export interface UserPreferences {
  /** Active UI language */
  locale?: SupportedLocale;
  /** Selected theme */
  theme: Theme;
  /** Selected probe sort mode */
  sortMode: SortMode;
  /** Audio alerts toggle */
  soundEnabled: boolean;
  /** Desktop notifications toggle */
  notificationsEnabled?: boolean;
  /** Auto-fullscreen in TV mode (?tv=1) */
  tvAutoFullscreen: boolean;
  /** Clock format (24h or 12h) */
  timeFormat?: TimeFormat;
  /** Timezone (e.g. 'local', 'UTC', 'America/New_York') */
  timeZone?: string;
  /** Seconds display toggle */
  showSeconds?: boolean;
  /** Incident marquee scrolling speed */
  marqueeSpeed?: MarqueeSpeed;
}

/**
 * Input parameters for the adaptive grid calculation algorithm.
 */
export interface GridInput {
  /** Available container or viewport width in pixels */
  viewportWidth: number;
  /** Available container or viewport height in pixels */
  viewportHeight: number;
  /** Total number of probes to arrange */
  probeCount: number;
  /** Header bar reserved height (standard 48px) */
  headerHeight?: number;
  /** Incident bar reserved height (standard 40px) */
  incidentBarHeight?: number;
  /** Enforce mobile touch target constraint (minimum 44px cells) */
  isMobile?: boolean;
  /** Force zero-scroll layout with packed pixels even on small screens */
  forceZeroScroll?: boolean;
}

/**
 * Dynamically calculated grid layout parameters.
 */
export interface GridLayout {
  /** Determined visual density */
  density: GridDensity;
  /** Number of grid columns */
  columns: number;
  /** Number of grid rows */
  rows: number;
  /** Cell dimension in pixels */
  cellSize: number;
  /** Inter-cell gap in pixels */
  gap: number;
  /** Indicates whether vertical scrolling is required (e.g. 44px mobile touch mode) */
  overflows?: boolean;
}
