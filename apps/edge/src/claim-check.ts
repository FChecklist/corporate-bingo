// Claim check at the door (1.8.7, 10 Dec 2026).
// Why this exists: a claim used to be stored and could open a claim hold before anyone checked it. Settlement only checks claims later
// (packages/beacon/src/game.ts checkClaims), so a false claim could pause a game for everyone first. This module runs the SAME check when
// the claim arrives: it rebuilds the call log from the public drand rounds, and keeps only the claims that match it exactly.
// Only games at or below the claim-tracking limit (worker.ts CLAIM_TRACKING_MAX_CAP) use it; bigger games store no claims at all.
import { callRoundR, checkClaims, type Claim } from "../../../packages/beacon/src/game";
import { NUMBERS, pickNumber } from "../../../packages/beacon/src/index";
import type { EngagementCfg } from "../../../packages/beacon/src/config";

export interface JudgeInput {
  eid: string;
  cfg: EngagementCfg;
  claims: Claim[];
  /** The beacon round published at the moment of the claim: a call is only counted once its beacon round has happened. */
  nowRound: number;
  /** The beacon round call k of round `round` uses (already includes the organizer's pauses and holds). Null when the game stopped before it. */
  schedule: (round: number, k: number) => number | null;
  /** The drand randomness of a beacon round, or null if it cannot be had (then the whole batch is refused, to be sent again). */
  randomnessOf: (beaconRound: number) => Promise<string | null>;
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
  const rounds = new Set(x.claims.map((c) => c.round ?? 1));
  const logs: Record<number, number[]> = {};
  const callRounds: Record<number, number[]> = {};
  for (const R of rounds) {
    const nums: number[] = [], beacon: number[] = [];
    for (let k = 0; k < NUMBERS; k++) {
      const br = x.schedule(R, k);
      if (br === null || br > x.nowRound) break; // stopped, or not yet called
      const rnd = await x.randomnessOf(br);
      if (!rnd) return null;
      nums.push(pickNumber(x.eid, k, rnd, nums));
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
