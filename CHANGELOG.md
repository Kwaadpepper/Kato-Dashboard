# Changelog

All notable changes to `kato-dashboard` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.7.0] - 2026-11-30

### Breaking Changes
- **Uptime Kuma adapter switched to the public Status Page API**: Prometheus `/metrics` scraping and `UPTIME_KUMA_API_KEY` / `ADAPTER_<ALIAS>_API_KEY` have been removed. Uptime Kuma now requires a published status page slug via `UPTIME_KUMA_STATUS_PAGE` (or `ADAPTER_<ALIAS>_STATUS_PAGE`), works out of the box on both Uptime Kuma v2 and v3 without credentials, and uses stable numeric monitor IDs (`<prefix>:<monitor_id>`).

### Added
- **Exact between-poll outage capture**: Kato now captures short outages that start and end between two polling cycles with exact provider timestamps across both UptimeRobot (`GET /v3/incidents`) and Uptime Kuma (`GET /api/status-page/heartbeat/<slug>`).
- **Richer Uptime Kuma telemetry**: exposes monitor groups, full-precision 24h uptime (`uptime24h` with SSE jitter guard), latest heartbeat `ping` and `lastCheck`, startup loading of active/resolved incidents (`downSince`), 24h in-memory incident retention beyond Kuma's 100-beat window, and `startTruncated` protection for long outages.
- **Compose healthcheck for Podman/OCI**: added explicit `healthcheck` configuration against `/api/health` in `docker-compose.example.yml` and Quick Start guides.

### Fixed
- **UptimeRobot v3 probe history**: migrated `fetchProbeHistory` from the removed `/monitors/{id}/logs` endpoint (HTTP `404`) to `GET /incidents?monitor_id=...&started_after=...`.
- **Cross-layer incident deduplication**: extracted pure overlap/reconciliation rules in `domain/incidents/reconcile.ts`, replaced superseded polled incidents with canonical provider IDs in `DashboardService`, propagated `removedIncidentIds` over SSE, and unified merging in `ProbeHistoryService` and the probe detail modal.

## [1.6.0] - 2026-11-29

### Added
- **DaisyUI v5 UI toolkit & unified theming**: integrated DaisyUI v5 on Tailwind CSS v4 with 3 custom Kato themes (`dark`, `light`, `amoled`) so `DetailModal`, `HelpModal`, `SettingsMenu`, `IncidentBar`, `LoginForm`, and source badges render consistently across all themes.
- **Native accessible `<dialog>` modals**: unified `DetailModal` and `HelpModal` on native `<dialog>` with `showModal()`, `closedby="any"` (+ Safari backdrop fallback), top-layer focus containment, automatic focus restoration, and scroll-chaining prevention (`overscroll-behavior: contain`).
- **Login rate limiting**: added per-IP login rate limiting (`10` attempts / `15 min`, HTTP `429`) and non-blocking async `crypto.scrypt` password verification.
- **Changelog & release documentation**: added Keep a Changelog tracking, `commit-and-tag-version` release tooling, and version navigation in the VitePress documentation site.

### Changed
- **Backend hexagonal architecture**: separated stores, services, DTOs (`Readonly`), mappers, Zod-validated request boundaries, fail-fast `ServerConfig`, contextual `Logger`, and modular `AdapterProvider` SPI with Zod validation of UptimeRobot payloads.
- **Frontend MVVM & Svelte 5 architecture**: introduced `src/lib/client/` (`stores/`, `services/`, `actions/`, `viewmodels/`, `layout/`, `presentation/`, `incidents/`), decomposed monolithic views (`Header`, `DetailModal`, `IncidentBar`, dashboard page) into feature modules, and replaced manual pub/sub subscriptions with reactive Svelte 5 rune facades.
- **Shared & Domain layers**: eliminated `src/lib/utils/` and `src/lib/server/utils/` in favor of explicit `src/lib/shared/` (isomorphic primitives) and `src/lib/domain/` (pure probe/incident business rules shared between server and client).
- **Dependencies**: upgraded Svelte 5, SvelteKit 3, Vite 8, Tailwind CSS 4, TypeScript 6, and VitePress 2.

### Fixed
- **HTTP LAN session cookies**: derived cookie `secure` flag from the actual request protocol (`https:` / `x-forwarded-proto`) instead of `NODE_ENV=production`.
- **24/7 wallboard memory safety**: bounded in-memory server stores (resolved incidents, probe history cache, sessions, rate-limit entries) and client resolved incident history (24h retention, max `1000` entries).
- **Provider & realtime reliability**: fixed Uptime Kuma `0/1/2/3` status mapping, polling interval precedence, `KATO_AUTH_ENABLED` parsing consistency, `degraded → down` incident escalation, sequential initial incident fetch before first poll, SSE exponential backoff with clean `401` handling, and same-origin guard in the Service Worker.
- **UX & Accessibility**: validated `http:`/`https:` URL schemes before rendering links in `DetailModal`, prevented keyboard shortcuts from hijacking browser modifier combinations (`Ctrl`/`Cmd`/`Alt`), fixed reactive language switching across `ProbeGrid` and `LoginForm`, and fixed URL `?anonymize=1` SSR/hydration behavior without polluting `localStorage`.

## [1.5.0] - 2026-10-25

### Added
- **Bilingual VitePress documentation site**: launched English and French documentation at `kato.jeremydev.ovh` with Quick Start, Providers, Features, and Configuration guides.
- **Provider auto-detection**: automatically activates Uptime Kuma or UptimeRobot when credentials are provided without requiring `KATO_ADAPTER`.
- **Privacy / Screenshot mode (`?anonymize=1`)**: one-click anonymization of monitor names, groups, and URLs while preserving real statuses and metrics.
- **Docker healthcheck**: added built-in container healthcheck against `/api/health`.

### Changed
- Upgraded to SvelteKit 3 and VitePress 2.

## [1.4.0] - 2026-10-25

### Added
- **Multi-source color badges**: deterministic initials and color-coded source badges (`KP`, `KL`, `UR`) on probe cards and detail views.

### Fixed
- Fixed deleted probes persisting in memory after removal from upstream monitoring sources.

## [1.3.0] - 2026-10-20

### Added
- **Desktop notifications**: native OS notifications (`N`) for probe outages, degradations, recoveries, and bulk status changes.
- **Progressive Web App (PWA)**: installable standalone desktop and mobile web app with Service Worker support.

## [1.2.1] - 2026-09-23

### Fixed
- Resolved SVG favicon asset conflict and served `favicon.svg` cleanly as a static asset.

## [1.2.0] - 2026-09-23

### Added
- **Multi-adapter aggregation (`KATO_ADAPTERS`)**: connect multiple named Uptime Kuma servers and UptimeRobot accounts with independent polling intervals.
- **Docker Compose example template**: provided `docker-compose.example.yml` and ignored local `docker-compose.yml`.

### Fixed
- Hardened Docker runtime image to run as non-root user `node`.

## [1.1.0] - 2026-09-20

### Added
- **Uptime Kuma adapter**: native support for Uptime Kuma v1/v2 metrics endpoint alongside UptimeRobot and Mock mode.
- **Project documentation & templates**: added `CONTRIBUTING.md`, GitHub issue/PR templates, and Uptime Kuma documentation.

## [1.0.0] - 2026-09-20

### Added
- Initial release of **Kato Dashboard**: high-density zero-scroll monitoring wallboard with adaptive grid sizing, smart outage prioritization, 24/7 TV mode (`?tv=1`), real-time SSE streaming, 24h probe detail inspector, audio alerts, configurable clock and incident marquee, bilingual EN/FR UI, RGAA/WCAG keyboard navigation, password authentication, and GHCR Docker publishing workflow.

[1.7.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Kwaadpepper/kato-dashboard/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Kwaadpepper/kato-dashboard/releases/tag/v1.0.0
