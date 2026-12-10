// 1.8.7 (10 Dec 2026): the claim check at the door. A claim is stored (and can open a claim hold) only if it matches the public call log
// rebuilt from the drand rounds. These tests use fake randomness and the real game code, so an honest claim is built the same way the phone builds it.
import { describe, expect, test } from "bun:test";
import { callRoundR, completionIndexKey, ticketsFor } from "../../../packages/beacon/src/game";
import { pickNumber, NUMBERS } from "../../../packages/beacon/src/index";
import { defaultCfg, PATTERN_ORDER } from "../../../packages/beacon/src/config";
import { judgeClaims } from "../src/claim-check";

const EID = "claim-check-eid";
const START = 100; // beacon round of call 0 of round 1
const hexOf = (r: number) => r.toString(16).padStart(64, "0"); // fake drand randomness, deterministic per beacon round
const randomnessOf = async (r: number) => hexOf(r);
const schedule = (round: number, k: number) => callRoundR(null, START, 1, [], round, k);
const cfg = defaultCfg();
const PID = "seat-1";
const pattern = PATTERN_ORDER[0]!;

// the full log the phone would see once every call of round 1 has happened
function fullLog(): number[] {
  const out: number[] = [];
  for (let k = 0; k < NUMBERS; k++) out.push(pickNumber(EID, k, hexOf(START + k), out));
  return out;
}

describe("claim check at the door", () => {
  test("an honest claim (the completion index the phone computes) is accepted once every call has happened", async () => {
    const tk = ticketsFor(EID, PID, cfg.tickets);
    const idx = completionIndexKey(tk, pattern, fullLog());
    expect(idx).toBeLessThan(NUMBERS); // the pattern completes within the round, so the test is meaningful
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: START + NUMBERS, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r).not.toBeNull();
    expect(r!.good).toHaveLength(1);
    expect(r!.bad).toHaveLength(0);
  });

  test("a claim for a number not yet called is refused (judged early)", async () => {
    const tk = ticketsFor(EID, PID, cfg.tickets);
    const idx = completionIndexKey(tk, pattern, fullLog());
    // only the calls before the one that completes the pattern have happened
    const early = START + idx - 1;
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: early, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r).not.toBeNull();
    expect(r!.good).toHaveLength(0);
    expect(r!.bad).toHaveLength(1);
  });

  test("a forged index is refused even when every call has happened", async () => {
    const tk = ticketsFor(EID, PID, cfg.tickets);
    const idx = completionIndexKey(tk, pattern, fullLog());
    const forged = idx === 0 ? 1 : idx - 1;
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx: forged, round: 1 }], nowRound: START + NUMBERS, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r!.good).toHaveLength(0);
    expect(r!.bad).toHaveLength(1);
  });

  test("if any randomness round is missing the whole batch is refused (null), never accepted unchecked", async () => {
    const tk = ticketsFor(EID, PID, cfg.tickets);
    const idx = completionIndexKey(tk, pattern, fullLog());
    const down = async (r: number) => (r === START + 10 ? null : hexOf(r));
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: START + NUMBERS, schedule, randomnessOf: down, countFromOf: () => 0 });
    expect(r).toBeNull();
  });
});
