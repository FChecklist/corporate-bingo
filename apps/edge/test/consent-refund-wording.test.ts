// Project: BINGO (Corporate Bingo) | Version: unversioned on this branch | Change ID: pending | Date: 2026-12-11
// Purpose: the checkout consent box K3 must not say "there is no refund" without the exception the Terms give.
// The new words say there is no refund EXCEPT as the Terms say. The Terms (tools/legal/terms.frag.html, clause 4.3) say
// cancellation, credit and rescheduling are governed by the refund policy, and the refund policy (items 3, 5, 7, 8) gives
// the exceptions. No new refund rule is added here.
// This test checks the three copies of K3 agree: the JSON the server reads, the browser copy in consent.js, and the Terms clause.
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

const EXPECTED = "I agree to the Terms and the Refund Policy. I understand there is no refund except as the Terms say; my payment stays as credit.";

test("the server's consent text for K3 says there is no refund except as the Terms say", () => {
  const k3 = JSON.parse(read("apps/edge/src/consent-text.json")).K3.A;
  expect(k3).toBe(EXPECTED);
  expect(k3).not.toContain("there is no refund;");
});

test("the browser copy of K3 (consent.js) matches the server's text", () => {
  const js = read("apps/web/public/consent.js");
  expect(js).toContain(`K3: { A: "${EXPECTED}" }`);
});

test("the Terms clause that gives the exception is still in the Terms text", () => {
  const terms = read("tools/legal/terms.frag.html").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  expect(terms).toContain("4.3 Cancellation, credit and rescheduling are governed by the refund policy displayed on the Service, which forms part of these Terms.");
});
