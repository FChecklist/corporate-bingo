// REG-S1455 (owner decision 28 Dec 2026, same as Housie: a guest may invite 1 to 10; games created earlier keep 4) / REG-S0430: and the approval wait rules apply to games made from their start instant on.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { APPROVAL_RULES_FROM_MS, approvalRulesOn } from "../src/approvals";
import { INVITES_TEN_FROM_MS, maxInvitesFor } from "../src/invitecap";
import { MAX_INVITES_PER_PERSON, validateCfg } from "../../../packages/beacon/src/config";

describe("guest rules", () => {
  test("a new game allows 1 to 10, a game created before the release keeps 4, the default stays 4", () => {
    expect(MAX_INVITES_PER_PERSON).toBe(10);
    expect(maxInvitesFor({ created_ms: INVITES_TEN_FROM_MS })).toBe(10);
    expect(maxInvitesFor({ created_ms: INVITES_TEN_FROM_MS - 1 })).toBe(4);
    expect(maxInvitesFor({ created_ms: null })).toBe(4);
    const set = (per: number, maxInvites: number) => validateCfg({ invites: { on: true, per, cats: ["family"] } }, undefined, { maxInvites }).ok;
    expect([set(1, 10), set(10, 10), set(11, 10), set(0, 10)]).toEqual([true, true, false, false]);
    expect([set(4, 4), set(5, 4)]).toEqual([true, false]);
    expect((validateCfg({}) as any).cfg.invites.per).toBe(4);
  });
  test("the release time is the one written in version.json", () => {
    const v = JSON.parse(readFileSync(new URL("../../../version.json", import.meta.url), "utf8"));
    expect(INVITES_TEN_FROM_MS).toBeLessThanOrEqual(Date.parse(v.releasedAtIST)); // the invite rule keeps its own 1.10.1 time; later releases come after it
  });
  test("the console offers this game's own maximum", () => {
    const zc = readFileSync(new URL("../../web/public/zc.js", import.meta.url), "utf8");
    expect(zc).toContain("(S.info && S.info.maxInvites) || 4");
  });
  test("the wait rules are on for new games and off for older ones", () => {
    expect(APPROVAL_RULES_FROM_MS).toBeLessThan(Date.UTC(2027, 0, 1));
    expect(approvalRulesOn({ created_ms: APPROVAL_RULES_FROM_MS })).toBe(true);
    expect(approvalRulesOn({ created_ms: APPROVAL_RULES_FROM_MS - 1 })).toBe(false);
  });
});
