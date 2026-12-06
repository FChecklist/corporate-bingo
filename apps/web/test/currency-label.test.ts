import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Bingo 1.8.4: the prize currency list shows "US$" for USD (value stays "USD"), mirroring Housie 1eee13f.
const src = readFileSync(join(import.meta.dir, "..", "public", "pack", "zc-flow.js"), "utf8");

test("currency option label is US$ for USD, value stays USD", () => {
  const cur = src.match(/const CURRENCIES = (\[.*\]);/);
  const lab = src.match(/const curLabel = (\(c\) => .*);/);
  expect(cur && lab).toBeTruthy();
  const CURRENCIES = new Function(`return ${cur![1]}`)() as string[][];
  const curLabel = new Function(`return ${lab![1]}`)() as (c: string[]) => string;
  const usd = CURRENCIES.find((c) => c[0] === "USD")!;
  expect(usd[0]).toBe("USD");
  expect(curLabel(usd)).toBe("US$");
  expect(curLabel(CURRENCIES.find((c) => c[0] === "INR")!)).toBe("₹ INR");
  expect(src).toContain('el("option", { value: c[0],');
  expect(src).toContain("curLabel(c)));");
  expect(src).not.toContain('c[1].trim() + " " + c[0]));');
});
