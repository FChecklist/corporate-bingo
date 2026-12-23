// Project: corporate-bingo (Corporate Bingo). Version 1.8.13. Change: audit fix E3 (REG-S0509), 23 Dec 2026.
// Purpose: every ordinal the game shows is right in English: 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th, then 21st, 22nd, 23rd, 101st, 111th.
// Before this fix every helper said "21th", "22th" and "23th" (and the console's prize list stopped at "10th").
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rankName } from "../../../packages/beacon/src/game";
import { ordinalName } from "../../../packages/shared/src/bingo-card";

const ROOT = join(import.meta.dir, "../../..");
const rd = (f: string) => readFileSync(join(ROOT, f), "utf8");
const WANT: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 10: "10th", 11: "11th", 12: "12th", 13: "13th", 21: "21st", 22: "22nd", 23: "23rd", 24: "24th", 30: "30th", 101: "101st", 111: "111th", 112: "112th", 122: "122nd" };

/** Takes one arrow function out of a source file (the text between "const NAME = " and the line's ";") and makes it callable. */
const pick = (file: string, decl: RegExp): ((n: number) => string) => {
  const m = rd(file).match(decl);
  if (!m) throw new Error("not found in " + file);
  return new Function("return " + m[1])() as (n: number) => string;
};

describe("E3: ordinals are right everywhere (21st, 22nd, 23rd)", () => {
  /** The two server helpers are typed (n: number): take the expression after "=>" and make it a function of n. */
  const server = (file: string) => new Function("n", "return " + rd(file).match(/const ord = \(n: number\) => ([^;]+);/)![1]) as (n: number) => string;
  const cases: [string, (n: number) => string][] = [
    ["packages/beacon/src/game.ts rankName", rankName],
    ["packages/shared/src/bingo-card.ts ordinalName", ordinalName],
    ["apps/web/public/z.js ordinalName", pick("apps/web/public/z.js", /const ordinalName = (\(k\) => [^;]+);/)],
    ["apps/web/public/big.js ORD", pick("apps/web/public/big.js", /const ORD = (\(k\) => [^;]+);/)],
    ["apps/web/public/zc.js ord (prize list)", pick("apps/web/public/zc.js", /const ord = (\(n\) => [^;]+);/)],
    ["apps/edge/src/gamelog.ts ord", server("apps/edge/src/gamelog.ts")],
    ["apps/edge/src/lifecycle.ts ord", server("apps/edge/src/lifecycle.ts")],
  ];
  for (const [name, fn] of cases) {
    test(name, () => { for (const [n, s] of Object.entries(WANT)) expect([n, fn(Number(n))]).toEqual([n, s]); });
  }
  test("the console's line label (zc.js lineLabel) and the served game script (zgame.js) carry the same rule", () => {
    expect(rd("apps/web/public/zc.js")).not.toMatch(/s\.ordinal \+ "th"/);
    const zg = rd("apps/web/public/zgame.js");
    expect(zg).not.toMatch(/\["","1st","2nd","3rd"\]\[\$\]\?\?`\$\{\$\}th`/);
    expect(zg).toContain('$%100>=11&&$%100<=13?"th":["th","st","nd","rd"][$%10]??"th"');
  });
});
