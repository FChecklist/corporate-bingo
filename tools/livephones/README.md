# tools/livephones: fake players that behave like real phones

`play.mjs` joins employee IDs `TSTB<from>..TSTB<to>` to a Corporate Bingo game and plays it with the **real phone code** (the shipped `zgame.js` bundle,
`ZG.PhoneRuntime`, loaded in Node). It polls `/control`, reads the public beacon (real BLS check), fetches `/seats`, works out marks and winners with the
real `PrizeEngine`, POSTs `/claims`, POSTs `/vote` (winners are recorded only when enough different phones agree), reads `/results`, and at the end POSTs `/over`.
Nothing is re-implemented, so results agree with real phones. This is a test tool only; no product code is touched.

```
node play.mjs <gameId> <from> <to> [tag]        # e.g. node play.mjs ABC123 1 100 a   -> TSTB0001..TSTB0100, writes out-a.json
HTTPS_PROXY=http://host:port node play.mjs ...  # through a proxy (needs the `undici` package, see below)
```

Needs only Node 20+ (works under plain node on Android/proot). Every player gets its own device id (`sha256(livephones|game|id)`, so a restarted run gets the same
card back), its own name `Test Player N`, location `Test Lab`, and a fake 98xxxxxxxx number that never receives anything.

Every 30 s one status line: phase counts, numbers seen, calls, 5xx/429/503, claims, votes sent (items, accepted by the server), winners recorded vs expected.
At the end: `summary` line and `DONE`. `out-<tag>.json` holds the totals, the server's `/results`, and one row per player (state, numbers seen, claims, votes,
last vote reply, `/over` reply, what the phone says it won). A 429 or 503 slows **all** calls of the process down (doubling up to 60 s, honouring `Retry-After`).

Options (flags): `--base URL` (or env `BASE`, default `https://bingo.corporatetambola.com`), `--tick ms` (3000), `--stagger ms` between joins (400), `--grace s` (90, wait for
the server to record the winners after everyone ended), `--max-min` (240), `--conc` (120), `--light F` (fraction of players that do not work out winners and so never vote;
default 0 up to 150 players, 0.8 above: split a big crowd over several processes, each with some full players), `--pub DIR`.

## Before a live run

* A Bingo game is **by invitation**: an ID that is not on the organizer's people list gets `403 code:"waiting"` and `play.mjs` keeps asking every ~10 s until the organizer
  says yes. So put the IDs `TSTB0001..TSTB0100` on the game's list first (People list, mode "Employee ID"), or admit them on "People asking to join".
* The game must be **paid and published**; players can join before the start. The first number is 2 minutes after the start time.
* Many fake phones share one address; the join caps (per address) answer 429 and the tool backs off. Use `--stagger 1000` if you see many.
* `pub/zgame.js` and `pub/consent-text.json` are copies of `apps/web/public/zgame.js` and `apps/edge/src/consent-text.json`; refresh them (`cp`) after a release so the fake
  phones run the same code as the real ones (the start line prints the bundle's sha). Without `pub/` the tool falls back to the repo's `apps/web/public`.
* `undici` is only needed behind `HTTPS_PROXY`. It is looked for next to this file, in `./node_modules`, in `UNDICI_PATH`, and in `../h250/kit` (the Housie kit has it).

## Local proof (the simulator, never the live site)

```
bun tools/sim2/server.ts                                   # simulator on :8801
node tools/livephones/sim-game.mjs 10 100 100              # paid+published game starting in 10 s, cap 100, TSTB0001..0100 listed -> prints the game id
BASE=http://localhost:8801 node tools/livephones/play.mjs <id> 1 20 local20 --fake-beacon sim
node tools/livephones/sim-game.mjs --winners <id>          # winner rows in the simulator's database
```
`--fake-beacon` is only for the simulator (real BLS signatures cannot be forged); on the live site the tool uses drand, the same as a phone.
