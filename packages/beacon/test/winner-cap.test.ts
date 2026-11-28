// 1.6.0 B-winners: the optional "winners per prize" setting (winnerCap, 4..100). Missing = today's small per-prize limits, unchanged.
// FALSIFIED BY: cap-ignored (validateCfg ignores winnerCap), default-widened (limits raised without the setting), no-previous-winner-rule
import { describe, expect, test } from "bun:test";
import { defaultCfg, maxWinnersFor, validateCfg, WINNER_CAP_MAX, type RewardLine } from "../src/config";
import { PrizeEngine } from "../src/prize-engine";

const lines = (pattern: string, n: number): RewardLine[] => Array.from({ length: n }, (_, i) => ({ pattern: pattern as any, scope: "ticket" as const, ordinal: i + 1, text: "" }));

describe("default behaviour is unchanged (no winnerCap)", () => {
  test("Line still stops at 3 winners and Blackout at 2", () => {
    expect(maxWinnersFor("line")).toBe(3);
    expect(maxWinnersFor("blackout")).toBe(2);
    expect(validateCfg({ rewards: lines("line", 3) }).ok).toBe(true);
    const r = validateCfg({ rewards: lines("line", 4) });
    expect(r.ok).toBe(false);
    expect(validateCfg({ rewards: lines("blackout", 3) }).ok).toBe(false);
  });
  test("a plain game has no winnerCap in its config", () => {
    const r = validateCfg({}); expect(r.ok && "winnerCap" in r.cfg).toBe(false);
    expect("winnerCap" in defaultCfg()).toBe(false);
  });
});

describe("with winnerCap", () => {
  test("up to 100 winners for a prize, and the 101st is refused", () => {
    const ok = validateCfg({ winnerCap: 100, rewards: lines("line", 100) });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.cfg.winnerCap).toBe(100);
    const no = validateCfg({ winnerCap: 100, rewards: lines("line", 101) });
    expect(no.ok).toBe(false);
  });
  test("a smaller cap is the limit for every prize", () => {
    expect(validateCfg({ winnerCap: 10, rewards: lines("blackout", 10) }).ok).toBe(true);
    expect(validateCfg({ winnerCap: 10, rewards: lines("blackout", 11) }).ok).toBe(false);
  });
  test("every prize may use the cap at once (room for the reward lines)", () => {
    const all = ["line", "twolines", "corners", "plus", "x", "frame", "stamp", "letterL", "letterT", "blackout"].flatMap((p) => lines(p, 100));
    expect(validateCfg({ winnerCap: 100, rewards: all }).ok).toBe(true);
    expect(validateCfg({ rewards: all }).ok).toBe(false);
  });
  test("winner N still needs winner N-1", () => {
    const gap = lines("line", 6).filter((l) => l.ordinal !== 5);
    expect(validateCfg({ winnerCap: 20, rewards: gap }).ok).toBe(false);
  });
  test("bad values are refused kindly; empty/0 clears the setting", () => {
    for (const bad of [3, 101, 4.5, "10", -1]) { const r = validateCfg({ winnerCap: bad }); expect(r.ok).toBe(false); if (!r.ok) expect(r.error).toContain("4 to 100"); }
    const set = validateCfg({ winnerCap: 12 }); expect(set.ok).toBe(true);
    if (set.ok) { const cleared = validateCfg({ winnerCap: null }, set.cfg); expect(cleared.ok && "winnerCap" in cleared.cfg).toBe(false); expect(WINNER_CAP_MAX).toBe(100); }
  });
  test("a saved cap is kept when only the rewards are changed later", () => {
    const set = validateCfg({ winnerCap: 30 }); if (!set.ok) throw new Error("x");
    const again = validateCfg({ rewards: lines("x", 25) }, set.cfg); expect(again.ok).toBe(true);
    if (again.ok) expect(again.cfg.winnerCap).toBe(30);
  });
  test("a 30-winner game is accepted and the engine builds with it", () => {
    const r = validateCfg({ winnerCap: 30, rewards: lines("line", 30) }); if (!r.ok) throw new Error(r.error);
    expect(r.cfg.rewards.length).toBe(30);
    expect(() => new PrizeEngine("e1", r.cfg)).not.toThrow();
  });
});
