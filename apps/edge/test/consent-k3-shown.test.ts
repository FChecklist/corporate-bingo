// Project: BINGO (Corporate Bingo) | Version: 1.8.6 | Change ID: pending | Date: 2026-12-11
// Purpose: two checks on the payment-step box (K3). (1) the checkout shows the approved sentence, word for word.
// (2) the proof the server keeps is the hash of exactly that shown sentence, not of the generic notice line.
// FALSIFIED BY: the K3 sentence removed from consent.js's html(); wordingHash going back to hashing NOTICE_TEXT for K3.
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import { shownText, wordingHash } from "../src/consent";
import { NOTICE_TEXT } from "../../../vendor/game-core/packages/wording/src/consent";

const APPROVED = "I agree to the Terms and the Refund Policy. I understand there is no refund except as the Terms say; my payment stays as credit.";

// Plain-English helper: renders the browser copy of the notice (consent.js) exactly as the checkout page does.
const renderK3 = () => {
  const win: any = new Window({ url: "http://localhost/", settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
  new Function("window", "document", readFileSync(new URL("../../web/public/consent.js", import.meta.url), "utf8")).call(win, win, win.document);
  const host = win.document.createElement("div");
  host.innerHTML = win.CBConsent.html("K3");
  win.document.body.appendChild(host);
  return host;
};

describe("K3 checkout shows the approved sentence", () => {
  test("the consent block on the payment step shows exactly the approved sentence", () => {
    const host = renderK3();
    // Plain English: the sentence has its own element, so a test can read exactly what the buyer sees.
    const shown = host.querySelector('[data-cbc-text="K3"]');
    expect(shown).not.toBeNull();
    expect(shown!.textContent).toBe(APPROVED);
  });

  test("the approved sentence is the one the server checks (consent-text.json) and the one the Terms table quotes", () => {
    const serverText = JSON.parse(readFileSync(new URL("../src/consent-text.json", import.meta.url), "utf8")).K3.A;
    const terms = readFileSync(new URL("../../../tools/legal/terms.frag.html", import.meta.url), "utf8");
    expect(serverText).toBe(APPROVED);
    expect(terms).toContain(APPROVED);
  });
});

describe("K3 recorded proof is the hash of the displayed text", () => {
  test("the text the server hashes for K3 is the sentence on the page, not the generic notice", () => {
    expect(shownText("K3")).toBe(APPROVED);
    expect(shownText("K3")).not.toBe(NOTICE_TEXT);
  });

  test("the recorded hash equals sha256 of the text the buyer sees in the consent block", async () => {
    const host = renderK3();
    const displayed = host.querySelector('[data-cbc-text="K3"]')!.textContent!;
    const expected = createHash("sha256").update(displayed, "utf8").digest("hex");
    expect(await wordingHash("K3")).toBe(expected);
  });

  test("other points keep the notice-line fingerprint (only K3 changed)", async () => {
    const expected = createHash("sha256").update(NOTICE_TEXT, "utf8").digest("hex");
    expect(await wordingHash("K1")).toBe(expected);
  });
});
