# Testing history: corporate-bingo

Last updated 17 Dec 2026.

Product: P05 Games (75-ball Bingo). Repository `FChecklist/corporate-bingo`, default branch `master`. Live game site named in the registry: `bingo.corporatetambola.com`. Cloudflare Pages project `corporate-bingo`.

This file is a record only. It does not change any code, test or release. It was written from the sources listed in section 1 and no test suite was run to produce it.

## 1. Scope and sources

- **Window:** 18 Oct 2026 to 17 Dec 2026. GitHub run dates are UTC dates, as in the master collation.
- **Master note (source of truth for this window):** https://github.com/FChecklist/ops-register/blob/docs/testing-60-days-2026-12-17/portfolio/TESTING-COMMON-2026-12-17.md (registry pull request FChecklist/ops-register#286, not merged). Sections used here: 6 (P05 Games), 15 (known failures), 19 (owner steps), 20 (gaps).
- **Registry rows:** `tests.csv` in the ops register, cited as "registry row N" (CSV line N). Where a row points to a file that was not opened for this record (for example `C:\ct\marketing-ledger\boss\AUDIT-bingo-pr14-2026-11-28.md`), that is said in the row.
- **CI source:** per-repository run data collated 17 Dec 2026 from `gh run list`.
- **Repository's own test commands:** `package.json` scripts, listed in section 7. Not run for this record.

## 2. Dated table of test and check runs

Layers: unit, integration, e2e, browser/UI, API, security, performance, independent audit, live smoke check. The registry does not record an e2e, browser/UI, API, security or live smoke run for this repository in window. Those layers are shown as "none recorded" in section 6.

| Date | Layer | What | Count or result | Commit | Source |
|---|---|---|---|---|---|
| 2026-11-27 | integration (builder re-run, read by auditor) | three previously red files, each round 3 of 3 pass; full run of 163 files | PASS (round 3). Full-file counts unverified | 69299ed | registry row 12 (`boss/AUDIT-bingo-13-round3-2026-11-27.md`) |
| 2026-11-28 | unit | `packages/beacon/test/winner-cap.test.ts` (PR 14, bingo-gaps-1) | 9 pass, 0 fail. 3 mutation checks: each failed, then restored | c155c5e | registry row 17 (`plans/games-gap/CHANGE-DOCUMENT.md`) |
| 2026-11-28 | regression (per file, builder) | houses 45/0; param-config 194/0; version, releases and pay-via-console 14/0; `tsc --noEmit` clean. One load-timeout run, then 2 clean runs | pass. One flaky run (see section 5) | c155c5e | registry row 18 (`plans/games-gap/CHANGE-DOCUMENT.md`) |
| 2026-11-28 | unit (auditor) | winner-cap and version tests | 11 pass, 0 fail | c155c5e | registry row 21 (`boss/AUDIT-bingo-pr14-2026-11-28.md`) |
| 2026-11-28 | unit regression (auditor) | config, houses, demo-script, brand-ticket, room-mode | 96 tests: 95 pass; 1 houses timeout from low RAM. The same test then passed 45 of 45 alone with `--timeout 60000` | c155c5e | registry row 22 (`boss/AUDIT-bingo-pr14-2026-11-28.md`) |
| 2026-11-28 | mutation checks (auditor) | M1 cap ignored, M2 default widened, M3 no upper bound, M5 no previous-winner rule. M4 is an equivalent mutant | all 4 real mutants caught, then reverted | c155c5e | registry row 23 (`boss/AUDIT-bingo-pr14-2026-11-28.md`) |
| 2026-12-11 | CI (`tests.yml`, run 48857809974) | each-file tests and typecheck | PASS. Each-file success and typecheck success. Test counts unverified | af6aa47fea98ea1891f2cd7242f098179b267ee6 | registry row 44; https://github.com/FChecklist/corporate-bingo/actions/runs/48857809974 |
| 2026-12-12 | CI evidence (P05 Games step 29) | typecheck and each-file jobs on af6aa47 | success (jobs). Journey coverage not separately evidenced | af6aa47 | registry row 88 (`projects/P05/GROUP_C_EVIDENCE.md`; run 48857809974) |
| 2026-12-11 | CI (`capacity-sim`, run 48712655109) | capacity simulation workflow, branch fix/capacity-sim-2026-12-11 | success (1 run). Counts not recorded | 0dee22d2e66bfa6a520ed4e1d193012b64cf66f5 | https://github.com/FChecklist/corporate-bingo/actions/runs/48712655109 (repository run data) |

Notes on this table:

- Registry rows 2 and 3 are a paper-model walk of 100,000,000 synthetic cases for the Bingo site (0 PASS cases, weights are assumptions). They are not test runs and are not in the table above.
- Registry row 12 cites a commit that was not checked against the default branch. It is listed as recorded.
- Row 44 says "unverified" for the count. The registry records the run as PASS.

## 3. CI runs per workflow in window

Source: repository run data collated 17 Dec 2026. Counts are GitHub Actions runs, not test cases.

| Workflow | In window | Success | Failure | Cancelled or skipped | Oldest to newest (UTC) |
|---|---|---|---|---|---|
| tests | 111 | 39 | 72 | 0 | 2026-12-08 to 2026-12-14 |
| suite | 2 | 2 | 0 | 0 | 2026-11-02 to 2026-11-02 |
| capacity-sim | 1 | 1 | 0 | 0 | 2026-12-11 to 2026-12-11 |
| **Total** | **114** | **42** | **72** | **0** | |

The master note section 6 gives the `tests` figures (111 runs, 39 success, 72 failure).

## 4. Latest run per workflow

| Workflow | Date (UTC) | Commit | Branch | Result | Run URL |
|---|---|---|---|---|---|
| tests | 2026-12-14 04:11 | ee2f83db2147c11377f9d0c5ae22d5dfedbb4023 | docs/bingo-changelog-1-8-12-deployed | success | https://github.com/FChecklist/corporate-bingo/actions/runs/49210486672 |
| suite | 2026-11-02 18:17 | 93e549b6d234d07beba1df2af881030bae956378 | ci/bingo-f5d67d7 | success | https://github.com/FChecklist/corporate-bingo/actions/runs/41499198417 |
| capacity-sim | 2026-12-11 04:21 | 0dee22d2e66bfa6a520ed4e1d193012b64cf66f5 | fix/capacity-sim-2026-12-11 | success | https://github.com/FChecklist/corporate-bingo/actions/runs/48712655109 |

Repository default branch `master` is at commit aa94358c8 (merge of PR 35, 14 Dec 2026 10:52 IST). That commit is later than the latest run above, so its CI result is `unverified` here.

## 5. Known failures and flaky results

**Owner-named failures (master note section 15):** none name this repository.

**Recurring red runs in window (not named by the owner):**

- `tests`: 72 of 111 runs failed in window. The latest run is a success. The registry does not give test-case counts for the red runs, so they are `unverified`. The cause of the red runs is not recorded in the sources read.

**Flaky results recorded in the registry:**

- Row 18: one regression run hit a load timeout, then 2 clean runs. The registry marks this as flaky.
- Row 22: one houses timeout from low RAM. The same test then passed 45 of 45 alone with `--timeout 60000`. Recorded as flaky (timeout, not a logic failure).

## 6. Gaps and open owner steps

**Never tested or not recorded in the registry:**

- End-to-end, browser/UI, API and security runs: none recorded for this repository in window.
- Live smoke check of `bingo.corporatetambola.com`: none recorded in window (the registry has only the paper-model rows 2 and 3).
- Real-device phone test: none recorded (master note section 6 and section 20).
- Performance: only the load-timeout result in row 18 and the timeout in row 22. No budget or p95 measurement is recorded (master note section 20).
- Security: no SAST, DAST or penetration test is recorded for any product (master note section 20).

**Owner items still open (master note sections 6, 19 and 20):**

- None is named for this repository in section 19.
- M1 (real-money tests, commercial line) is open in section 19. The note does not map it to a repository, so whether it covers Bingo is `unverified`.

## 7. How to run each suite

These are the scripts in `package.json`. They are listed here only and were not run for this record. Install dependencies with Bun first (the repository has `bun.lock`; the install step is not written in `package.json`).

| Purpose | Command (from repository root) |
|---|---|
| Unit and integration tests | `bun test packages apps tools/control-worker` (script `test`) |
| Type check | `tsc --noEmit -p tsconfig.json` (script `typecheck`) |
| Simulation smoke | `node tools/sim2/smoke.mjs` (script `sim`) |
| Life simulation | `node tools/sim2/scenarios/life/run.mjs --seed 7` (script `sim:life`) |
| Matrix simulation | `bun tools/sim2/scenarios/matrix/run.ts --seed 7` (script `sim:matrix`) |
| UI simulation | `node tools/sim2/scenarios/ui/run.mjs` (script `sim:ui`) |
| Local dev server (not a test) | `bun run apps/edge/src/local.ts` (script `dev`) |

The README points to `docs/RUNNING.md` for running on a laptop. That file was not read for this record.

## 8. Master note

Full collation for all products, including this repository: https://github.com/FChecklist/ops-register/blob/docs/testing-60-days-2026-12-17/portfolio/TESTING-COMMON-2026-12-17.md
