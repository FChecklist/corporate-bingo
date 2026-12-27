// REG-S1455 / REG-S0430 (owner answer A on D-26): a guest may invite 1 to 4 people, and the approval wait rules apply to games made from their start instant on.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { APPROVAL_RULES_FROM_MS, approvalRulesOn } from "../src/approvals";
import { MAX_INVITES_PER_PERSON } from "../../../packages/beacon/src/config";

describe("guest rules", () => {
  test("the invite cap is 4 and the console offers no more than 4", () => {
    expect(MAX_INVITES_PER_PERSON).toBe(4);
    const zc = readFileSync(new URL("../../web/public/zc.js", import.meta.url), "utf8");
    expect(zc).toContain('[1, 2, 3, 4].map((n) => [String(n), String(n)]))}${grp("cats"');
  });
  test("the wait rules are on for new games and off for older ones", () => {
    expect(APPROVAL_RULES_FROM_MS).toBeLessThan(Date.UTC(2027, 0, 1));
    expect(approvalRulesOn({ created_ms: APPROVAL_RULES_FROM_MS })).toBe(true);
    expect(approvalRulesOn({ created_ms: APPROVAL_RULES_FROM_MS - 1 })).toBe(false);
  });
});
