// Capacity simulation (S-B, 11 Dec 2026). SYNTHETIC: no real game, no live database, no network, no phone.
// It times the game's own calculations at a given number of players: the call log for one round (75 calls),
// the ticket for each player, and the settlement check for the first pattern. This is an engine-level signal only.
// It is NOT a platform load test (no HTTP, no D1, no join rate). Promise no capacity from this alone.
import { ticketsFor, completionIndexKey } from "../../packages/beacon/src/game";
import { pickNumber, NUMBERS } from "../../packages/beacon/src/index";
import { PATTERN_ORDER } from "../../packages/beacon/src/config";

const N = Math.max(1, Math.min(100000, Number(process.env.PLAYERS ?? 10000)));
const eid = "capacity-sim";
const hexOf = (r: number) => r.toString(16).padStart(64, "0"); // fake drand randomness, deterministic

const t0 = performance.now();
const log: number[] = [];
for (let k = 0; k < NUMBERS; k++) log.push(pickNumber(eid, k, hexOf(100 + k), log));
const t1 = performance.now();

let completed = 0;
const pattern = PATTERN_ORDER[0]!;
for (let i = 0; i < N; i++) {
  const tk = ticketsFor(eid, "p" + i, 1);
  const idx = completionIndexKey(tk, pattern, log);
  if (idx < NUMBERS) completed++;
}
const t2 = performance.now();

console.log(JSON.stringify({
  players: N,
  callLogMs: Math.round(t1 - t0),
  settleFirstPatternMs: Math.round(t2 - t1),
  completedFirstPattern: completed,
  perPlayerUs: Math.round(((t2 - t1) * 1000) / N),
  note: "synthetic engine-level timing; not a platform load test",
}));
