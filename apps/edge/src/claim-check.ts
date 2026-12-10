// Claim check at the door (1.8.7, 10 Dec 2026).
// Why this exists: a claim used to be stored and could open a claim hold before anyone checked it. Settlement only checks claims later
// (packages/beacon/src/game.ts checkClaims), so a false claim could pause a game for everyone first. This module runs the SAME check when
// the claim arrives: it rebuilds the call log from the public drand rounds, and keeps only the claims that match it exactly.
// Only games at or below the claim-tracking limit (worker.ts CLAIM_TRACKING_MAX_CAP) use it; bigger games store no claims at all.
import { callRoundR, checkClaims, type Claim } from "../../../packages/beacon/src/game";
import { NUMBERS, pickNumber } from "../../../packages/beacon/src/index";
import { roundEid, type EngagementCfg } from "../../../packages/beacon/src/config";

// Provenance: the randomness this module uses comes only from lifecycle.ts drandRandomnessMany, which uses fetchRound (signature-verified drand rounds) and never a value the client sent.
export interface JudgeInput {
  eid: string;
  cfg: EngagementCfg;
  claims: Claim[];
  /** The beacon round published at the moment of the claim: a call is only counted once its beacon round has happened. */
  nowRound: number;
  /** The beacon round call k of round `round` uses (already includes the organizer's pauses and holds). Null when the game stopped before it. */
  schedule: (round: number, k: number) => number | null;
  /** The drand randomness of each beacon round asked for, or null if any of them cannot be had (then the whole batch is refused, to be sent again). */
  randomnessOf: (beaconRounds: number[]) => Promise<Map<number, string> | null>;
  /** The late-joiner start for a participant: numbers called before it do not count for them (same rule as settlement). */
  countFromOf: (pid: string) => number;
}

export interface Judged { good: Claim[]; bad: Claim[] }

/** Test seam only. The hold tests post claims at times when no honest completion exists yet, so they replace the check here. Never set in production. */
let overrideForTests: ((x: JudgeInput) => Judged | null) | null = null;
export function setClaimCheckForTests(f: ((x: JudgeInput) => Judged | null) | null): void { overrideForTests = f; }

/**
 * Rebuilds the public call log for every round the claims are about, using only calls that have already happened (beacon round <= nowRound),
 * then keeps the claims that match it exactly. Returns null when a randomness round is missing: the caller must refuse and let the phone resend,
 * never accept a claim it could not check.
 */
export async function judgeClaims(x: JudgeInput): Promise<Judged | null> {
  if (overrideForTests) return overrideForTests(x);
  const rounds = [...new Set(x.claims.map((c) => c.round ?? 1))];
  // pass 1: which calls have happened, and which drand rounds they need (one fetch for all of them)
  const plan = new Map<number, { k: number; br: number }[]>();
  const needed = new Set<number>();
  for (const R of rounds) {
    const calls: { k: number; br: number }[] = [];
    for (let k = 0; k < NUMBERS; k++) {
      const br = x.schedule(R, k);
      if (br === null || br > x.nowRound) break; // stopped, or not yet called
      calls.push({ k, br }); needed.add(br);
    }
    plan.set(R, calls);
  }
  const rand = await x.randomnessOf([...needed]);
  if (!rand) return null;
  // pass 2: the log of each round, with the same round id the phone uses (roundEid: round 2 and later have their own id)
  const logs: Record<number, number[]> = {};
  const callRounds: Record<number, number[]> = {};
  for (const R of rounds) {
    const nums: number[] = [], beacon: number[] = [];
    for (const { k, br } of plan.get(R)!) {
      const rnd = rand.get(br);
      if (!rnd) return null;
      nums.push(pickNumber(roundEid(x.eid, R), k, rnd, nums));
      beacon.push(br);
    }
    logs[R] = nums;
    callRounds[R] = beacon;
  }
  const countFrom = new Map<string, number>();
  for (const c of x.claims) countFrom.set(c.pid, x.countFromOf(c.pid));
  const { good, bad } = checkClaims(x.eid, x.claims, logs, x.cfg, { countFrom, callRounds });
  return { good, bad };
}
