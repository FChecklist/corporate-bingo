# Changelog

Plain words. Newest first. The version number lives in `version.json` and must be the same in `package.json`, `apps/edge/package.json` and `apps/edge/src/releases.json` (a test checks this).

## 1.13.12 - 2 Jan 2027

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20270102-REL9.

- A participant whose ID is not on the list can give a name and ask to join. (PR 98)
- A game of up to 10 people no longer says there is something to pay after publishing. (PR 98)
- Opening Bingo from the console no longer says the link has run out on the first open. (PR 99)

## 1.13.11 - 2 Jan 2027

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20270102-REL7.

- The example e-mail address in the ID list box now reads name@gmail.com. (PR 95)

## 1.13.10 - 2 Jan 2027

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20270102-REL4.

- The report link is described correctly: it stops 19 hours after the game. (PR 88, G-11)
- The join screen shows the entry box first. (PR 89, G-09)
- Step 1 of setting up a game shows fewer occasion choices first, with More occasions for the rest. (PR 92, G-07 part)
- Organizers can tell another HR team about the game from their own WhatsApp or e-mail. (PR 91, wording approved by the owner on 2 Jan 2027)
- Every set-up step has Back and Next. (PR 90, G-06)
- On phones, price cards no longer label the number of participants as US dollars. (PR 94)

## 1.13.9 - 2 Jan 2027

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20270102-REL1.

- The public pages ask once, with OK or No, thanks, before navigation data is collected. Nothing is recorded before OK.
- Price cards are easy to read in dark mode.
- The hosting company's automatic bot check is no longer blocked by the page security rules.

## 1.13.8 - 31 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261231-REL2.

- A claim for a prize the game does not offer is not stored.
- Joining and saving are counted per network, so the limits work fairly and cannot be passed by sending many requests at once.
- Server secrets are compared in a safer way.

## 1.13.7 - 30 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261230-S4ERASE.

- A finished game's report e-mail is sent before its participant data can be deleted by hand.
- The e-mail that says participant data was deleted is sent again if it does not go the first time.

## 1.13.6 - 29 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261229-S4GUEST.

- Narrower access to participant details.

## 1.13.5 - 29 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261229-S4GPC.

- Page and speed measurements now respect Global Privacy Control and Do Not Track.

## 1.13.4 - 29 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261229-S4SWEEP.

- The game report now has a section with the prizes, the claims on record and what happened during the game.
- Internal housekeeping of the counters that limit repeated requests.
- The counters that limit repeated requests from one network start again once when this release goes out.
- The go-live checklist says what is current and what is unverified.

## 1.13.3 - 29 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261229-S4QUEUE.

- A game on legal hold is now kept when the Organizer asks to delete it, closes the account or confirms deletion by e-mail. The person is told it is on hold and nothing is deleted.
- The records of the country, network prefix and program a Host, Co-host or AI link was used from are now deleted after 365 days, also while the link still works.
- The Organizer's and Host's AI assistant link has a read-only help that answers how-to questions.
- The game pages now say that Housie and Bingo are won by pressing Claim, and that a Lucky Draw needs no claim. The join screen and the Claim button say it too.
- The Fair play words are now the same everywhere: the software, not any person, decides the winners.

## 1.13.2 - 29 Dec 2026

Not deployed by this change. No price, key, payment setting, mode or TEST_MODE change. No D1 migration. Change id CHG-CORP_TAMBOLA-20261229-BGS4TRUST.

- The visitor code on the public pages now lasts at most one year from the day it was made, then a new one is made.
- The legal and Trust pages now say they were drafted with AI and reviewed by the management of IT Services by Rajat Agarwal.
- The Trust page now says what is kept of a winner: participant data is auto-deleted within 24 hours after the game, except a winner's joining details, which are kept for 365 days with the prize record.
- The AI assistant can show the payment page address with the amount to pay for a published game that is not yet paid. The organizer opens it and pays; the AI never pays.
- The fairness fact is now called Fair play and says the server checks each claim; the deletion text says the job runs at 20 hours.
- The fact about what guests and Co-hosts give now matches what the game asks for.

## 1.13.1 - 29 Dec 2026

Not deployed by this change. `zgame.js` carries the new limit. No price, key, payment, mode or TEST_MODE change. No D1 migration. Hosting notes now say Workers Paid plan (confirmed 29 Dec 2026). REG-S1290, REG-S1358, REG-S0491. Change id CHG-CORP_TAMBOLA-20261229-BGS4LEFT.

- Games where the Host or the Organizer presses for each number can now have up to 1,000 people (it was 100).
- The fairness sentence now says that not even a Co-host or an AI assistant knows the next number.
- The game page has a small Rules row at the bottom.

## 1.13.0 - 29 Dec 2026

Not deployed by this change. No price, key setting, payment, mode or TEST_MODE change. No new secret. No D1 migration. `zgame.js` and `control.js` are rebuilt.

- In a game made from 29 Dec 2026, 12:00 noon IST, with up to 100 people, the Organizer can choose that the numbers are called by hand: the Host or the Organizer presses Next number. It works with both ways of starting.
- A press is a signed message that names a public random round that does not exist yet. It is accepted only at the present moment, never back-dated or saved for later.
- A claim counts until the next number, and at the latest 10 minutes after its number.
- A page saved on a phone before this version cannot join a host-called game: it asks to be reloaded and calls no number.
- The limit for host-called games is 100 people while the service is on the free Workers plan. The rule is 1,000, to be restored once a paid plan is confirmed (`HOST_CALL_MAX`).
- A host-called game's report and game log count the numbers really called.
- Games made earlier, and games where the numbers come by themselves, are as before.

## 1.12.0 - 29 Dec 2026

Not deployed by this change. No price, key setting, payment, mode or TEST_MODE change. No new secret. No D1 migration. `zgame.js` and `control.js` are rebuilt.

- In a game made from 29 Dec 2026, 12:00 noon IST, a Host can pause and resume with a key of their own. The Organizer approves it once in the console. A Host can never end the game.
- When an Organizer adds a list of IDs, the screen now shows the sentence that is recorded: I am allowed to use these IDs for this game. The people have been told. (REG-S0429, consent version 2026-12-29-id.)
- A Host key that has already been used in a game cannot be replaced.
- A Host's pause or resume is accepted only when it is signed at the present moment. A removed Host is refused.
- A Host whose browser holds the game's main key keeps every button, End the game included.
- Games made earlier are as before.

## 1.11.2 - 29 Dec 2026

Not deployed by this change. No price, key, payment, mode or TEST_MODE change. No D1 migration.

- The small mark at the top of pages is easier to read on dark backgrounds.
- The pricing pages no longer mark one size as "Most chosen".
- The game report PDF shows the rupee sign.
- The Trust and Contact pages now promise a reply within 7 days, the same as the Terms.

## 1.11.1 - 28 Dec 2026

Not deployed by this change. No price, key, payment, mode or TEST_MODE change. No D1 migration.

- Games made from 29 Dec 2026, 12:15 am IST call the numbers in US English. Older games keep the voice they had.
- The waiting list now says "Nobody is left out."
- The ID question in set-up names all the kinds of ID: Employee, Associate, Vendor or Member ID, or Email ID.
- Terms: the link to the game report goes to the Organizer and the Hosts.
- The summary file for search and AI tools gives US dollar prices first.
- An invoice now says "GST is not applicable".

## 1.11.0 - 29 Dec 2026

Not deployed by this change. No price, key, payment or TEST_MODE change. No D1 migration (one kv record per game). The phone program bundle (`zgame.js`) is unchanged.

- A new choice for how a game starts: by itself at its time (as before), or the Organizer or a Host presses Start. The game then calls the numbers by itself.
- Choose it in the console at least 10 minutes before the start time. It is for games of up to 2,000 people. The first number comes about two minutes after Start.
- A game nobody starts is closed as never started 24 hours after its start time.
- Only games made from 29 Dec 2026, 12 am IST have this choice. Older games stay as they were.
- Not included: a Host calling the numbers, and a Host pause (the Organizer pause works as before).

## 1.10.3 - 28 Dec 2026

Not deployed by this change. No switch, price, key or payment setting change. No D1 migration.

- A new game is by invitation and people join with an ID only. A person whose ID is not on the list types a name and a location and waits for a yes.
- In a new game nobody can change or take away a winner, and removing a person does not stop a prize already won from being handed over. The console warns when a prize cannot be given.
- Sign out now also ends that sign-in on the server.
- The game report link also goes to Hosts, and no more report e-mails are tried once the link has closed.
- Mobile numbers from any country are accepted; messages no longer mention one country's number only.
- Counts of people use US grouping. A new game with no time zone given by anyone uses US Eastern time.
- These rules apply to games made from 28 Dec 2026, 8 pm IST. Older games stay as they were.

## 1.10.2 - 28 Dec 2026

Not deployed by this change. No switch, price, key or payment setting change. No D1 migration.

- Search engines can now find the public pages of this site. Game links, participant, organizer and payment pages stay hidden.
- The mobile number is now shown only on the Contact page.
- The ID is called Employee, Associate, Vendor or Member ID on the organizer screens.
- At Publish, the warning turns red when the start time has already passed.
- Cancelled payments: the pages now say they come back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full. Wording only; no change to how payments work.
- For the team: REG-S1389, S1360, S1316, S1421. The list of pages that may be found is in `apps/edge/src/search-visibility.ts`; every other page stays noindex (test: `apps/edge/test/search-visibility.test.ts`). Owner answer of 28 Dec 2026 ("Let them be found") replaces the private-site order of 1 Nov 2026.

## 1.10.1 - 28 Dec 2026

Not deployed by this change. No switch, price, key or payment setting change. No D1 migration.

- In games created from 28 December 2026, 11:15 am IST, each guest can invite 1 to 10 people. The number chosen at the start is still 4.
- Games created earlier keep a maximum of 4.
- Guests invited by a guest can play but cannot invite.
- For the team: owner decision 28 Dec 2026, Bingo has the same invite rules as Housie (REG-S1455). INVITES_TEN_FROM_MS (apps/edge/src/invitecap.ts) is 28 Dec 2026 11:15 IST; it must not be earlier than the deploy.

## 1.10.0 - 28 Dec 2026

Not deployed by this change. No switch, price, key or payment setting change. No D1 migration.

- In games created from 28 December 2026, 11:00 am IST, a prize is won by pressing the gold Claim button before the next number is called.
- The participant with a claim sees their own countdown.
- A claim pressed after the next number is refused.
- Games created earlier work as before.
- For the team: Phase 1 batch 3 (REG-S1298, S1434, S1436). CLAIM_PRESS_FROM_MS (apps/edge/src/claimpress.ts) is 28 Dec 2026 11:00 IST; it must not be earlier than the deploy.

## 1.9.13 - 28 Dec 2026

Not deployed by this change. No switch, price, key or payment setting change. No D1 migration.

- A new game made from an old one copies the settings. Co-hosts the old game still holds come with new links. It no longer copies the people list.
- On a second phone the message asks you to check with the Organizer, who has a Move to this phone button.
- The game log says whether the Host or the Organizer paused and resumed.
- The long form of the ID name is used on the game screens.
- For the team: Phase 1 batch 2 (REG-S0449, S0639, S1292, S1303, S1316, S1320).

## 1.9.12 (28 Dec 2026) - Phase 1 batch 1.

Not deployed by this change. No switch, price, key or payment setting change.

- After audit: the Trust and partner terms pages stay on this site; every public page shows the version and the What's new link; /changes carries the mark.
- Buttons on the game screens are at least 44 px high.
- Approval wait rules start 29 Dec 2026 00:00 IST.
- The footer links to the ₹1 test payment on the IT Services page. A link only: no price, key or payment setting changed.
- Each guest can invite up to 4 people.
- Approval wait limits apply to new requests.
- The footer of each page opens the What's new page of this game.
- Screens, mails and reports say participant and game link.
- For the team: Phase 1 batch 1 (REG-S0430, S1455, S0466, S0482, S0513, S0639, S0636, S0450, S0426, S0486).

## 1.9.11 (25 Dec 2026) - What's new link in the footer and 44 px buttons.

Not deployed by this change. No switch, price, payment or server rule change. Page footers 1.9.11 and phone cache `cb-game-v53`.

- The footer of each page has a What's new link to the list of changes.
- Footer, close and page buttons that were 40 px are now 44 px.
- Notes on what is live are brought up to date.

## 1.9.10 (25 Dec 2026) - Devanagari mark on page 1 of every PDF, no page says ties share a prize, bigger top menu buttons.

Merged and live. No switch, price, payment or server rule change. Page footers 1.9.10 and phone cache `cb-game-v52`.

- The Devanagari mark is on the first page of every PDF: game report, report parts and invoice (REG-S0397, REG-S0641, REG-S1642).
- "How it works" and the game notes no longer say that ties share a prize; each prize line has one winner (REG-S0422).
- Top menu buttons on wide screens are at least 44 px high (part of REG-S0554, REG-S0556, REG-S0908).
- `docs/STATE.md` and `KNOWLEDGE.md` state the payment switch as written in `pages/wrangler.toml` (AUD-BNG-02).

## 1.9.9 (24 Dec 2026) - The "what do you hold about me" answer, the list-already-deleted message and the page-generator sources say that details of winners are kept 365 days.
- The report PDF, the report e-mails and the report-link message say that details of winners are kept 365 days.
- Every page, help, brochure and AI text that says participant details are deleted within 24 hours now states that winners' details are kept 365 days.
- After the audit: the join screens and Terms 3.1 to 3.3 also cover e-mail ID games, joining by mobile number, and winners' details kept 365 days. `TERMS_VERSION` is not changed.
- Terms match what Bingo keeps (deploy condition)

Not deployed. No switch, price, payment or server change.

- Terms 4.1: the "who-played record, 365 days" row is removed. Bingo keeps no such record after the 24-hour deletion (audit of PR 43, M1).
- Terms 3.2: "Taking part with an ID asks for no mobile number and no e-mail address." The old line said none was taken or kept, but the server still accepts them from a non-standard client. The consent version is not changed.
- Tests: the webhook "authorized shows confirming" test, removed with the old checkout tests in WO-23, is back in `cancel.test.ts`.
- Page footers 1.9.9 and phone cache `cb-game-v51`.

## Unreleased (PR 48, audit fixes)

Merge 385ccae9, audited head 8c45cebd. Not deployed.

- WO-23: Bingo's own Razorpay checkout and the old pay routes are removed; payment goes only through the console. The old pay pages redirect to the console and the old order routes answer 410. `PAY_VIA_CONSOLE` is not changed.
- Mails, pages and AI texts no longer say that credit held by this game can be spent on another game; they say it cannot and where to ask. No record is changed.
- "Copy payment link" and its 7-day text are removed. An old e-mailed pay link now opens its own game in the console.

## 1.9.8 (24 Dec 2026) - The console connection is copied again from the master console

Change: work order WO-31 (owner answer A on D-23), branch `fix/decision-bridge-revendor-2026-12-23`. Not deployed. No switch is changed.
Points: REG-S0920, REG-S0967, REG-S1019, REG-S1158.

- `apps/edge/src/console-bridge/` and the contract kit are copied byte for byte from corporate-console `d3c70adf6ec4` with its `tools/vendor-bridge.mjs` (bridge build 3). No copied file is edited here.
- Pay gate: `/api/console/payable` and `/api/console/paid` answer only while `PAY_VIA_CONSOLE` is exactly "1"; otherwise 404 (before: payable answered with no item and paid refused with 409).
- Erase step: Host and Co-host rows are erased by the bridge's `eraseRoles`. A failure no longer waits for the 365-day erasure: it leaves a mark (game id and time) that each tick retries. The participants' data is deleted either way.
- Role invitations are still not offered for Bingo (the role route does not exist; capabilities say roles=false).
- New guard: `apps/edge/test/wo31-bridge-revendor.test.ts`. Saved game files move to `cb-game-v50` because the page footers changed.

## 1.9.7 (24 Dec 2026) - The report page shows the game's own time, not IST

Change: work order WO-15 (owner answer A on D-21), a gap left by 1.9.5, branch `fix/decision-bingo-us-clean-2026-12-23`. Not deployed. Nothing is switched on or off.
Points: REG-S0910, REG-S1150.

**What changed for you**
- The report page (`report.js`) showed the deletion time in India time, labelled "IST", for every game. It now uses the game's own time zone (for example "Oct 21, 4:30 PM EDT"). An India game, or one with no zone saved, reads as before.
- Not changed: the report PDF and the e-mails still state the end of the 365th day in IST (that is the rule's own clock), the old pay pages (payment code) and the shared pack screens.

**For the next developer**
- New guard: `apps/web/test/us-clean-report-1-9-7.test.ts`. Saved game files move to `cb-game-v49`.

## 1.9.6 (24 Dec 2026) - The game report has no row for any participant

Change: work order WO-14b (owner answer A on the question raised in the audit of PR 43: the report has no per-participant rows), branch `fix/bingo-report-no-participant-rows-2026-12-24`. Not deployed. Nothing is switched on or off.
Points: REG-S0396 fixed. REG-S1460 (the 365-day game log) analysed only: removing it needs a schema and data decision, so it is left for the owner (no change).

**What changed for you**
- The report PDF (`apps/edge/src/report-layout.ts`, rebuilt `apps/web/public/reportgen.js`): the section "Everyone, with name and mobile number" is gone; the invite tree shows card seats, roles and who admitted whom, never a name or a mobile number; winners in the prize tables, the ranking and the lucky draw are shown by card seat (the winners record holds the seat only), with the call, the time, the role, "Agreed by" and "Prize given". The statistics, the timeline, the prizes and the deletion dates stay. Where the report states a timer it now says "auto-deleted"; sentences that said the report holds the names and mobile numbers are cut; the later sections are numbered 6 and 7.
- The report data (`apps/edge/src/lifecycle.ts`): the working copy made for the report no longer opens or stores any participant's name or mobile number, and a winner's name and number are no longer looked up for it. A working copy made before 1.9.6 is served without its name and phone fields.
- The report e-mail: the list of contents no longer ends with "the name and mobile number of every participant"; "deleted" became "auto-deleted"; the line about winners now says the report shows whether the prize was handed over. Still a link only, no attachment, 3 minutes after the end, link open 19 hours. The report page (`report.js`) and the closed-link message say "auto-deleted". The AI helper's note no longer says the report holds every participant's name and number.
- Audit of PR 44 (MJ1, MD1, MN1, MN2, MN3, MN6): the console's "The game has begun" note now says a link to the report is e-mailed and no longer promises "every name and mobile number"; the AI-helper note says "the report link"; the report mail says "every prize and the card that won it" and "the report cannot be made after that" (no "only copy"); the report's "Sent to you" box says what the PDF holds and that it has no participant's name or mobile number; the people parts say the data is not in them; the AI hint, `docs/AI_WORK_PROMPT_ORGANIZER.md` and `docs/AI_LINK.md` no longer say the report holds every name and number; the winners and ranking tables are wider, so headings and the "Prize given" date are no longer cut.
- Invite tree (owner ruling A on audit MD2): kept, one line per card seat number, with role, who admitted the person and "(removed)", never a name or a mobile number. Terms 3.4 ("no row for any individual participant") is the owner's wording and is not touched here.
- Not changed: the retention lines inside the report and the mail (the hand-over name and mobile number a winner confirms stay in the prize record for 365 days, as before), Terms 3.4 (it already says the report "has no row for any individual participant"), the game log, the schema, any data, `CLAIM_HOLD`, `PAY_VIA_CONSOLE`, `ID_ONLY`, `TEST_MODE`, `SEND_ENABLED`, prices, payment code.

**For the next developer**
- New guard: `apps/edge/test/report-no-rows.test.ts` (0 pass 6 fail on 1.9.4, 6 pass on 1.9.6; the sixth test reads the console, report, AI and doc texts for a promise of names or numbers in the report or "the only copy"). `privacy.test.ts` also checks the winners' data sent to the report page, the stored working copy and the closed-link message. Moved on purpose: `privacy.test.ts` (the report has no names, no numbers, no "joined as"; the big game's tree has every seat), `people.test.ts` (the tree by seat), `report-logo.test.ts` (no foreign number is printed), both `bingo-1-8-3.test.ts`.
- Version 1.9.6 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `site-shell.gen.ts` and the version line of every page footer (date unchanged, 24 Dec 2026). Saved game files move to `cb-game-v48` (`zsw.js` and `autoupdate.js` together), because `report.js`, `reportgen.js`, `zc.js` and the footers changed. Built on 1.9.5 (WO-15, PR 45), merged from master `d41f7931f0`.

## 1.9.5 (24 Dec 2026) - Bingo outside India: US$ and no Diwali in the console, the AI helper and the partner page; brochure.pdf rebuilt

Change: work order WO-15 (owner answer A on D-21 of 23 Dec 2026: Razorpay international is the only foreign gateway, and Bingo's US pages are cleaned), branch `fix/decision-bingo-us-clean-2026-12-24`. Not deployed. Nothing is switched on or off.
Points: REG-S0910 and REG-S1150 (console, AI helper, partner page, brochure). Checked, already true, not changed: the footer version (it follows `version.json` through `releases.json` since 1.8.0; the live 1.4.0 was an old deployment) and the console times (the organizer's own time zone, saved with the game). Left for the owner: replacement US examples (the words), the AI manual's "default Asia/Kolkata" (the server's default zone for a game sent without one), the partner page's 20% repeat line, and a real US$ payment (never made here).

**What changed for you**
- Console: outside India the free game reads "US$ 0" (the step 2 chip and note, Publish, Pay and the demo message), the occasion list has no "Diwali party", and the gift card hint has no rupee example. A credit from a US$ payment is shown in US$, not as rupees. A console in India time shows exactly what it showed before.
- AI helper: in a US (or any other non-India) time zone the guided path lists the sizes and reads the game back in US$ only, and offers no Diwali occasion; a link that still says Diwali reads as the plain corporate event there. India time is unchanged. The AI manual's examples use a US Eastern time (`2026-10-20T16:00:00-04:00`, `America/New_York`) and the game code TEAM-EVENT-2026 instead of DIWALI-2026; the occasion question no longer gives a Diwali party as an example. The manual's size line (rupees and US$, for organizers everywhere) is not changed.
- Partner page: a visitor outside India (the same rule as the price cups: their own choice, else the IP) sees the earnings table, the top figure, the calculator, the example and "0 to join" in US$ only; India still sees rupees and US$ side by side. On the partner's own page a commission shows the currency of its sale, and US$ earnings are added up from the rows (the server's totals count rupee sales only).
- Brochure: `brochure.pdf` is rebuilt from `apps/web/tools/brochure-print.html` (`node tools/make-brochure.mjs`, headless Chrome on the builder's laptop). It now carries the owner's refund sentence instead of "Refunds are not given". It shows US$ and rupees side by side, as its test requires.
- Not changed: payment code, prices, the seller name, `RAZORPAY_INTERNATIONAL`, `PAY_VIA_CONSOLE`, `CLAIM_HOLD`, `TEST_MODE`, `DEMO_GAME`, `SEND_ENABLED`, `ID_ONLY`, `TERMS_VERSION`, the server's default time zone, the old pay pages (`pay.js`, `paykit.js`, `paylink.js`), and the shared new organizer screens (`pack/zc-flow.js`, edited only in the console repo).

**For the next developer**
- New guard: `apps/web/test/us-clean-1-9-5.test.ts` (console in New York and in India, the AI path in US Eastern and India time, the AI manual, the partner page outside and inside India and the partner's own page, the brochure text). Moved on purpose: `apps/web/test/price-table.test.ts` (the partner example amounts sit in spans `ex-cup`, `ex-first`, `ex-repeat`).
- Version 1.9.5 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `site-shell.gen.ts` and the version line of every page footer. Saved game files move to `cb-game-v47` (`zsw.js` and `autoupdate.js` together), because `zc.js` and the footers changed.

## 1.9.4 (24 Dec 2026) - Joining by the ID only, the owner's retention table and "auto-deleted"

Change: work order WO-14 (owner answers A on D-02, D-09, D-15 and D-25 of 23 Dec 2026), branch `fix/decision-bingo-privacy-2026-12-23`. Not deployed. Nothing is switched on or off.
Points: AUD-BNG-03 (write counters deleted), REG-S0424 (ID only), REG-S0466 (retention table), REG-S0434 and REG-S0442 ("auto-deleted", no erase word) fixed. REG-S0426 (report mail): the code already sends a link 3 minutes after the end and is not changed; the Terms promise (3.4, still "e-mailed ... within 3 hours", "Organizer and the Hosts", bounce retries) waits for the owner's words, with a draft in the pull request.

**What changed for you**
- Joining (D-25): a game made without saying how people get in now asks for the ID only (the console already did). With ID-only joining (`ID_ONLY`, off live) a person whose ID is not on the list types the ID and a location, never a name; a name sent anyway is not kept. The join screen says "No name, mobile number or e-mail address is needed."
- Retention (D-15): Terms 4.1 follows the owner's table: participants 24 hours, the winners' record and the who-played record 365 days, payer details and invoices as the law requires ("Billing records are kept as the law requires."). Terms 3.2, the guide, the join screens, the console's ID note, the people-list message and the game mails say "auto-deleted" for the 24-hour timer. No page, script or mail says erase.
- Clean-up (AUD-BNG-03): the per-network write counters (`kv wlim/`) are network-address hashes; the daily sweep now deletes them after 2 days like the others (before, nothing deleted them). `docs/RETENTION.md` lists them.
- Not changed: the report PDF text (`report-layout.ts` and the built `reportgen.js`, which still say "permanently deleted"), the recorded consent texts (owner: they stay), the payment and invoice lines ("Billing data is kept for audit and tax reasons."), `PAY_VIA_CONSOLE`, `CLAIM_HOLD`, `TEST_MODE`, `DEMO_GAME`, `SEND_ENABLED`, `RAZORPAY_INTERNATIONAL`, `ID_ONLY`, prices, payment code, `TERMS_VERSION`, the legal links.

**For the next developer**
- New guard: `apps/edge/test/privacy-wo14.test.ts`. Moved on purpose: `id-only.test.ts` (no name), `cancel.test.ts` ("auto-deleted on"), `consent.test.ts` (its joins say `verify: "mobile"`), `console-voice.test.ts` and `id-invite-pages.test.ts` (the ID note), both `bingo-1-8-3.test.ts`. `with-terms.ts` says `verify: "mobile"` for older tests that create a game without it, as Housie 1.17.20 does.
- Version 1.9.4 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `site-shell.gen.ts` and the version line of every page footer. Saved game files move to `cb-game-v46` (`zsw.js` and `autoupdate.js` together), because `z.js`, `zc.js`, `guide.js` and the footers changed.

## 1.9.3 (23 Dec 2026) - The owner's one refund sentence and only "Free up to 10 people"

Change: work order WO-12 (owner answers A on D-05, D-06, D-07, D-12 and D-16 of 23 Dec 2026; D-16 items are left as owner questions), branch `fix/decision-bingo-copy-legal-2026-12-23`. Not deployed. Nothing is switched on or off.
Points: REG-S0361, REG-S0499, REG-S1740, P1-REFUND-8, P1-REFUND-ONE (refund sentence); REG-S1000 (free wording). Checked, already true, not changed: REG-S0372 (rehearsals), REG-S0941 and REG-S1142 (prices and banner), REG-S1456 (we/our/us). Left for the owner: REG-S0444, REG-S0455, REG-S1355 (wording pass), REG-S0431 and P1-CONTACT (sender address), REG-S1360 (footer without the mobile: not built, because it would write the phone number into new lines). Waiting for the one legal document at home /terms (WO-06): REG-S0494, REG-S0907, REG-S0912.

**What changed for you**
- Refund: every place that says what happens to the money now uses the owner's sentence, word for word, after the cancel rule: "A paid game can be cancelled until its start time. A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full." That is the Terms (2.3, now headed "Credit"), the home page, the guide, the Trust page, the partner terms, the console (cancel, credit, help and questions), the e-mails, the AI texts and page 2 of the invoice. "Refunds are not given" and "instead of a refund" are gone. The recorded consent sentence K3 is not changed (owner answer A: consent sentences stay as they are for now).
- Free wording: Terms 2.1 says only "Free up to 10 people." (the old "up to 3 such games in 24 hours" is gone). In the console the button and the help say "Free up to 10 people", not "demo game". Rehearsals stay three, for up to 20 people, only after payment.
- Audit of PR 41: the 1.9.2 title now says "during the claim pause" (before the pause starts, the console still works the win out from the public numbers), and the report download during the pause has its own test.
- Not changed: prices (already the 3 December table, cups 100/250/500 and "See all sizes", no festive banner), payment code, `PAY_VIA_CONSOLE`, `CLAIM_HOLD`, `TEST_MODE`, `DEMO_GAME`, `SEND_ENABLED`, `RAZORPAY_INTERNATIONAL`, `MAIL_FROM`, `TERMS_VERSION`, the consent texts, the legal links, the seller name. `brochure.pdf` is not rebuilt (its source `apps/web/tools/brochure-print.html` has the new sentence; the PDF is rebuilt in WO-15).

**For the next developer**
- The sentence lives in `apps/edge/src/console-words.ts` (`MONEYPENNY_CREDIT_LINE`) and `apps/edge/src/credit.ts` (`NO_REFUND_LINE`); the static pages, `zc.js`, `pay.js`, `site.js`, the AI texts, `packages/billing` and the page builders (`apps/web/tools/make_site.py`, `tools/make-legal-pages.mjs`) carry the same words. `trust.html` follows `ai-facts.ts` and `site-shell.gen.ts` (same output as `bun run tools/make-trust.ts`).
- New guard: `apps/web/test/wo12-copy-legal-1-9-3.test.ts`. Extended: `apps/web/test/claim-hold-not-won-1-9-2.test.ts` (report download during and after the pause). Pins moved on purpose: `pages.test.ts`, `cancel.test.ts`, `credit.test.ts`, `console-only-1-8-2.test.ts`, `billing.test.ts`, `terms.test.ts`, both `bingo-1-8-3.test.ts`.
- Version 1.9.3 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `site-shell.gen.ts` and the version line of every page footer. Saved game files move to `cb-game-v45` (`zsw.js` and `autoupdate.js` together), because `zc.js` and the footers changed.

## 1.9.2 (23 Dec 2026) - During the claim pause, a claim being checked is not shown as won

Change: owner decision D-13 of 23 Dec 2026 (answer A), prepare only: points P1-BINGO-CLAIM and REG-S1697 (branch `fix/decision-claimhold-readers-2026-12-23-bingo`). Not deployed. Nothing is switched on or off.

**What changed for you**
- Organizers: while a claim is being checked (the game waits for everyone), a win the phones have not confirmed yet says "Being confirmed by the phones" in the console, the same words a lucky draw already uses. It is not in "Ranking: top winners", not counted in "prizes won so far" and not in the report download until the phones confirm it or the check is over. After that, the console shows it exactly as before.
- The big screen already showed only wins the phones have confirmed; checked again, not changed.
- Already true, checked again: the big screen (`big.js`, line 24) and the console (`zc.js`, line 1297) pass the stored claim holds to the call times since 1.8.6; not changed.
- No price, payment, refund wording, Terms, seller name, `CLAIM_HOLD`, `PAY_VIA_CONSOLE`, `TEST_MODE` or other switch is changed. What the server records is unchanged.

**For the next developer**
- `apps/web/public/zc.js`: after the console works out the wins from the public numbers, a win gets `checking: true` while `ZG.claimHoldNow(cf, now)` is true and the published results do not have it yet. The ranking, the "prizes won so far" count, the rewards rows and the report download read that mark.
- New guard: `apps/web/test/claim-hold-not-won-1-9-2.test.ts` (console during and after a hold; big screen during a hold).
- Version 1.9.2 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `apps/edge/src/site-shell.gen.ts` and the version line of every page footer (only the version line). The saved game files move to `cb-game-v44` (`zsw.js` and `autoupdate.js` together), because `zc.js` and the footers changed. Pins in `apps/web/test/bingo-1-8-3.test.ts` and `apps/edge/test/bingo-1-8-3.test.ts` moved to 1.9.2 on purpose.

## 1.9.1 (23 Dec 2026) - No tick-box confirmations: the help never asks anyone to tick an agreement

Change: owner decision of 23 Dec 2026 (answer A): the owner rule "No tick boxes or agree buttons anywhere; only a Terms link" covers the confirmation boxes in the console and the join flow (branch `feat/no-tickbox-confirmations-2026-12-23-bingo`). Not deployed.

**What changed for you**
- Organizers and participants: when a button is greyed out, the line under it no longer says "tick the agreement". There are no agreement boxes left (the Terms are a link, and going ahead is the agreement), and a tick box that is a choice (a prize, "Prize given") is never listed as still needed.
- Organizers: the help for cancelling says "Press the confirm button at each step." (the tick box at the 2nd confirmation went in 1.8.13).
- Old help entries for "Please tick the box to continue", "Please tick the box to join", "Please tap Allow to agree" and "Please agree to join Refer & earn" are gone; the server has not sent them since 1.5.2.
- Already true, checked again: the console and join flow have no confirmation tick box; the three cancel confirmations are plain buttons; the Co-host step is one "Start as Co-host" button; the Help Desk step is one "Allow" button.
- No price, payment, payment consent (K3), refund wording, Terms, seller name, `PAY_VIA_CONSOLE`, `TEST_MODE` or switch is changed. What the server records (consent version, points, wording hash) is unchanged.

**For the next developer**
- `apps/web/public/guide.js`: `needs()` skips tick boxes; the "tick the agreement" hint and the old message keys are removed. `apps/web/public/google.js`: a comment only.
- New guard: `apps/web/test/no-tickbox-confirmations.test.ts` reads every product script and page under `apps/web/public` (not `vendor/`) for confirmation tick boxes and agree wording. Its allow-list: the payment consent K3 (for good) and the K1, K2 and K4 record sentences in `consent.js`, which are not shown on screen and must equal `apps/edge/src/consent-text.json` (owner decision OD-TB-1 in the pull request).
- Version 1.9.1 in `version.json`, both `package.json` files, `apps/edge/src/releases.json`, `KNOWLEDGE.md`, `apps/edge/src/site-shell.gen.ts` and every page footer; pins in `apps/web/test/bingo-1-8-3.test.ts` and `apps/edge/test/bingo-1-8-3.test.ts` moved to 1.9.1 on purpose. The saved game files move to `cb-game-v43` (`zsw.js` and `autoupdate.js` together), because `guide.js` and the `offline.html` footer, both in the saved set, changed; the pin in `apps/web/test/bingo-1-8-3.test.ts` follows.

## 1.9.0 (23 Dec 2026) - Quick start, prize planner, a day already filled, your e-mail already at Publish

Change: owner UX decisions OD-1, OD-3, OD-4 and OD-6, option A accepted on 23 Dec 2026 (branch `feat/ux-od-2026-12-23-bingo`). Owner rules G1, G2, R1 to R6. Not deployed.

**What changed for you**
- Organizers, new screens (`/zc.html?flow=new`): a new game now opens on a **Quick start** with three questions only: cards for each participant (Bingo has one card, already chosen), your total budget for the prizes, and how many participants (a list of sizes, the smallest already chosen). Press "Fill every step for you" and the system saves every step (Team party, three days ahead at 4 pm, your people only, prizes split from your budget, no company name or message breaks) and opens **Check and publish**. Every step can still be opened and changed before you publish. "Step by step (customized)" keeps today's five steps. (OD-1)
- Organizers, new screens, step 3: the **prize planner** from Corporate Housie. Type your budget, choose 3, 4, 6 or 8 prizes, and the system splits the budget across Bingo's own prizes (the harder the pattern, the bigger the share; Blackout gets the most). Each prize is picked from a list (Gift voucher, Gift hamper, Smartphone and more, or Other with your own words). "Manual" is today's tick list, started from the plan. The plan is saved as the same prize lines as before, for example "Gift voucher (worth up to ₹1,500)", so older games load as they are. (OD-4)
- Organizers, new screens: a new game starts with a day three days ahead at 4 pm, in your device's time zone. Change it if you need to. A game you already saved keeps its own day. (OD-3)
- Organizers, new and previous screens: the e-mail box at Publish now starts with the e-mail you signed in with (also after opening the game from the console). An e-mail already in the box is never replaced. The mobile number stays typed. (OD-6)
- No price, payment, Terms, consent wording, seller name or switch is changed. The previous screens stay the default for Bingo (`DEFAULT_NEW = false` in `apps/web/public/zc-mode.js`); making the new screens the default is the owner's decision.

**For the next developer**
- Everything new for the new screens is in `apps/web/public/zc-flow-quick.js`, loaded right after `pack/zc-flow.js` on `/zc.html`. It replaces the drawing of step 1 (while no game exists), step 3 and step 5 through `window.ZFLOW.registry`; the shared pack file is not edited. Pure rules: `window.ZBQUICK` (`SPLITS`, `plan`, `usualStart`, `num`).
- `apps/web/public/zc.js`: the whoami answer's `email` fills `S.contact.email` when it is empty.
- Saved game files move to `cb-game-v42` (`zsw.js` and `autoupdate.js` together), because `zc.html` and `zc.js` changed.
- Tests: `apps/web/test/ux-od-1-9-0.test.ts` (new). Changed pins: `apps/web/test/bingo-1-8-3.test.ts` and `apps/edge/test/bingo-1-8-3.test.ts` (1.9.0, v42), `apps/web/test/bingo-1-8-4.test.ts` (the version may now be 1.9.x).

## 1.8.13 (23 Dec 2026) - Audit fixes: no tick box when cancelling, Notify me switched off, 21st/22nd/23rd, the knowledge file in the root

Change: audit fails of 23 Dec 2026 (branch `fix/audit-fails-2026-12-23-bingo`). Points fixed: REG-S0408, REG-S0561, REG-S0564, REG-S0509. Not deployed.

**What changed for you**
- Organizers: cancelling a game still takes three confirmations, but the 2nd one is now a plain Submit button. The "Tick to confirm" box is gone (owner rule B83: no tick boxes, no Accept button). (REG-S0408)
- Everyone: the "Notify me" button is built but switched off (CL-BINGO-10). No button is shown and the browser never asks for permission. Turning it on is one line, `NOTIFY_ME_ON` in `apps/web/public/pwa.js`, and needs the owner's go. (REG-S0561)
- Everyone: ordinals are right everywhere: 11th, 12th, 13th, but 21st, 22nd, 23rd (not "21th"). This covers the phone, the big screen, the console prize list and line labels, the game log, the server's prize line labels and the served game script. The console prize list no longer stops at "10th". (REG-S0509)
- No price, payment, Terms, consent wording, seller name or switch is changed.

**For the team**
- `KNOWLEDGE.md` moved from `docs/` to the repository root (one file, no copy); `apps/edge/test/version.test.ts` reads it there and fails if a copy comes back under `docs/`. The 11 open pull requests are triaged in it. (REG-S0564)
- The saved copy of the game files moves to `cb-game-v41` (`zsw.js` and `autoupdate.js` together, and the pinning test), because `z.js`, `zc.js`, `big.js`, `zgame.js` and `pwa.js` changed.
- `zgame.js` was rebuilt from source with bun 1.3.14; the only difference from the committed file is the ordinal rule (`rankName` in `packages/beacon/src/game.ts`).
- New tests: `apps/web/test/ordinals-e3.test.ts`, `apps/web/test/no-tick-cancel-b83.test.ts`, a new case in `apps/web/test/pwa.test.ts`; the cancel click-through in `apps/web/test/pages.test.ts` and the sim2 UI scenarios no longer tick a box.
- Version 1.8.13 (23 Dec 2026). Not deployed.

## 1.8.12 (13 Dec 2026) - Each network has its own daily allowance for claims, votes, game-over reports and the funnel beacon

**What changed for you**
- Players: no change to the screen.
- Organizers: no change to settings, prizes or payments.
- Security (route review D2, 12 Dec 2026): the claim, vote and game-over writes and the first-party funnel beacon had only the shared daily write budget, so one script could use it up and block joins. Each network now has its own daily allowance for each of these, counted with the same key as the join limit. A network over its allowance gets the calm busy answer (HTTP 429, code busy), or the empty 204 for the funnel beacon. Base allowances a day: claims 2000, vote 300, over 300, funnel 1000; a paid game raises the claims floor to pack x 30 and the vote floor to pack x 60 and the over floor to pack x 3.
- Why these numbers: a phone sends claims in batches of up to 7 and only when a pattern is won; a vote is a few per phone a round; over is once per phone; funnel events are a few per visit.
- Known gap, not changed here: the join limit keys the exact address text (no IPv6 /64 cut in this codebase yet). Flagged for the next release.
- A request is charged only when it changed something: a claim only when it stored a new claim, a vote or an over only when counted (not a repeat, not before the game ended), a funnel event only when it is valid while the funnel is on. Junk and repeats never use an office's allowance.
- Charge by rows: a POST is charged by the number of claims it stores (up to 7 per POST), in one atomic statement.
- A claim refused by the shared daily write budget (503) counts only the rows stored before the refusal: those rows are charged, and the refused rows are not.
- The cap is soft: the read happens before the store and the charge after it, so concurrent posts from one network can each pass the read before a charge lands; the overshoot is bounded by the concurrent posts. The charge itself is atomic, so no charge is lost.
- Since 1.8.7 a claim is checked against the public call log before it is kept (see 1.8.7 below).
- Sizing of the claims floor: pack x 45 (pack seats x 9 patterns x 5 rounds). Basis: one ticket per seat (the default tickets = 1); a multi-ticket seat would need pack x 45 x tickets (follow-up, not in this release). Not measured against real volume.
- Follow-up (not in this release): Lucky Draw is live at a claims floor of pack x 30; not changed here.
- Sizing of the vote floor: pack x 60 for a paid pack (flat: covers up to 30 lines over 5 rounds; the default prize set is 10 lines, about ceil(lines/3) POSTs per phone per round). Free games keep the base 300 a day. Not measured against real volume; the shared budget is the backstop.
- Accepted, documented: bogey and wrong-code check-in are not capped and spend the shared budget as before (each is bounded per ticket by the route). The late-claim path (noteLateClaim) is not charged and was not capped before D2. A vote is charged once per POST, not per counted vote.
- The wlim/ rows sit outside the usage table and are never purged (one row per network, route and day).
- Not done and documented: the wlim rows (one per network, route and day) are not purged (a few rows a day); a per-device sub-limit; a test for the vote route (its body format is not exercised here).
- The service worker cache moves to cb-game-v40 (zsw.js and autoupdate.js together, and the pinning test) because offline.html, which is in the pre-save list, changed its footer.
- New test `apps/edge/test/write-caps-d2.test.ts` (the office floor, no count on a refusal, the day rollover, fail-open, the real claims and over routes).
- The master console bridge (/api/console/) is deliberately NOT capped: its calls come server to server and are authenticated by their own key.
- The 1.8.11 tolerance for old cached scripts (a claim with no device key, accepted until 13 Dec 2026 06:00 UTC) is NOT removed in this release. Its constant TOLERATE_NO_DEVICE_UNTIL_MS ends it by itself at that instant; the code removal and its test fixes come in a separate 1.8.13 release, after this one is deployed.
- Version 1.8.12 (13 Dec 2026). Deployed to live: live version.json reads 1.8.12 at commit 2c7bb228ae140c8e0b6fd0397b33ed29e1836aa6 (read on 14 Dec 2026).

## 1.8.11 (13 Dec 2026) - A claim counts only from the phone that holds the card.

**What changed for you**
- Claims need the card's own device; phones running an old script that sends no device are accepted until 13 Dec 2026 06:00 UTC, logged; after that they are refused (removal in 1.8.12).
- The phone sends its device with each claim, as it already did for votes and for "over".
- Tolerance for old cached copies (owner decision DEC-P05-019): a phone that sends no device (an old cached copy of the game script, which lives up to 4 hours) is accepted and counted in the server log until 13 Dec 2026 06:00 UTC (`TOLERATE_NO_DEVICE_UNTIL_MS` in `apps/edge/src/worker.ts`); after that it is refused. An empty, null, malformed or wrong device is always refused. **Remove the tolerance in 1.8.12.**
- The saved copy of the game files is renewed (cb-game-v39), in the service worker and the autoupdate script together.
- No price, payment or Terms change.

**For the team**
- The release check (`zgame-source` job in `.github/workflows/tests.yml`) rebuilds `zgame.js` from source and fails unless the only difference from the committed served file is the claim device.
- Tests: `apps/edge/test/claims-device-1-8-11.test.ts` (own phone accepted, other phone refused, malformed device refused, no device tolerated, stranger refused). The claim-hold tests send no device (the old-script path).

## 1.8.10 (12 Dec 2026) - Terms version 2026-12-12 (Housie 2.3 wording); not deployed until the audits pass
- Terms version bumped to 2026-12-12 in terms.html and brand.ts. 2026-12-05 is kept in PREVIOUS_TERMS_VERSIONS, so consents already given stay valid.
- The billing test pins the full Housie 2.3 sentence (packages/billing/test/billing.test.ts).
- Version 1.8.10 in version.json, package.json, apps/edge/package.json, releases.json and every footer. KNOWLEDGE header updated.
- Generators (make-legal-pages.mjs, make_site.py, legal frag files) are NOT fixed in this release: follow-up listed in ops-register.

## 1.8.9 (12 Dec 2026) - One cancel sentence everywhere: the Housie 2.3 wording

**What changed for you**
- Every place that says what happens to a paid game when it is cancelled now uses the one sentence the Housie 2.3 terms use: A paid game can be cancelled until its start time. It then stays with the Organizer as Moneypenny Credits for a new game of the same kind, in the same currency, within the same 365 days from the date of payment. Unused Moneypenny Credits lapse at the end of day 365, and an e-mail is sent before it lapses.
- The sentence is on the home page, the guide, the Terms, the trust page, the brochure print page, the pay and console screens, the AI texts, the cancel e-mail and the invoice (after "Refunds are not given.").
- Not changed in this release: the checkout consent sentence (K3), the Terms version date (2026-12-05), the credit e-mails that quote an amount and a date, and the history in older release notes. Those need a separate owner decision.
- The version number is 1.8.9 everywhere (version.json, package.json, apps/edge/package.json, releases.json, this CHANGELOG, docs/KNOWLEDGE.md, and the page footers).

## 1.8.8 (11 Dec 2026) - Checkout shows the agreed words, and the proof matches them.

**What changed for you**
- The payment step shows the approved sentence word for word: I agree to the Terms and the Refund Policy. I understand there is no refund except as the Terms say; my payment stays as credit.
- The record kept for that tick is the proof of exactly that sentence, so what was shown and what was kept always match.
- The Terms section on credit says the payment stays as credit, the same as the checkout.
- Section 2.3 of the Terms ("Credit instead of a refund"; it points to section 8.2 for stopped games): the line on credit was changed to say "the payment stays as credit" (11 Dec 2026, owner decision made 22:49 IST). The Terms version stays `2026-12-05`, unchanged, so existing users are not blocked.
- K3 payment box, Terms row (`tools/legal/terms.frag.html` line 50): the row changed from "there is no refund; my payment stays as credit" to "there is no refund except as the Terms say; my payment stays as credit" (the approved sentence, decided 11 Dec 2026 by the coordinator under the owner-delegated release decision; the wording was made in commits `e9dc133` and `544171a`, which shipped in this 1.8.8 release). The Terms version stays `2026-12-05`, unchanged, so existing users are not blocked.
- The version checks now read the version from one place (version.json).
- Live base (checked 11 Dec 2026): `https://corporate-bingo.pages.dev/version.json` reports version 1.8.7 at commit `ba86860`, which is an ancestor of this branch. The 1.8.6 and 1.8.7 commits on this branch are live but are not yet on `master`; this release adds only the 1.8.8 commits on top of them.
- Source: this release branch. Deploy as 1.8.8 needs the owner's approval.
- No player-visible change in this part: the claim pause stays on, as already live in 1.8.6 and 1.8.7. `CLAIM_HOLD="1"` (`pages/wrangler.toml` line 30) is kept, not switched on or off. Rulings it rests on: owner order of 1 Nov 2026 (`apps/edge/src/claimhold.ts` header) and the owner rule approved 4 and 7 Dec (the 1.8.6 entry below). Roll back = `CLAIM_HOLD="0"`.
- Test only: `apps/web/test/bingo-1-8-3.test.ts` lines 31-33, 36-37 and 49-50 now expect `cb-game-v38`, the name `zsw.js` and `autoupdate.js` ship (1.8.8, commit 3685eb2). The version pin in `apps/web/test/bingo-1-8-3.test.ts` (lines 54-61) and in `apps/edge/test/bingo-1-8-3.test.ts` (lines 85-93) is strict again: it writes out `1.8.8`, date `2026-12-11` and `releasedAtIST` `2026-12-11T12:00:00+05:30` from `version.json`, not a check that files agree with each other. Commit-message mismatch: the commit message of 0314041 lists web lines 29-33 and 47-50 as changed in this commit, but its diff only changes the web pin at lines 55-61; those expectations came from earlier commits e494b20 and 82d7812.
- Test seam (`setClaimCheckForTests` in `apps/edge/src/claim-check.ts`) is test-only; checked 12 Dec 2026. Nothing in production code calls it: the only callers are five test files (`apps/edge/test/claim-hold.test.ts`, `apps/edge/test/usecases.test.ts`, `apps/edge/test/worker.test.ts`, `apps/web/test/claim-hold-readers-1-8-6.test.ts`, `packages/beacon/test/phone-runtime.test.ts`). No request, header or environment variable can set it, because the override is only assigned by that setter. `CLAIM_HOLD` stays `"1"` in `pages/wrangler.toml` line 30, so the real claim check runs in production.

## 1.8.7 (11 Dec 2026) - Claims are checked before they can pause the game.

**What changed for you**
- A claim is checked against the public call log before it is kept. A claim that does not match is not kept and cannot pause the game.
- The check uses the public drand rounds and caches them. If they cannot be had, the phone is asked to try again and keeps its claim.
- Source: commit 72e6c9d (audited, CI green). Deploy as 1.8.7 needs the owner's approval.

## 1.8.6 (8 Dec 2026) - The game waits while a claim is checked.

**What changed for you**
- The claim pause is on (`CLAIM_HOLD="1"` in `pages/wrangler.toml`; owner rule, approved 4 and 7 Dec): at most 60 seconds, then the game goes on for everyone.
- The big screen (`big.js`) and the Organizer console (`zc.js`) now read the same stored holds as the phones; a claim check is not shown as an Organizer pause.
- Every claim hold is kept for the whole game, so numbers already called never change. One game takes at most 500 holds; after that no new hold starts.
- The game log lists only the organizer's own pauses, not claim checks.
- The rebuilt phone file (`zgame.js`) also picks up source released earlier that the old file lacked: the optional `winnerCap` setting from 1.6.0 (API only, no screen offers it) and one ID error line. The server already applies both.
- The claim pause works in games of up to 500 people (claims are stored only up to that size).
- No price or payment change.
- The saved copy of the game files is renewed (`cb-game-v37`).
- The page footers show the current version (they still said 1.8.4); two stale tests and the version pin follow.
- Roll back: previous Pages deployment, or `CLAIM_HOLD="0"`.

## 1.8.5 (7 Dec 2026) - Small fixes from the full test.

**Live status (added 7 Dec 2026, docs only):** LIVE on 7 Dec 2026. Cloudflare Pages deploy `71da1007-19e0-4c67-ac5b-55afd6bae724`, rollback `1ef0bca5-6015-4de7-ab39-f06b912b7a94` (1.8.4). Live `/version.json` reads 1.8.5, commit `c110135e8993` (PR #24, merge `eccaca2`). Two independent PASS audits plus a replica re-test PASS. Known: the live `version.json` field `releasedAtIST` still holds the placeholder `2026-12-06T20:00:00+05:30` (a code-side stamp, not changed here; gate G12).

**What changed for you**
- The Fairness page (`/fair`) now carries the same security headers as the other pages (it had none): `pages/build.mjs`.
- The size list the AI assistant reads says US$ instead of USD: `apps/edge/src/ai-link.ts` (text only; the price code is unchanged).
- The retention table on the legal pages has fixed columns and wraps long words, so a 360 px phone no longer scrolls sideways: `apps/web/public/site.css` (the UAT report named `document.css`, but no page links that file, so the replica showed the first attempt there did nothing; moved).
- Country code A1 (unknown): already gives INR in Bingo (`payfirst.ts` accepts exactly two letters), so no change; a test now pins it.
- No price, payment-flow or game-rule change. Claim pause (CLAIM_HOLD) is NOT switched on in this release: the Bingo big screen (`big.js`) and organizer console (`zc.js`) work out call times without the stored holds, so they would disagree with the phones during a hold (Housie 1.17.3 had to fix the same five readers first). Reported to the owner.

## 1.8.4 (6 Dec 2026) - Prices in rupees for India and US$ for the rest of the world.

**Live status (added 7 Dec 2026, docs only):** LIVE from 6 Dec 2026 07:09:50 IST (01:39:50 UTC) to 7 Dec 2026. Deploy `1ef0bca5-6015-4de7-ab39-f06b912b7a94`; superseded live by 1.8.5.

**What changed for you**
- The price pages (home, `/pricing`, the console's size list) show rupees in India and US$ everywhere else, picked by IP: the Pages middleware (`pages/functions/_middleware.ts`, `apps/edge/src/ip-currency.ts`) reads `request.cf.country`, else `CF-IPCountry`, and sets the cookie `cb-ipcur` (IN -> INR, any other country -> USD, unknown -> INR, kept one day, no personal data).
- An INR / US$ switch on home and `/pricing`; the host's choice is kept in `localStorage` `cb-cur` and always wins over the IP.
- The figures are the one price list (housie `TB.PACKS`), all 8 sizes: ₹2,399 / US$34 up to ₹29,499 / US$421. US$ is written "US$", never "USD", and no tax line is shown with US$. `/pricing`'s "All sizes" table now follows the chosen currency too.
- Every pay button that opens the console (home order sheet, `/pay`, the organizer console's Pay) adds `currency=INR` or `currency=USD`. Payment stays only through the console, then Moneypenny, then IT Services by Rajat Agarwal, then Razorpay; the old pay routes still answer 410.
- Audit 1.8.3 L1: `apps/web/public/pack/MANIFEST.json` now says Bingo 1.8.4 (and carries the new `zc-flow.js` hash). L2: the credit-expiry timer and the ledger C timer now run whatever `PAY_VIA_CONSOLE` says ("1", "0", unset or an odd value).
- The saved copy of the game files is renewed (`cb-game-v36`).
- Prices, the seller name, the brand and the test switch are not changed.

**Still open**
- The console's entry page (0.4.9) reads the currency only in its own pay step (`sessionStorage` `zf-paycur`) and in `/pay/quote?currency=`; it does not yet read `currency=` from the address, so until it does, the console starts from its own IP pick.

## 1.8.3 (5 Dec 2026) - Small safety fixes after the 1.8.2 audits.

**What changed for you**
- The agreement line under every button that agrees to the Terms now also says "Corporate Bingo Terms, Version 2026-12-05". `/terms` still opens the one legal document on home.corporatetambola.com (owner decision, 1 Nov 2026), so this is where the Bingo version is shown.
- `autoupdate.js` clears every older `cb-game-*` copy and keeps only the current one; the service worker cache is now `cb-game-v35`.
- `checkout.razorpay.com` is gone from every Content-Security-Policy (`pages/build.mjs`, `apps/web/public/_headers`); the IT Services frame the console path needs stays.
- One shared helper (`apps/edge/src/pay-flag.ts`) reads `PAY_VIA_CONSOLE`: exactly "1" = console, unset or "0" = old own path, anything else = nothing is payable. `GET /api/payments/status` now answers `viaConsole: null` for an odd value (was `false`, which the screens read as the own pay path).
- Prices, the seller name, the brand and the test switch are not changed.

## 1.8.2 (5 Dec 2026) - Every game is paid only through the console.

**What changed for you**
- Every game is paid only through the console: the console, then Moneypenny, then IT Services by Rajat Agarwal, then Razorpay (owner rule, 5 Dec 2026). Corporate Bingo takes no money itself. The switch `PAY_VIA_CONSOLE` is now "1" in `pages/wrangler.toml`, and `GET /api/payments/status` answers `viaConsole: true` with the console address.
- The old pay pages answer with the console, also at their short addresses (`/pay`, `/paylink`, `/paytest`, which Cloudflare serves as the .html pages and which were not caught before). The old order routes (own checkout, test payment, public pay link checkout, proforma, payment test, verify) answer 410 with: "Payment is made in your console now. Please open your console and press Pay." Razorpay's own notice (the webhook) still records money that was already paid. No Cloudflare secret was removed.
- `common.js` no longer loads Razorpay's payment window (`checkout.razorpay.com`). If an old screen ever asked for it, it gets the same console line instead.
- A cancelled game paid through the console can never be moved back to a new date, whatever the switch says (also after a roll back to "0"), because its payment has already come back as Moneypenny Credits. The cancel mail, the cancelled card and the move card say so. This is the console's go-live gate (audit 047-A H2), ported from Housie 1.17.4 (E1/E9).
- Until the server has said how payment works, the pay page, the website's order sheet and the console's own credit offer show no pay button and no pay link, only: "The system is still checking how this game is paid. Please try again in a moment." (no answer in 8 seconds also counts as not known).
- One refund sentence everywhere Corporate Bingo states it (pages, Terms 2.3, Trust page, guide, brochure print page, AI facts and AI link, the console's cancel steps and About lines): "If you cancel a paid game before it starts, your payment comes back as Moneypenny Credits, valid for 365 days. Unused credits end at the end of the 365th day."
- Small fixes: "Family and friends" and "Where do your people play?" in step 2 now show Completed after a good Save; in the new organizer flow (`?flow=new`) a new day no longer rebuilds the date box (the time list, the other-zones box and the day-and-time mark change in place), so the next key goes where it was typed; the saved copy of the game files on phones is renewed (`cb-game-v34`), so an open console gets the new files.
- Prices, the seller name, the brand and the test switch are not changed.

**Still open**
- US dollars: Moneypenny and IT Services charge in rupees. Corporate Bingo is for the USA market, so a paid Bingo game in US$ needs an owner decision; paid Bingo stays behind the console until then.
- The Bingo PDF report rule (S0394) is not in this release.

## 1.8.1 (5 Dec 2026) - Every question in the organizer steps shows Completed (dark blue) or Please recheck (maroon) with what to fix.

**What changed for you**
- Every question in the organizer steps shows Completed (dark blue) or Please recheck (maroon) with what to fix. A question that is saved and unchanged shows a small dark blue **Completed** mark. When Save finds an answer wrong, that question shows a small maroon **Please recheck** mark, one short line under it saying what to fix (the same words Save already gives), a maroon outline, and the page moves to that question. The cross never shows before Save is pressed and goes as soon as that answer is changed. A step heading with an answer to recheck shows "1 to recheck" in maroon instead of its tick or circle. Words are always shown, not colour alone. The same marks show on step 1 of the new organizer flow.
- The cross sits on the box the person fills in: an empty or wrong own date or own time is marked on that box (both are marked when both are empty), the accent colour on the colour question, a moment link the server refuses on that moment, a size the server refuses on the size question. Changing a chip clears the cross of its own typed box and the other way round; a bundle clears "Tick at least one prize"; switching invites off clears the guest-kind cross. A cross never shows on a question that is not on the screen, and never on another game.
- "Other" with no name is no longer saved without a name: Save asks to write a name for the game.
- Completed shows only after a real save and while that answer is unchanged, also for the prizes, the occasion and the day; it goes the moment a saved answer is typed over (and comes back if the saved value is typed again). A day and its own date box, and a time and its own time box, count as one answer. A day that has already passed is marked on the day (or the own date box), not on the time; picking a later day clears "that time has passed". Typing the company name does not clear "Pick an accent colour". A refused opening or break length puts the cursor in that seconds box. While the person types, the marks, the line under the question and the step heading change in place: the box being typed in is never rebuilt, so a date or time typed on a keyboard keeps every key where it was typed. Going back to the saved chip (for example the saved occasion after trying Other) shows Completed again. In the new flow, Completed shows only after step 1 was really saved (never before Save, never after a refused Save), typing the name clears its cross, the wrong question gets the focus, and the maroon line has a light colour in dark mode.
- The occasion list, prices, refund wording, the seller name and payment are not changed.

## 1.8.0 (2 Dec 2026) - Corporate Games standard: one free button, the three prices, own legal links, the games lists through the console, plain wording, the 139 mark.

**What changed for you**
- One free button on every page: **Free up to 10 people**. It opens the console (`https://console.corporatetambola.com/?from=bingo&visit=first&demo=bingo`). The old wordings (Try a free game with 10 people, Free demo game, A free Bingo demo for 10 people) are gone. (ops-register G-3)
- The consent line links to Bingo's own `/terms`, `/privacy` and `/terms#game-rules` addresses instead of `home.corporatetambola.com/terms`. (The home `/terms` and `/privacy` answer 200 now, checked live on 2 Dec 2026; Bingo's own addresses are used so the consent line points at this game's own legal pages.) Those addresses keep answering a permanent redirect to the one legal document on the home site, so nothing that worked stops working. `terms.html` got anchors for its sections. (G-1)
- The footer "The games" list names Corporate Housie (Tambola), Corporate Bingo and Corporate Lucky Draw, each through the console. The old game sites and "Lucky Draw: ask for it" are gone. The shared games bar is the canonical v6 (same bytes as Housie and Lucky Draw) and is loaded with `?v=6`. (G-2, B-F2)
- Prices on the pages come from the one price table in `packages/shared/src/pricing.ts` (owner ruling of 3 Dec 2026, table unchanged): three cups, Small 100 people at ₹2,399, Medium 250 people at ₹3,499 (Most chosen) and Large 500 people at ₹4,699, plus a "See all sizes" list on the price page with every other size (750 to 10,000) in rupees and US dollars. Above 10,000 people the page invites a message. The pay screen and the server charge from the same table; `apps/web/test/price-table.test.ts` checks that the cups, the size list, the pay screen mirror and the server amounts are identical. A buyer outside India is billed in US dollars, shown before paying. (G-10)
- Page text no longer says we, our or us, no longer says erased or engagement, and has no "100,000 people" line (G-4, G-8). The Trust page, `llms.txt` and the AI facts say the same.
- The same words are now clean in everything a person is shown that is not a static page: the organizer and participant screens drawn by script, the pay, rights and help screens, the Worker's error texts, e-mails, the report PDF, the AI instructions and the shared packages. We, our, us, erased, engagement, players, "Rs" before an amount and the "100,000" size boast are gone (a timer says auto-deleted, a person's action says deleted; "players" became participants; "engagement" became game). The only free wording left anywhere is "Free up to 10 people". One new test (`apps/web/test/customer-words.test.ts`) reads the text inside the string literals of those files and fails on any banned word; it was checked with three plants ("We could not" in `pay.js`, "erased" in `rights.js`, "up to 100,000" in `zc.js`), each caught and then restored.
- `pricing.html` said three different sizes (1,000 / 2,000 / 10,000). It now says: pause works in a game of up to 2,000 participants; a bigger game cannot be paused once started (the organizer can still end it); sizes go up to 10,000 people and above that the page invites a message.
- The address word list is built from pieces in `apps/web/test/address-words.ts`, so the plain words are written nowhere in the repository; a case-insensitive search of the whole repository finds none, and a planted "Office in" plus a town name in `about.html` fails both address tests.
- The price tests (`branding.test.ts`, `usa-selling.test.ts`, `seo.test.ts`, `games-standard-1-8-0.test.ts`) check the three cups at the table prices, and the terms test (`terms.test.ts`) the sentence that the software never holds or pays prize money. The Terms say the arbitration seat and the courts are "New Delhi, India" (the only city named).
- The footer version now follows `apps/edge/src/releases.json`: it said 1.4.0 because the pages had not been rebuilt. A new test keeps it right. Buttons are at least 44 px high; movement stops for people who ask for less motion. (G-9)
- **The mark is the Devanagari १३९ only, on every product, web page and e-mail (final owner ruling, 2 Dec 2026).** It is a static symbol: never Latin or another script's digits, and in no dictionary, translation file or message catalog. On every page: `<div class="mark139 notranslate" lang="hi" translate="no" aria-hidden="true"><span>१३९</span></div>`, first element of the body, same CSS. Every HTML e-mail the Worker sends is built by one wrapper (`pageHtml()` in `apps/edge/src/brand.ts`), which now starts with the small centred mark in inline styles (`lang="hi" translate="no" class="notranslate"`). `mark139.test.ts` now requires the exact Devanagari text inside every page's and e-mail's mark, fails on Latin or any other script's digits, and fails if the mark appears in any script, JSON or Worker text outside the page frames. Plants, each failing and then restored: Latin 139 on `about.html`; the mark removed from the e-mail wrapper; the mark put inside a dictionary in `guide.js`. There is no 139 text in the social image or logos (they are pictures).
- The small mark is at the top centre of every page, 6 px bold (owner order of 25 Nov 2026). It reuses the markup, CSS and checks of the open mark-139 change (PR 12 of this repository), which this release makes redundant.
- **X8 (owner ruling, 2 Dec 2026): only "India" as the place.** Every page, legal page, not-found and offline page, `llms.txt`, the structured data, the Trust page, the AI facts and the e-mail and invoice sources were searched for a street, building, town, state or pin code: none is in the source, but old compiled-Python cache files (`__pycache__/*.pyc`) that were tracked in the repository still held one from an earlier build. They are removed and ignored now. A new test reads every built page and file under `apps/web/public`, the Trust page, `llms.txt` and the edge source, and fails if a place word returns (checked: planting one makes it fail). The live site shows the old text until this release is deployed.
- **Audit round of 3 Dec 2026.** The plain-text part of every e-mail now starts with the same Devanagari mark as the html part. The html marker attribute no longer holds Latin digits. `brochure.pdf` (a customer download) is made again from `brochure-print.html` with the owner words, every size at the table price, and the mark at the top; a new test reads the PDF text. The public release list (`releases.json`) is clean of banned words and the old cup prices. The word test now reads angle-bracket words, meta/data attributes, one-word alt text and sentences with an upper-case SQL word; the static-page word test covers every page found in the folder; a test checks the mark is the first element of every static page's body; `ai-link.ts` said "engagement" in an instruction and now says "game"; a duplicate address test was removed.

**Not done, on purpose**
- Payment code, the price table in `packages/shared` and the console are untouched; the pages now show that same table. Payment stays off.
- The agreed consent wording in `consent.js` (the lines a person ticks, version-stamped and hashed as the proof of consent) still says "player" in two lines. Changing a word there is a consent-version change, so it waits for the owner's order. The new word test leaves only that one file out, and says so.
- Known: a few messages tied to the old pack list (the pay and guide scripts) may still mention sizes the pay screen rebuild will revisit; payment is OFF.
- Known: the console bridge in `apps/edge/src/console-bridge/` is a byte-for-byte copy from the console repository (a test checks its hash), so it was not edited here. Its text "This game does not offer the player's screen view yet." still says "player" (two places in `bridge.ts`). It is changed in the console repository and copied again with `tools/vendor-bridge.mjs`; the word test leaves that folder out and says so.
- The old sections of the shared legal text that describe other games were not rewritten.
- Not deployed, not verified on the live site.

## 1.7.1 (2 Dec 2026) - The games strip sends Tambola and Lucky Draw through the console.

**What changed for you**
- In the games strip at the top of every public page, Tambola opens `https://console.corporatetambola.com/?from=bingo&visit=first&demo=tambola` and Lucky Draw opens `...?from=bingo&visit=first&demo=luckydraw` (before: Housie's own site, and the contact page with "Tell us you want it"). Bingo (this site) stays as "you are here"; Tic Tac Toe, Snakes and Ladders and Luck by Chance are unchanged.
- Only `apps/web/public/gamesbar.js` changed in the product; its pinned checksum in `brand-site.test.ts` and the link list in `gamesbar.test.ts` were updated to the new exact bar. No payment, console or server change.
- Not verified: the bar on the live site (not deployed); the footer "The games" list in the page shell still links the old addresses (outside this change).

## 1.7.0 (2 Dec 2026) - Corporate Bingo opens through the console: sign in, see your games, open one, try a free game of up to 10 people.

**What changed for you**
- With the console's public key set (`CONSOLE_PUBKEYS` in `pages/wrangler.toml`, the key the console shows at `/auth/pubkey`; it is public), the console's sign-in, games list, billing list, hand-off, sign-out, capabilities, live, and the paid and payable routes answer. **Invitations by e-mail (Host, Co-host) through the console are not offered for Bingo in this version** (Bingo has its own Host and Co-host system; the console is told `roles` is off and the role route is the normal 404, nothing is sent). If the settings are deployed, the payment routes go live with them. Without it, none of them exist (the normal 404), as before.
- Open one of your games from the console: it opens that game's own screen. The key made for that is tied to that one game, lives for a short time, stays in that browser tab only, and stops when the game is over.
- Try a free game for up to 10 people from the console: the game stays free, also after a reload.
- After a game has ended, the console still opens its results: read-only, only that game, until the report period ends; it cannot change anything and cannot make another key.
- Role invitations (Host, Co-host) by e-mail are not offered through the console for Bingo in this version.
- Signing out in a tab the console opened ends that tab only; the sign-in saved on the device stays.
- **Payment through the console stays OFF** (`PAY_VIA_CONSOLE` is `"0"`): nothing is payable there and a paid notice is refused. Bingo's own sign-in, checkout, pay links, co-hosts and credits are unchanged. `DEMO_GAME` is not set.
- A sign-in tied to one game can start a payment for that game only; for any other game of the account the payment routes answer 403.
- Payment through the console is allowed only when `PAY_VIA_CONSOLE` is exactly `1`; unset, empty or anything else refuses it. A game's Host and Co-host rows (with a sealed e-mail address), should any exist, are deleted when the game's personal data is erased, including a game that was played with nobody joined.
- Not offered through the console yet: pausing and resuming a game, starting from an earlier game, invitations to players by e-mail, and Host / Co-host invitations by e-mail. The console is told so in the game's capabilities.

**For the team**
- New: `apps/edge/src/console-adapter.ts` (the adapter parts: keys, games list, billing list, results key), `apps/edge/src/console-origin.ts` (`goLiveState`, shown by `/api/status/health` as `go_live`; a half switch fails the check). `console-pay.ts` keeps the money part and mounts the whole bridge. The vendored bridge was not touched.
- Only a key the console itself made (label `console`, creator `c:<person>` or `r:<role>`, never `c:<account>`) is a console key; a Host, Co-host, Help Desk or ordinary organizer key is refused for hand-off and never becomes one.
- Front end: `keep.js` and `zc.js` use a tab-only key marker (`cbz-tab`, listed in the storage notice); `signin.js` redeems the hand-off; `zc-mode.js` keeps a free draft on the previous screens.
- Tests: `apps/edge/test/console-bingo.test.ts`, `apps/web/test/console-bingo.test.ts` (one test per audit lesson from Housie). `console-paid.test.ts`: the old "only the paid notice is open" test now states the dark case (no key set), since with the key set the rest of the bridge answers.
- Known and left as it was: `markPaid` keeps Bingo's recoverable step-by-step sequence (tested by `console-paid-recovery.test.ts`), not one batch, because payment was not to change. The browser journey (real console to real game) was not run in this change.

## 1.6.2 (2 Dec 2026) - Tighter limits on the helper key, and nothing is payable while console payment is switched off.

**What changed for you**
- The short-lived key used by the one-tap publish approval is now limited to publishing the game it was made for.
- While payment through the console is switched off (PAY_VIA_CONSOLE written and not 1), no game is reported as payable and a paid notice is not taken.
- Sign-in, selling pages, prices and the game itself are as before.

## 1.6.1 (1 Dec 2026) - Bingo for companies in the USA: US English, US business words, US$ first on the selling pages. Not deployed.

**What changed for you**
- **What:** owner order 1 Dec 2026, "Bingo - USA". The home page now says at the top that it is made for HR and People teams in the USA (all-hands, holiday parties, remote teams), and its search and share descriptions say the same. The price page changes only as listed under Prices. US spelling: "center", "organizer", "Color theme" (home, how-it-works, every page header; also `make_site.py`, `site_shell.py`, `site-shell.gen.ts`). `llms.txt` says the game is made for companies in the USA.
- **Prices:** the price page and its meta/Open Graph/Twitter text lead with US$ (US$ 34 to US$ 421). The structured price data on the home page is now USD 34 to 421 (was INR 2399 to 29499). The demo price on the home page reads US$ 0 instead of rupees 0.
- **Rupees kept on purpose:** checkout (`payfirst.ts` `currencyForCountry`, `pay.ts`) charges **rupees when the buyer's country is India** and US dollars for every other country, and dollars only work when `RAZORPAY_INTERNATIONAL=1` (otherwise the order is refused with "Payments in US dollars are not switched on yet"). So the rupee column stays on the price page, now headed "If you pay from India (Indian rupees)", and the home price card still shows rupees to a visitor in an Indian time zone. Nothing in the payment code or amounts was touched.
- **GST wording:** the price-page line "No GST or other tax is added" now says "No tax is added" (true: `GST_ON=false`, USD carries no tax). The operator line "GST is not charged" in the page footer is the identity line and is left as it is.
- **Not changed:** the game, payments, flags (`PAY_VIA_CONSOLE` stays off), schema, sign-in, headers, terms, privacy, refund texts. Not deployed.

## 1.6.0 (28 Nov 2026) - Optional: as many winners per prize as your group needs (up to 100). Off unless the organizer asks. Never deployed on its own.

**What changed for you**
- **What:** a new optional game setting `winnerCap` ("winners per prize", a whole number from 4 to 100). With it set, every prize (Line, Two Lines, Four Corners, Plus, X, Frame, Postage Stamp, Letter L, Letter T, Blackout) may have that many winners. The room for reward lines grows from 30 to 1000 when it is set.
- **Why:** gap B-winners (games-gap CHANGE-DOCUMENT, 28 Nov): a Line stopped at 3 winners and every other prize at 2, too few for a group of 100 or more people. Verified in code before building: `PRIZE_HOUSES[].max` and `validateCfg` in `packages/beacon/src/config.ts`.
- **Where:** `packages/beacon/src/config.ts` (`winnerCap`, `WINNER_CAP_MIN/MAX`, `MAX_REWARD_LINES_WIDE`, the check in `validateCfg`), `apps/edge/src/worker.ts` (saved with the game, read back, passed on create and change), `apps/edge/src/lifecycle.ts` (read back for the report).
- **How:** the organizer sends `winnerCap` with the game settings (create or change). Sending `null` or `0` clears it.
- **Logic:** limit for a prize = its old limit, or the cap if the cap is larger. A 2nd, 3rd... winner still needs the one before it. With no `winnerCap` the old limits apply exactly as before, so nothing live changes.
- **Input:** `winnerCap`: whole number 4 to 100, or empty. **Output:** longer winner lists; the setting appears in the game's saved settings.
- **Tests:** `packages/beacon/test/winner-cap.test.ts` (9 tests). Mutation checks: (1) cap ignored, (2) cap maximum raised to 200, (3) Line's default limit raised from 3 to 4 - each made the test fail, then was restored.

**Looked at and found already done (so not built here)**
- Employee-ID join (B-id): Bingo already has it (`id-only`, `emp-clean` tests, `verify` modes).
- Approval lapse and family cutoff (B-approval): already in `apps/edge/src/approvals.ts`, used by `people.ts`.

**Not done:** more than 2 cards per person (B-cards) touches the phone card screen and the unique-card list, so it needs its own release and a phone check; more than 5 rounds needs the phone bundle rebuilt. The organizer screen does not yet offer the winners-per-prize box (API only).

## 1.5.4 (27 Nov 2026) - Payment only through the console: "payable" and 410 for the old pay routes (flag PAY_VIA_CONSOLE, default off)

**What changed for you**
- The console can now ask this game, before it takes any money, which game is the organizer's own, what pack size to charge for and whether it is already paid (`POST /api/console/payable`, a signed read-only question). It is dark until `CONSOLE_PUBKEYS` is set.
- With `PAY_VIA_CONSOLE=1` the old pay, pay-link, pay-with-credit, credit and proforma routes answer **410 (gone)** with the console's address (they answered 409 before), `placeOrder` refuses to open any order, and the credit and ledger-C background jobs do not run. Razorpay's own notice (`/api/payments/webhook`) is never turned away. With the flag off nothing changes.
- The console bridge copy was refreshed from the console repo (it adds "payable" and a 30 second lease on a payment that was being saved).

**Not done / for the auditor:** nothing was run against the real console or Moneypenny. The console's own pay step needs Moneypenny's `/v1/game_pay/*` routes, which are on an unmerged branch.

## 1.5.3 (23 Nov 2026) - Security audit fixes: no names before joining, and people who wait for a yes are never locked out (never deployed on its own)

**What changed for you**
- The "Is this you?" check no longer gives back a name. It says only whether an ID is on the list. Before, anyone with the game link could try IDs one after another and read the first name and last initial of every listed person (200 of 200 in the auditor's test). The person sees their own name on their card after they join. (Audit of 23 Nov, Medium 2.)
- A person whose ID is not on the list now just waits for a yes or no. Before, such a person was counted as a "wrong try", and the 31st honest person from one office was told "Too many tries, ask your organizer" (10 of 40 in the auditor's test). That "wrong ID" limit is removed. (Audit of 23 Nov, Medium 3.)
- The waiting room now has its own limit for each network: one network (an IPv6 group of addresses counts as one) can put at most 100 requests in it in any 30 minutes. The room as a whole still holds 500, so five networks are needed to fill it, not one. A person who asks again is not counted again. A person who is on the list is never held back by this limit. When a network is over, its next person is told "Many people are asking to join from this network right now. Please ask your organizer for help."
- The AI helper's manual no longer offers `closed: false` (it has been refused since 1.5.0).

**Not changed**
- Money flags `PAY_VIA_CONSOLE` and `LOGIN_VIA_CONSOLE` stay OFF. Nothing is deployed.
- Still true and left alone: a right ID is never limited (owner decision "ID matched, not proven"). A script can still ask `who` any number of times and learn only whether an ID is listed, as `join` already lets it. Five or more different networks can still fill the 500 places of a waiting room; the organizer sees and can decline them.
- Lows of earlier audits that are not in this fix: security headers on every page, per-address join counters that use the raw address, audit counters kept in memory per Worker copy, counters that fail open on a database error.
- "You start the game" and "You call the numbers" are still coming in 1.6.0 (BOSS waiver of 22 Nov 2026 was written for 1.5.0; whether it carries to 1.5.3 is BOSS's call).

## 1.5.2 (23 Nov 2026) - Security audit fixes: a deleted player stays deleted in the audit log (never deployed on its own)

**What changed for you**
- When a player presses "Delete my name and number" (or you do it for them), their mobile number and name are now gone from the audit log too. Before this, the number stayed in the log for up to a year. (Audit of 23 Nov, High 1.)
- The same for a Co-host: their name and mobile number are not kept in the log. A Co-host's own calls are kept in the part of the log that is deleted 23 hours after the game, like a player's.
- The log now keeps only what happened and when (who did what, from where), never the details of a person. This covers names, mobile numbers, e-mail addresses, IDs, places and labels under any field name, and any number or e-mail written inside other text. The calls that name a person keep only the names of the fields, never the values.
- A visitor with no key can no longer fill the audit log. A call to a game that does not exist, or to an address that does not exist, leaves no row; and one network can add only 20 rows a minute (300 for a game that exists, because a whole office can join through one address). The count is kept in memory, so it writes nothing to the database. (Audit, Medium 1.)
- Wording: the sign-in and Co-host screens no longer say "tick the box" and the Co-host screen no longer has an "Accept" button (it says "Start as Co-host"). Going ahead is the agreement and the Terms link stays on the page. Messages say "Please press the button again to go on".

**Not changed**
- Money flags `PAY_VIA_CONSOLE` and `LOGIN_VIA_CONSOLE` stay OFF. Nothing is deployed.
- Still open from the audit, not changed here (they are Medium or Low and not part of this fix): the "Is this you?" name hint and the wrong-ID limit (Medium 2 and 3), the IPv6 join counter, security headers, constant-time secret compares, winners' IP detail, family-queue spam. BOSS to decide.
- Some checkboxes remain that are not agreement boxes: "Prize given", the house on/off switches, "also bring the people list" when cloning, "hide guest names from my AI" and the three-step cancel confirmation. They are switches for the organizer, not consent.
- "You start the game" and "You call the numbers" are still coming in 1.6.0 (BOSS waiver of 22 Nov 2026; whether it carries to 1.5.2 is BOSS's call).

## 1.5.1 (23 Nov 2026) - Security audit fixes (never deployed on its own)

**What changed for you**
- A closed game can no longer be opened to anyone with the link by a settings save that sends `closed` as `null` or as empty text. On a save, `closed` is now accepted only when it is left out or is `true`. `false`, `0`, `null`, `""` and anything else get the same plain refusal as before (`list-only`). (Audit of 23 Nov, Medium 1.)
- The console's `payInfo` call now reads at most 4096 bytes of the request (a real request is a few hundred). A bigger one is refused with 413 before it is read in full. (Audit, Low 2.)
- The same call now tells a network to wait (429) after 20 requests in one minute that could not be checked (bad request, bad signature, or a repeat). The count is kept in memory, so a flood of bad calls writes nothing to the database. (Audit, Low 3.)
- A mangled code comment on the paid and payInfo routes is fixed (no change in behaviour).

**Not changed**
- Money flags `PAY_VIA_CONSOLE` and `LOGIN_VIA_CONSOLE` stay OFF. Nothing is deployed.
- "You start the game" and "You call the numbers" are still coming in 1.6.0. BOSS waived them in writing for 1.5.0 (22 Nov 2026). This patch changes nothing about them; whether the waiver carries to 1.5.1 is BOSS's call.

## 1.5.0 (22 Nov 2026) - Owner rules v1.1 joined to the live code

**What changed for you**
- This release joins two lines of work that had drifted apart: the code that is live on the website (commit `f17d1906d8a7`, deployed 5 Nov 2026) and the owner rules v1.1 work. The version that was about to go out was missing 110 live commits. Now it has every one of them: all live fixes, all live pages, and all database migrations up to number 31.
- Nothing you could do yesterday on the live site was taken away. Where the live code and the owner rules said different things, the owner rules win on the console and the join page (ID-only invite, "you" voice, payment only through the console, Rupee sign, the fairness sentence, honest help text). Where they did not clash, both are kept.
- The ID-only switch of the live code (name, location and ID, `ID_ONLY=1`) is still there and still off unless it is switched on. Email-ID games made on the live site keep working.
- A game made before 20 Nov 2026 keeps matching IDs the old way as well as the new way, so nobody who is already on a list is locked out.
- The wrong-ID limit counts one IPv6 network as one network, in one step.

**Audit fixes added to this release (23 Nov 2026)**
- The server itself now refuses an open game. A create or a save that says "anyone with the link" is refused with a plain sentence, and a game that says nothing is a game for the people on its list. (`LEGACY_OPEN_GAMES=1` brings the old behaviour back for old tests only; it is never set on the live site.)
- The console can now ask this game, before it takes any money, what must be paid for a game and whether it can be paid (`POST /api/console/payinfo`, called `payInfo` in the audit). The game answers with the pack size to charge (never a price) and a reason when it cannot be paid. Only the game's owner gets an answer. It is switched on only with the console's keys. The console's own contract does not have this call yet, so the console must adopt it.
- The flag that closes the game's old pay routes is `PAY_VIA_CONSOLE` (this game's name). `PAY_VIA_MONEYPENNY` belongs to the console's own repository and does nothing here.

**Coming in 1.6.0 (waived in writing by BOSS for 1.5.0, 22 Nov 2026)**
- "You start the game" (press Start) and "You call the numbers" (press Next). Live Bingo does not have them either, so this is not a step back.

**Still missing (see `docs/STATE.md`, "Not done")**
- The old pay routes still work while `PAY_VIA_CONSOLE` is off (it is off until the owner says go).
- The rest of the console link (session, games list, billing, hand-off, roles) and running the contract kit.

## 1.4.1 (22 Nov 2026) - Audit fixes (never deployed on its own; now part of 1.5.0)

**What changed for you**
- The limit on wrong employee IDs (30 in 10 minutes) now counts one network as one. Before, a person on an IPv6 network could change their address and start again from zero. Now every address in the same /64 network counts together.
- Wrong IDs are now counted in a single step, so many guesses sent at the same moment cannot slip past the limit.
- Your organizer screen now says plainly: an ID is matched to your list, it does not prove who is typing it, and anyone who knows a listed ID can use it. This is the owner's decision ("ID matched, not proven"). We do not limit right IDs per address, and a right ID is never counted.
- The AI helper is no longer told it can "make a pay link that anyone can open". Only the organizer pays, in the console.
- The console's paid-notice address does nothing at all (no database write) until it is switched on.
- One page test that failed now and then under load waits for the ten steps to be drawn.

**Still missing (unchanged, see `docs/STATE.md`, "Not done")**
- "You start the game" and "You call the numbers" are not built. (Blocker in the audit.)
- The console cannot yet ask this game what a payment step needs before it takes the money (`payInfo`; its contract is not in this repository). (High in the audit.)
- The game's own old pay routes close only when the flag `PAY_VIA_CONSOLE` is on (OFF by default); the Razorpay allowance on the old pay pages stays until the owner decides. (High in the audit.)
- The server still opens a game to anyone when an API call asks for that or says nothing. The console screen and the AI helper always make closed, ID-only games. The owner must decide whether the API itself must refuse open games. (Medium in the audit.)
- The console repository's own copy of the stuck-order bug is not fixed here. This game is covered by a wrapper.

## 1.4.0 (22 Nov 2026) - Owner rules v1.1 (never deployed on its own; now part of 1.5.0)

**What changed for you**
- Every organizer and host screen speaks to you ("you", "your"). A test keeps it that way.
- The game starts by itself and the numbers come by themselves (a new number every 12 seconds unless you pick another).
- You invite people with just an employee ID. `A-1101`, `A 1101` and `A/1101` are the same person. An ID that is not on your list waits for your yes or no. A listed person can invite 1 to 10 family members (default 4).
- The AI helper now makes invite-only games (people join with their ID) and its default speed is 12 seconds. It no longer offers "anyone with the link".
- The Pay button on your console page opens your game in the console. There is no payment link to copy any more, and no "anyone with this link can pay".
- The old payment pages (when the flag is on) send you to your own game in the console, not to the console's front door.
- A game is marked paid only by the console's signed notice, once per order id. If the first try hit a one-off database error, the console can try the same order again after 30 seconds and the game finishes being paid once (before: it stayed stuck for ever).
- If the game's own web address (`PUBLIC_ORIGIN`) is not set, the paid route now says "not set up" instead of refusing every real notice with a confusing reason.
- Rupee sign everywhere, one privacy line, the fairness sentence proved by a test, a wider test for claims we must never make.

**What is still missing (see `docs/STATE.md`, "Not done")**
- "You start the game" and "You call the numbers" are not built. Only "the game starts by itself" and "numbers come by themselves" exist.
- The console cannot yet ask this game what a payment step needs before it takes the money (the size is only checked after).
- The rest of the console link (sign-in, games list, billing) is not built, so the two money/sign-in flags stay OFF.

**For the people who deploy**
- Nothing here is deployed. Money flags (`PAY_VIA_CONSOLE`, `LOGIN_VIA_CONSOLE`) are OFF.
- Set `PUBLIC_ORIGIN` before `CONSOLE_PUBKEYS`.
