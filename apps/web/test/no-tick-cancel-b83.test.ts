// Project: corporate-bingo (Corporate Bingo). Version 1.8.13. Change: audit fix B83 (REG-S0408), 23 Dec 2026.
// Purpose: owner rule "no tick boxes and no Accept button; only a Terms link". The cancel steps in the console had a
// "Tick to confirm" box at the 2nd confirmation. It is gone: the three confirmations are three plain buttons.
// (The full click-through with the real Worker is in pages.test.ts, "Cancel game (real Worker)".)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const zc = readFileSync(join(import.meta.dir, "../public/zc.js"), "utf8");

describe("B83: no tick box in the cancel steps", () => {
  test("the 2nd cancel confirmation has no tick box and its Submit button is never held back by one", () => {
    expect(zc).not.toMatch(/Tick to confirm/i);
    expect(zc).not.toContain('id="cancelagree"');
    expect(zc).not.toContain("S.cancel.agree");
    const step2 = zc.slice(zc.indexOf("else if (n === 2) inner = "), zc.indexOf("else if (n === 2) inner = ") + 900);
    expect(step2).toContain('id="cancel2"');
    expect(step2).not.toContain('type="checkbox"');
    expect(step2).not.toMatch(/id="cancel2"[^>]*disabled/);
  });
  test("no Accept button anywhere in the console", () => {
    expect(zc).not.toMatch(/>\s*Accept\s*</);
  });
});
