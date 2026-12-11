// Project: BINGO (Corporate Bingo) | Version: 1.8.7 | Change ID: pending | Date: 2026-12-11
// Purpose: section 8 of the Terms says a game stopped because it is outside these terms keeps its payment as
// credit. The old words "keeps no credit" conflicted with the refund sentence the owner approved for the payment
// box, so this test checks the Terms page carries the approved wording and not the old words.
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "..");
// The one legal document that buyers read at /terms.html (the page the consent box links to).
const terms = readFileSync(join(root, "apps/web/public/terms.html"), "utf8");

test("the Terms section 8 sentence says the payment stays as credit", () => {
  // Plain English: this is the approved phrase, the same words used in the payment-box sentence.
  expect(terms).toContain("the payment stays as credit");
});

test("the Terms no longer say a stopped game keeps no credit", () => {
  // Plain English: the old words contradicted the approved refund sentence, so they must not come back.
  expect(terms).not.toContain("keeps no credit");
});
