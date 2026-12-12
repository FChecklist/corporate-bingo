# Component register: corporate-bingo (Bingo) (12 Dec 2026)

Status words: LIVE (served now, verified earlier by owner-gate evidence), BUILT (in repo, not proven live), PARTIAL, NOT DONE. Real repo paths (checked against the master tree, commit 98d46fd).

| # | Component | Path | Status | Notes |
|---|---|---|---|---|
| 1 | Worker router (all API routes) | apps/edge/src/worker.ts | LIVE | claims and card write routes: device bind is NOT DONE on the live path (D1 open) |
| 2 | Claim check and claim hold | apps/edge/src/claim-check.ts, apps/edge/src/claimhold.ts | LIVE | claims device binding: in audit (ops-register PR 30), NOT live |
| 3 | Check-in | apps/edge/src/checkin.ts | LIVE | |
| 4 | Lifecycle and timers | apps/edge/src/lifecycle.ts | LIVE | |
| 5 | Terms and consent | apps/edge/src/consent.ts, apps/edge/src/consent-text.json, apps/web/public/consent.js, apps/web/public/terms.html | LIVE | Terms version 2026-12-12 in PR 31 (merged 98d46fd) |
| 6 | Brand constants | apps/edge/src/brand.ts | LIVE | TERMS_VERSION 2026-12-12; PREVIOUS_TERMS_VERSIONS 2026-11-01, 2026-12-05 |
| 7 | Money wording constant | apps/edge/src/console-words.ts | LIVE | Housie 2.3 sentence is the live reference; not changed by 1.8.10 or 1.8.11 |
| 8 | Payments and credit | apps/edge/src/pay.ts, console-pay.ts, credit.ts, cancel.ts, ledger.ts, ledgerc.ts | LIVE (payments OFF per owner) | no money tests run |
| 9 | Admin and helpdesk | apps/edge/src/admin.ts, helpdesk.ts | LIVE | |
| 10 | Mail | apps/edge/src/mails.ts, owner-mail.ts | LIVE | |
| 11 | Organizer AI | apps/edge/src/ai-link.ts, ai-functions.ts, ai-go.ts, ai-facts.ts | LIVE | |
| 12 | Visits and beacon | apps/edge/src/analytics-core.ts | LIVE | |
| 13 | Game runtime (source) | packages/beacon/src/phone-runtime.ts, zgame-browser.ts | BUILT | source of the card runtime |
| 14 | Card script served | apps/web/public/zgame.js | LIVE | served script; compare with source before any device change |
| 15 | Service worker | apps/web/public/zsw.js | LIVE | cache name bumps must match autoupdate.js |
| 16 | Auto-update | apps/web/public/autoupdate.js | LIVE | GAME_CACHE must match zsw.js CACHE |
| 17 | Billing package | packages/billing/src/index.ts | BUILT | shared with Common group |
| 18 | Shared package | packages/shared/src/index.ts, pricing.ts, ticket.ts, bingo-card.ts | BUILT | shared with Common group |
| 19 | Pages build and functions | pages/build.mjs, pages/functions/_middleware.ts, pages/functions/api/[[path]].ts | LIVE | |
| 20 | Scheduled worker | apps/cron/src/index.ts | BUILT | not checked live |
| 21 | Control worker | tools/control-worker/worker.ts | BUILT | tooling |
