// 1.8.7 (10 Dec 2026): the claim check at the door. A claim is stored (and can open a claim hold) only if it matches the public call log
// rebuilt from the drand rounds. These tests use fake randomness and the real game code, so an honest claim is built the same way the phone builds it.
import { describe, expect, test } from "bun:test";
import { callRoundR, completionIndexKey, ticketsFor } from "../../../packages/beacon/src/game";
import { pickNumber, NUMBERS } from "../../../packages/beacon/src/index";
import { roundEid, defaultCfg, PATTERN_ORDER } from "../../../packages/beacon/src/config";
import { judgeClaims } from "../src/claim-check";

const EID = "claim-check-eid";
const START = 100; // beacon round of call 0 of round 1
const hexOf = (r: number) => r.toString(16).padStart(64, "0"); // fake drand randomness, deterministic per beacon round
const randomnessOf = async (rs: number[]) => new Map(rs.map((r) => [r, hexOf(r)] as [number, string]));
const schedule = (round: number, k: number) => callRoundR(null, START, 1, [], round, k);
const cfg = { ...defaultCfg(), rounds: 2 }; // two rounds, so round 2 is a real round of this game
const PID = "seat-1";
const pattern = PATTERN_ORDER[0]!;

// the full log the phone would see once every call of a round has happened (round 2+ use their own round id, as the phone does)
function fullLog(round = 1): number[] {
  const out: number[] = [];
  for (let k = 0; k < NUMBERS; k++) out.push(pickNumber(roundEid(EID, round), k, hexOf(schedule(round, k)!), out));
  return out;
}
const lastCallRound = (round: number) => schedule(round, NUMBERS - 1)!;

describe("claim check at the door", () => {
  test("an honest claim (the completion index the phone computes) is accepted once every call has happened", async () => {
    const idx = completionIndexKey(ticketsFor(EID, PID, cfg.tickets), pattern, fullLog());
    expect(idx).toBeLessThan(NUMBERS); // the pattern completes within the round, so the test is meaningful
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: lastCallRound(1) + 1, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r).not.toBeNull();
    expect(r!.good).toHaveLength(1);
    expect(r!.bad).toHaveLength(0);
  });

  test("an honest claim in round 2 is accepted (round 2 uses its own round id, roundEid)", async () => {
    const idx = completionIndexKey(ticketsFor(roundEid(EID, 2), PID, cfg.tickets), pattern, fullLog(2));
    expect(idx).toBeLessThan(NUMBERS);
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 2 }], nowRound: lastCallRound(2) + 1, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r).not.toBeNull();
    expect(r!.good).toHaveLength(1);
  });

  test("a claim for a number not yet called is refused (judged early)", async () => {
    const idx = completionIndexKey(ticketsFor(EID, PID, cfg.tickets), pattern, fullLog());
    const early = START + idx - 1; // only the calls before the one that completes the pattern have happened
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: early, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r).not.toBeNull();
    expect(r!.good).toHaveLength(0);
    expect(r!.bad).toHaveLength(1);
  });

  test("a forged index is refused even when every call has happened", async () => {
    const idx = completionIndexKey(ticketsFor(EID, PID, cfg.tickets), pattern, fullLog());
    const forged = idx === 0 ? 1 : idx - 1;
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx: forged, round: 1 }], nowRound: lastCallRound(1) + 1, schedule, randomnessOf, countFromOf: () => 0 });
    expect(r!.good).toHaveLength(0);
    expect(r!.bad).toHaveLength(1);
  });

  test("if any randomness round is missing the whole batch is refused (null), never accepted unchecked", async () => {
    const idx = completionIndexKey(ticketsFor(EID, PID, cfg.tickets), pattern, fullLog());
    const down = async (rs: number[]) => (rs.includes(START + 10) ? null : new Map(rs.map((r) => [r, hexOf(r)] as [number, string])));
    const r = await judgeClaims({ eid: EID, cfg, claims: [{ pid: PID, pattern, idx, round: 1 }], nowRound: lastCallRound(1) + 1, schedule, randomnessOf: down, countFromOf: () => 0 });
    expect(r).toBeNull();
  });
});
