# Requirement traceability matrix: corporate-bingo (12 Dec 2026)

Each requirement links to the file that implements it and the test that pins it. Test files live in apps/edge/test, apps/web/test and packages/billing/test.

| Req | Requirement | Implementation | Test | Status |
|---|---|---|---|---|
| R1 | Terms version shown and recorded | apps/edge/src/brand.ts, apps/web/public/terms.html, apps/web/public/consent.js | apps/web/test/pages.test.ts (consent v 2026-12-12), apps/edge/test/account.test.ts | LIVE (PR 31 merged) |
| R2 | Billing text pins the Housie 2.3 sentence | apps/edge/src/console-words.ts | packages/billing/test/billing.test.ts | LIVE (PR 31 merged) |
| R3 | Version files match release | version.json, package.json, CHANGELOG.md | apps/edge/test/bingo-1-8-3.test.ts, apps/web/test/bingo-1-8-3.test.ts | LIVE 1.8.10 (PR 31); 1.8.11 on D1 branch, not merged |
| R4 | Cache names match between zsw.js and autoupdate.js | apps/web/public/zsw.js, apps/web/public/autoupdate.js | autoupdate test under apps/web/test (file name not re-checked) | LIVE; keep both at the same value |
| R5 | Claims bind to device (no pid-only writes) | apps/edge/src/claim-check.ts, apps/edge/src/worker.ts | (D1 test on branch) | NOT LIVE (audit PR 30; D1 session on branch) |
| R6 | Payments stay OFF per owner | apps/edge/src/pay.ts, console-pay.ts | none run (no money tests) | owner decision |
