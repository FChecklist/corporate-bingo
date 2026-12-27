// Project: corporate-bingo (Corporate Bingo). Version 1.9.1. Change: owner decision of 23 Dec 2026 (answer A), branch
// feat/no-tickbox-confirmations-2026-12-23-bingo. Date: 23 Dec 2026.
// Purpose: owner rule "No tick boxes or agree buttons anywhere; only a Terms link", applied to the confirmations in the
// console and the join flow. This guard reads every product script and page under apps/web/public (the vendored pdf.js
// copy is left out: it is not our code) and fails when it finds
//   1. a tick box that asks someone to agree or confirm (a checkbox marked as an agreement box, a required checkbox,
//      or a checkbox whose line talks about agreeing, consent or confirming), or
//   2. agree wording: "I agree", "I accept", "I understand", "I confirm", "I have read and agree", "tick the box",
//      "tick the agreement", "Allow to agree", "agree to join", or a button labelled Accept / Agree / I understand.
// A tick box that is a CHOICE (pick a prize, "Prize given", "hide guest names") is not a confirmation and is not
// flagged; whether those choices should also become buttons is an owner question (see the pull request).
// The allow-list below is explicit. Each entry names the file, the exact words, and why they may stay. An entry that
// no longer matches anything fails too, so the list cannot go stale.
// FALSIFIED BY: a tick box or "I agree" line put back in any product file (the checker tests below prove it is caught).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const PUB = join(import.meta.dir, "../public");
const SKIP_DIRS = new Set(["vendor"]); // third-party code (pdf.js), not product code
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (SKIP_DIRS.has(e.name) ? [] : walk(join(d, e.name))) : /\.(js|mjs|html)$/.test(e.name) ? [join(d, e.name)] : []);

/** Agree wording the owner rule forbids on screen. */
const AGREE = [
  /\bI (agree|accept|understand|confirm)\b/i,
  /\bI have read and agree\b/i,
  /\btick (the|this) box\b/i,
  /\btick to (agree|confirm|continue|join)\b/i,
  /\b(un)?ticked agreements?\b|\btick the agreements?\b/i,
  /\bbox ticked\b/i,
  /\bAllow to agree\b|\bagree to join\b/i,
  />\s*(Accept|I agree|Agree|I understand|OK, I understand)\b[^<]{0,40}</,
];
/** A tick box that is a confirmation, not a choice. */
const CONFIRM_BOX = (line: string) =>
  /checkbox/i.test(line) && /data-box|\brequired\b|agree|consent|confirm|understand|\baccept\b/i.test(line);

type Allowed = { file: string; words: string; kind: "payment-consent" | "consent-record-owner-decision"; why: string };
/** The explicit allow-list. Payment consent is the one permanent entry; the rest wait for the owner's answer. */
const ALLOW: Allowed[] = [
  { file: "consent.js", words: 'K3: { A: "I agree to the Terms and the Refund Policy.', kind: "payment-consent",
    why: "The payment consent (K3). It is shown at the pay step and its hash is the proof the server keeps (apps/edge/src/consent.ts, apps/edge/src/pay.ts). Owner order: do not touch." },
  { file: "consent.js", words: 'A: "I have read and agree to the Terms & Conditions, the Privacy Policy and the Refund Policy."', kind: "consent-record-owner-decision",
    why: "K1 record wording. Not shown on screen (the screen shows the Terms link line); it must equal apps/edge/src/consent-text.json (apps/edge/test/consent.test.ts). OWNER-DECISION OD-TB-1." },
  { file: "consent.js", words: 'B: "I confirm: participants pay nothing to play.', kind: "consent-record-owner-decision",
    why: "K1 record wording, as above. OWNER-DECISION OD-TB-1." },
  { file: "consent.js", words: 'K2: { A: "I have read and agree to the Terms & Conditions and the Privacy Policy."', kind: "consent-record-owner-decision",
    why: "K2 record wording, as above. OWNER-DECISION OD-TB-1." },
  { file: "consent.js", words: 'A: "I agree that my name (and my mobile number, only if this game asks for it)', kind: "consent-record-owner-decision",
    why: "K4 record wording (the participant notice), as above. OWNER-DECISION OD-TB-1." },
];

type Hit = { file: string; line: number; text: string; why: "agree-wording" | "confirmation-tick-box" };
/** Every forbidden hit in one file's text. */
export const scan = (file: string, src: string): Hit[] => {
  const out: Hit[] = [];
  src.split(/\r?\n/).forEach((text, i) => {
    if (CONFIRM_BOX(text)) out.push({ file, line: i + 1, text, why: "confirmation-tick-box" });
    else if (AGREE.some((re) => re.test(text))) out.push({ file, line: i + 1, text, why: "agree-wording" });
  });
  return out;
};
const allowedBy = (h: Hit) => ALLOW.find((a) => a.file === h.file && h.why === "agree-wording" && h.text.includes(a.words));

const files = walk(PUB).map((p) => ({ file: relative(PUB, p).replace(/\\/g, "/"), src: readFileSync(p, "utf8") }));

describe("the checker itself (so a pass means something)", () => {
  test("it catches a confirmation tick box and agree wording, and lets a choice box and the Terms line through", () => {
    expect(scan("x.js", `<label><input type="checkbox" data-box="A"> Terms</label>`).map((h) => h.why)).toEqual(["confirmation-tick-box"]);
    expect(scan("x.js", `<input type="checkbox" id="ok" required> Tick to confirm`).length).toBe(1);
    expect(scan("x.js", `"I agree to the rules"`).map((h) => h.why)).toEqual(["agree-wording"]);
    expect(scan("x.js", `'<button>OK, I understand</button>'`).length).toBe(1);
    expect(scan("x.js", `<button id="go">Accept and continue</button>`).length).toBe(1);
    expect(scan("x.js", `d: ["Tick the box and press the confirm button at each step."]`).length).toBe(1);
    expect(scan("x.js", `return x.tick ? "tick the agreement" : ""`).length).toBe(1);
    expect(scan("x.js", `<label class="zc-check"><input type="checkbox" data-given="1"> Prize given</label>`)).toEqual([]);
    expect(scan("x.js", `By continuing, you agree to the <a href="/terms">Terms and Conditions</a>`)).toEqual([]);
    expect(scan("x.html", `<h1>Acceptable use and Legal Disclaimer</h1>`)).toEqual([]);
    expect(scan("x.js", `<button type="button" id="go">Continue</button>`)).toEqual([]);
  });
});

describe("no tick-box confirmations and no agree wording in the product (owner decision 23 Dec 2026, answer A)", () => {
  test("it reads the real product files (console, join, guide, consent)", () => {
    const names = files.map((f) => f.file);
    for (const f of ["zc.js", "z.js", "guide.js", "consent.js", "pack/zc-flow.js", "pack/runbar.js"]) expect(names).toContain(f);
  });
  test("every hit outside the allow-list fails, with its file and line", () => {
    const bad = files.flatMap((f) => scan(f.file, f.src)).filter((h) => !allowedBy(h)).map((h) => `${h.file}:${h.line} ${h.why}: ${h.text.trim().slice(0, 120)}`);
    expect(bad).toEqual([]);
  });
  test("the allow-list is explicit, documented, and every entry still matches (no stale entries)", () => {
    for (const a of ALLOW) {
      expect(a.why.length).toBeGreaterThan(20);
      const f = files.find((x) => x.file === a.file);
      expect([a.words, !!f && f.src.includes(a.words)]).toEqual([a.words, true]);
    }
    expect(ALLOW.filter((a) => a.kind === "payment-consent").map((a) => a.words)).toEqual(['K3: { A: "I agree to the Terms and the Refund Policy.']);
  });
  test("the help that explains a greyed-out button never asks anyone to tick an agreement", () => {
    const g = files.find((f) => f.file === "guide.js")!.src;
    expect(g).not.toContain("data-box");
    expect(g).not.toMatch(/tick the agreement/i);
    expect(g).toContain('d: ["Press the confirm button at each step."]');
  });
});
