# Wiring map: corporate-bingo (12 Dec 2026)

Route and file links, from the master tree (commit 98d46fd). Arrows are the direction of data.

- Browser card page -> apps/web/public/zgame.js (served) -> claim request -> apps/edge/src/worker.ts -> apps/edge/src/claim-check.ts -> D1 (apps/edge/migrations).
- Source of zgame.js is packages/beacon/src/zgame-browser.ts and phone-runtime.ts. The served file and the source may differ; check before a device change.
- Service worker: apps/web/public/zsw.js CACHE must equal the GAME_CACHE constant in apps/web/public/autoupdate.js. Bumping one without the other breaks the autoupdate test.
- Terms version: apps/edge/src/brand.ts (TERMS_VERSION) -> apps/web/public/consent.js (C.version) -> apps/edge/src/consent-text.json -> apps/web/public/terms.html data-version.
- Pages build: pages/build.mjs -> pages/functions/ (Pages Functions) -> /api routes. A static-only deploy drops Functions (INC-P05-002 pattern).
- Cron: apps/cron/src/index.ts (separate Worker, not checked live).
- Claims device binding: planned change in audit (ops-register PR 30); NOT live. Do not record it as live.
