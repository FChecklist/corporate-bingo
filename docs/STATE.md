# State of Corporate Bingo, version 1.5.4 (owner rules v1.1, 20 to 27 Nov 2026; 1.5.4 = payment only through the console)

**Live now (read from /version.json on 25 Dec 2026):** 1.9.10, commit `26bd35d55dd9`; `PAY_VIA_CONSOLE` is "1" in `pages/wrangler.toml`. The text below is the history of 1.5.4 and earlier.

Branch `p1/owner-rules-v1-1`, draft PR https://github.com/FChecklist/corporate-bingo/pull/9. **Nothing is deployed.** No live service, DNS, payment or secret was touched. The money flags are OFF. The exact commit is the head of the branch; the "ready for audits" comment on the PR names it. (Older history of this file is in git.)

## 1.5.3 audit fixes (security audit of 23 Nov on 9133ee65)
- **Medium 2 fixed.** `POST /api/z/:id/who` ("Is this you?") returns `{ known }` only, never a name (`worker.ts`, action `who`). No shipped screen calls it (`grep "/who"` in `apps/web/public` finds nothing), so no screen changed. Test: `apps/edge/test/audit-1-5-3.test.ts` ("M2").
- **Medium 3 fixed.** An unlisted ID that goes to the waiting room is no longer counted as a wrong try (the old `idMissOver`, 30 per 10 minutes, is removed). The waiting room has a cap per network: `WAITING_PER_NETWORK` = 100 requests in any 30 minutes per game (`addWaiting` / `waitingNetworkOver` in `people.ts`); the room still holds `WAITING_MAX` = 500. Test: `audit-1-5-3.test.ts` ("M3"). Four older tests that pinned the old limit were rewritten on purpose: `audit-1-4-1.test.ts` (2), `verify.test.ts` (1), `join-global.test.ts` (1).
- **Residual risk, said plainly.** Five different networks can still fill the 500 places; the organizer can decline them. `who` can be asked without limit and says only whether an ID is listed (a right ID is never limited: owner decision "ID matched, not proven").
- **Correctness Lows of the 4a2b818 audit.** AI manual no longer says `closed?: true|false` (`ai-link.ts`). Item 4 below is reworded: an already-open game stays open after a save that leaves out both `whoCanJoin` and `closed`; it closes when a save says `whoCanJoin: "list"` or `closed: true`. A one-off clean-up of old open games before deploy may be wanted (BOSS call).

## 1.5.2 audit fixes (security audit of 23 Nov on 4a2b818)
- **High 1 fixed.** The audit log no longer keeps a player's or a Co-host's name or mobile number in any row that lasts 365 days (field-name deny-list, number and e-mail scan of text, field names only for the person routes, Co-host rows in the 23-hour shreddable part). Test: `apps/edge/test/audit-1-5-2.test.ts`.
- **Medium 1 fixed.** No audit row for a game that does not exist or an address that does not exist; 20 rows a minute per network for a caller with no key (300 for an existing game). The count is in memory per Worker copy, so it is a brake, not an exact meter.
- **Left open in 1.5.2, fixed in 1.5.3 (above):** Medium 2 and Medium 3. Lows L1 to L7 of that audit are still open. The Low notes of the correctness audit (AI manual text for `closed`, wording of item 4 below) are unchanged.
- Wording: no tick-box text and no "Accept" button on the agreement screens (the Co-host button says "Start as Co-host").

## What this release is
Corporate Bingo with the owner rules v1.1 (20 Nov 2026) on top of the code that is live now (`f17d1906d8a7`, 5 Nov 2026; the branch is 16 commits ahead of it and behind by 0, nothing live was dropped, migrations 0029 to 0031 are in).

## Built
1. **Console voice.** Organizer and host screens say "you". Zero first-person strings, kept by `apps/web/test/console-voice.test.ts`. Left as is on purpose: the agreement boxes (legal), the partner pages, the AI assistant's own sentences.
2. **Start wording.** "The game starts by itself" and "Numbers come by themselves / A new random number appears every 12 seconds." (new games start at 12 seconds). The other two formats are **coming in 1.6.0** (below).
3. **Invite people with just an ID.** One ID box; every non-letter and non-number dropped, then capitals (`A-1101` = `A 1101` = `A/1101`) at upload, join, approval and matching. The owner's five lines are on the console screens. Paste a list, PDF or CSV. Listed IDs join with no approval; unlisted IDs wait for a yes or no. Family invite is **1 to 4** per listed person (live's owner decision of 1 Nov 2026; the 1 to 10 of the first draft was changed back when the live code was merged). Invite log for the organizer and hosts only. Old stored IDs still match (`legacyEmpFor`). The waiting room is capped per network (1.5.3: 100 requests in 30 minutes; an IPv6 /64 is one network); there is no wrong-ID limit any more.
4. **The server refuses an open game (1.5.0, audit finding 3).** A create or a save that says `whoCanJoin: "anyone"` (or `closed: false`) is refused with code `list-only`; a game that says nothing is a game for the people on its list. `LEGACY_OPEN_GAMES=1` is the old behaviour; only the old tests set it (`apps/edge/test/with-terms.ts`); never set it on the live site. Tests: `apps/edge/test/audit-1-5-1.test.ts`. Games that are already open stay open after a save that leaves out both `whoCanJoin` and `closed`; they close when a save says `whoCanJoin: "list"` or `closed: true`. (1.5.1, audit of 23 Nov, Medium 1: on a save, `closed` is accepted only when absent or `true`; `false`, `0`, `null` and `""` are refused too. Before, `null` and `""` re-opened a closed game.)
5. **Paid only through the console.** `POST /api/console/paid`: the console's signed notice, once per order id, forged/replayed/wrong-game/wrong-size refused, a stuck order is released after 30 seconds and can safely run twice. The game starts only when paid. The bridge is a byte-for-byte copy of corporate-console `2db8168` (`apps/edge/src/console-bridge/`, hash test `bridge-copy.test.ts`).
6. **`payInfo` (1.5.0, audit finding 2).** `POST /api/console/payinfo { assertion, eid }` answers, before any money is taken: the pack size to charge as a string (`item`, the same value the paid notice later checks), whether the game can be paid (`payable`), whether it already is (`paid`), and a reason (`already_paid`, `closed`, `too_big`). Never a price. Only the owner of the game gets an answer; anybody else gets the same "not found" as for a game that is not there. Signed and used once, like the paid notice; dark without `CONSOLE_PUBKEYS`; changes nothing. **The console's contract (`PAY_STEP.md`, bridge v1) has no such call**, so the console has to adopt this one; because the copied bridge has a closed list of purposes, the assertion uses the purpose `games`. Tests: `audit-1-5-1.test.ts`. (1.5.1: the body is read with a 4096-byte limit, 413 above it; a network that sends 20 requests in a minute that cannot be checked gets 429 for the rest of that minute; the count is kept in memory, no database write.)
7. **Flags.** `PAY_VIA_CONSOLE` is written `"1"` in `pages/wrangler.toml`: the console takes the payment. This game has no checkout of its own since WO-23: the old pay pages go to the console and the old pay routes answer 410 whatever the flag says (Razorpay's webhook and `/api/payments/status` stay open). `LOGIN_VIA_CONSOLE` is off; `1` sends the game's own sign-in to home. **The name of the pay flag in this game is `PAY_VIA_CONSOLE`.** `PAY_VIA_MONEYPENNY` is the console repository's own flag; it does nothing here.
8. **Deleted within 24 hours.** The list, requests, seats, ID look-ups, waiting-room counters and log go with the players' data 20 hours after the game ends. No page promises a PDF by e-mail (the report e-mail carries a link).
9. **Other owner wording.** Rupee sign, the privacy line "designed to follow US privacy laws, the EU GDPR and India's DPDP", the fairness sentence (proved in code by `packages/beacon/test/fairness.test.ts`), no forbidden claims (`owner-text.test.ts`), billing line exact.

## Waived in writing
**"You start the game" and "You call the numbers" are waived for release 1.5.0 only** (BOSS decision, 22 Nov 2026, on the PR). Live Bingo has neither, so this is not a step back. The CHANGELOG says "coming in 1.6.0". It is a port of Tambola's signed `go` and `next` messages (about 700 lines, host screens, fairness tests).

## Tested
Every test file as its own process. `apps/web/test/pages.test.ts` takes over 3 minutes: run it alone. Older tests that build open games on purpose get the old behaviour from `LEGACY_OPEN_GAMES` (set in the test helpers); the real default is tested in `audit-1-5-1.test.ts`. See the PR comments for each audit's own runs.

## Not done (needs the owner or another repository)
- Host-start and host-call: coming in 1.6.0 (above).
- There is no rollback to an own checkout by switching a flag; it would need the WO-23 change to be reverted (see `docs/CONSOLE_PAY.md`).
- The rest of the console link (session, games list, billing, hand-off, roles) and running the contract kit. `LOGIN_VIA_CONSOLE` must stay off until they exist.
- The console must adopt `payInfo` (and fix its own stuck "marking" order bug; this game has its own wrapper).
- Consent boxes K4 and K6 still say "name and mobile" (legal words, owner's call).
- Invoices for console payments are made by Moneypenny and IT Services, not by this game (owner: confirm).
- `docs/SUITE_RULES.md` is not in this repository.
- Not run here: a real phone, real Razorpay, real Cloudflare, real drand. No CI exists in the repository.
