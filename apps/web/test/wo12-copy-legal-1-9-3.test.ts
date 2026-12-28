// Project: corporate-bingo (Corporate Bingo, group CORP_TAMBOLA). Version 1.9.3. Change: work order WO-12 (owner answers A on D-05, D-06, D-07, D-12 of 23 Dec 2026),
// branch fix/decision-bingo-copy-legal-2026-12-23. Date: 2026-12-23. Not deployed.
// Purpose, in plain words:
//   1. Refund (D-06 A; REG-S0361, REG-S0499, REG-S1740, P1-REFUND-8, P1-REFUND-ONE): every place that tells a customer what happens to the money uses the owner's one
//      sentence, word for word, after the cancel rule: "A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full."
//      No blunt "no refund" line is left on a customer path. The recorded consent sentence K3 is NOT changed (owner answer A: consent sentences stay as they are for now).
//   2. Free wording (D-05 A; REG-S1000): only "Free up to 10 people"; the console no longer calls the free game a "demo game". Rehearsals stay 3, after payment (REG-S0372).
//   (The footer without the mobile, REG-S1360, is NOT built here: it would write the phone number into new lines; it is an owner question.)
// FALSIFIED BY: the old 5 Dec "Moneypenny Credits ... same kind, same currency" wording, "Refunds are not given", "instead of a refund", "3 such games in 24 hours",
// or "Start a demo game".
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { MONEYPENNY_CREDIT_LINE } from "../../edge/src/console-words";
import { NO_REFUND_LINE } from "../../edge/src/credit";
import { INVOICE_TERMS } from "../../../packages/billing/src/index";
import { REHEARSAL_MAX, REHEARSAL_PEOPLE } from "../../edge/src/rehearsal";

const ROOT = join(import.meta.dir, "../../..");
const PUB = join(ROOT, "apps/web/public");
const rd = (p: string) => readFileSync(join(ROOT, p), "utf8");
const pub = (f: string) => readFileSync(join(PUB, f), "utf8");
const visible = (h: string) => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return n === "node_modules" || n === "vendor" || n === "test" ? [] : statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (p: string) => p.slice(ROOT.length + 1).split(String.fromCharCode(92)).join("/");

const OWNER = "A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full.";
const LINE = "A paid game can be cancelled until its start time. " + OWNER;
/** Every file a customer's words come from: the pages and their scripts, the Worker (e-mails, errors, AI texts), the shared packages and the page builders. Release history is not read. */
const SOURCES = [...walk(PUB), ...walk(join(ROOT, "apps/edge/src")), ...walk(join(ROOT, "packages")).filter((f) => /[\\/]src[\\/]/.test(f)), ...walk(join(ROOT, "apps/web/tools")), join(ROOT, "tools/make-legal-pages.mjs")]
  .filter((f) => /\.(html|js|mjs|ts|py|txt)$/.test(f) && !/releases\.json$/.test(f));

describe("WO-12 refund: the owner's one sentence, and no blunt no-refund line (D-06 A)", () => {
  test("the server's sentence (e-mails, cancel answers) is the cancel rule plus the owner's sentence, word for word", () => {
    expect(MONEYPENNY_CREDIT_LINE).toBe(LINE);
    expect(NO_REFUND_LINE).toBe("A paid game can be cancelled until its start time. A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full."); // 28 Dec 2026: mails about credit the game itself holds
    expect(INVOICE_TERMS.some((t) => t.includes("A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full."))).toBe(true); // invoices come only from the old checkout, where the game holds the credit
  });
  test("the old wording and the blunt lines are gone from every customer source", () => {
    const BAD = ["Moneypenny Credits for a new game of the same kind", "Refunds are not given", "refunds are not given", "instead of a refund", "3 such games in 24 hours"];
    expect(SOURCES.length).toBeGreaterThan(150);
    const hits = SOURCES.flatMap((f) => { const t = readFileSync(f, "utf8"); return BAD.filter((b) => t.includes(b)).map((b) => `${rel(f)}: ${b}`); });
    expect(hits).toEqual([]);
  });
  test("the pages, the console and the AI texts carry the owner's sentence", () => {
    for (const f of ["terms.html", "partner-terms.html", "index.html", "guide.html", "trust.html"]) expect([f, visible(pub(f)).includes(OWNER)]).toEqual([f, true]);
    const zc = pub("zc.js"); expect(zc).toContain(`const CREDIT_LINE = "${LINE}";`); expect(zc).toContain(`["Can you get a refund?", "${LINE}"]`);
    for (const f of ["apps/edge/src/ai-facts.ts", "apps/edge/src/ai-link.ts", "apps/edge/src/ai-functions.ts"]) expect([f, rd(f).includes(OWNER)]).toEqual([f, true]);
  });
  test("Terms 2.3 is headed 'Credit' and holds the sentence; the recorded consent sentence K3 is unchanged (owner answer A: consent sentences stay)", () => {
    const t = pub("terms.html");
    expect(t).toContain('<a href="#payments-credit">2.3 Credit</a>'); expect(t).toContain("<h3>2.3 Credit</h3>");
    const s = /<section id="payments-credit">([\s\S]*?)<\/section>/.exec(t)![1]!; expect(visible(s)).toContain(LINE);
    const k3 = "I agree to the Terms and the Refund Policy. I understand there is no refund except as the Terms say; my payment stays as credit.";
    expect(JSON.parse(rd("apps/edge/src/consent-text.json")).K3.A).toBe(k3); expect(pub("consent.js")).toContain(`K3: { A: "${k3}" }`);
  });
});

describe("WO-12 free wording: only 'Free up to 10 people'; rehearsals after payment (D-05 A)", () => {
  test("Terms 2.1 says only 'Free up to 10 people.'", () => {
    const s = visible(/<section id="payments-what">([\s\S]*?)<\/section>/.exec(pub("terms.html"))![1]!);
    expect(s).toContain("Free up to 10 people."); expect(s).not.toMatch(/such games|in 24 hours|demo/i);
  });
  test("the console calls the free game 'Free up to 10 people', never a demo game", () => {
    const zc = pub("zc.js");
    for (const b of ["Start a demo game", "Start your demo game", "Demo game, 10 people", "A demo game is a real game"]) expect([b, zc.includes(b)]).toEqual([b, false]);
    expect(zc).toContain('id="mkdemo">Free up to 10 people</button>');
    expect(zc).toContain("Choose 'Free up to 10 people' for a real game with nothing to pay.");
  });
  test("rehearsals stay three, for up to 20 people, and only in a paid game (kept, not changed)", () => {
    expect(REHEARSAL_MAX).toBe(3); expect(REHEARSAL_PEOPLE).toBe(20);
    expect(rd("apps/edge/src/rehearsal.ts")).toContain('return json({ error: NOT_PAID_MSG, code: "not-paid" }, 402);');
  });
});
