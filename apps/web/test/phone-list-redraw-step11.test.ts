// Step 11 audit fix: the player's page redraws every second during a game; it must wait while the country list is in use.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

test("the redraw waits while the focus is on a country list", () => {
  const z = readFileSync(join(import.meta.dir, "../public/z.js"), "utf8");
  for (const id of ["cfph-cc", "mi-phone-cc"]) expect(z).toContain(`af.id === "${id}"`);
  const list = readFileSync(join(import.meta.dir, "../public/phonefield.js"), "utf8");
  expect(list).toContain('sel.id = input.id + "-cc"');
});
