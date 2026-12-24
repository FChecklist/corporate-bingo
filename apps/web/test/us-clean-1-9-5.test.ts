// Project: corporate-bingo (Corporate Bingo, group CORP_TAMBOLA). Version 1.9.5. Change: work order WO-15 (owner answer A on D-21 of 23 Dec 2026),
// branch fix/decision-bingo-us-clean-2026-12-24. Date: 2026-12-24. Not deployed.
// Purpose, in plain words: a visitor outside India (the USA market) sees US$ and no rupees, and no Diwali example, in the game console, the AI helper
// and the partner page (REG-S0910, REG-S1150). A visitor in India sees exactly what they saw before (rupees, and the Diwali choice).
//   - Console: the free game reads "US$ 0" outside India; "Diwali party" is offered only in India time; a credit row is shown in its own currency.
//   - AI helper: the guided path in a US time zone shows US$ only and has no Diwali; the AI manual's examples use a US time and no Diwali game code.
//   - Partner page: outside India the earnings table, the example and "0 to join" are in US$ only; a US$ sale on the partner's own page reads US$, not rupees.
//   - brochure.pdf is rebuilt from its source, so it carries the owner's one refund sentence (it still said "Refunds are not given").
// FALSIFIED BY: "₹ 0" for a free game in New York, "Diwali party" in a US console or US-zone AI path, "(or ₹...)" after a US$ price, a DIWALI-2026 example,
// a US$ commission shown as "₹", or the old brochure.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { newWorld, openPage, roundAt, T, type Page } from "./harness";
import { PRIZE_HOUSES } from "../../../packages/beacon/src/config";
import { goScreen, type GoCtx } from "../../edge/src/ai-go";
import { CONVERSATION, manualJson, manualText } from "../../edge/src/ai-link";

setDefaultTimeout(30_000);
const ROOT = join(import.meta.dir, "../../..");
const pub = (f: string) => readFileSync(join(ROOT, "apps/web/public", f), "utf8");
const START = roundAt(T) + 1200;
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; process.env.TZ = "Asia/Kolkata"; });

async function organizer() {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.test" }));
  return { ...w, token: s.token as string, aiKey: s.aiKey as string, aiMessage: s.aiMessage as string };
}
type O = Awaited<ReturnType<typeof organizer>>;
const ZC_SCRIPTS = "zgame.js control.js zc.js".split(" ");
/** The console as a browser in the time zone `tz` runs it (zc.js reads the zone when it loads). */
async function consoleIn(tz: string, o: O, url: string, over: Record<string, unknown> = {}) {
  process.env.TZ = tz;
  const p = await openPage(o.world, { url: "http://localhost" + url, html: "zc.html", scripts: ZC_SCRIPTS, session: { "cbz-org": o.token, "cbz-aimsg": o.aiMessage, "cbz-email": "boss@acme.test" }, afterLoad: (win: any, f: string) => {
    if (f === "zgame.js" && win.ZG && !win.ZG.PRIZE_HOUSES) win.ZG.PRIZE_HOUSES = PRIZE_HOUSES;
    if (f !== "control.js") return;
    const real = win.fetch;
    win.fetch = async (input: any, init?: any) => { const u = new URL(String(input), "http://localhost"); const h = over[u.pathname]; return h !== undefined ? new Response(JSON.stringify(h), { status: 200, headers: { "content-type": "application/json" } }) : real(input, init); };
  } });
  open.push(p); return p;
}
const occChips = (p: Page) => [...p.win.document.querySelectorAll('[data-ck="occ"]')].map((e: any) => e.textContent.trim());

describe("WO-15 console: US$ and no Diwali outside India; India unchanged (D-21 A)", () => {
  test("in New York: no Diwali chip, the free game costs US$ 0, and no step shows a rupee sign", async () => {
    const o = await organizer(); await o.api("POST", "/api/z", { id: "US-FREE", startRound: START, callSeconds: 9, cap: 10 }, o.aiKey);
    const p = await consoleIn("America/New_York", o, "/zc?e=US-FREE"); await p.waitFor((x) => /Hello/.test(x));
    expect(occChips(p)).toEqual(["Team event", "Holiday party", "All-hands opener", "New-hire welcome", "Customer event", "Friday team break", "Family day", "Other"]);
    p.click('.zc-dot[data-open="7"]'); await p.waitFor((x) => /A game for 10 people or fewer costs/.test(x));
    expect(p.text()).toContain("A game for 10 people or fewer costs US$ 0.");
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) { p.click(`.zc-dot[data-open="${n}"]`); expect([n, p.html().includes("₹")]).toEqual([n, false]); }
    expect(p.errors).toEqual([]);
  });
  test("in India: the Diwali chip and ₹ 0 stay, exactly as before", async () => {
    const o = await organizer(); await o.api("POST", "/api/z", { id: "IN-FREE", startRound: START, callSeconds: 9, cap: 10 }, o.aiKey);
    const p = await consoleIn("Asia/Kolkata", o, "/zc?e=IN-FREE"); await p.waitFor((x) => /Hello/.test(x));
    expect(occChips(p)).toContain("Diwali party");
    p.click('.zc-dot[data-open="7"]'); await p.waitFor((x) => /A game for 10 people or fewer costs/.test(x));
    expect(p.text()).toContain("A game for 10 people or fewer costs ₹ 0.");
  });
  test("the gift card hint has no rupee example outside India", () => {
    expect(pub("zc.js")).toContain('["voucher", "Gift card", "", inIndia() ? "Amount, for example $25 or ₹ 1000" : "Amount, for example $25"]');
  });
  test("Your account: a credit from a US$ payment reads US$, a rupee credit reads rupees", async () => {
    const o = await organizer(); const exp = Date.parse("2027-06-14T12:00:00-04:00"), made = Date.parse("2026-06-14T12:00:00-04:00");
    const p = await consoleIn("America/New_York", o, "/zc", { "/api/org/credit": { activeTotalInr: 0, nextExpiryMs: null, credits: [
      { id: "c1", amountInr: 51, remainingInr: 17, createdMs: made, expiresMs: exp, status: "active", sourceGame: "OLD-1", uses: [], currency: "USD" },
      { id: "c2", amountInr: 2399, remainingInr: 2399, createdMs: made, expiresMs: exp, status: "active", sourceGame: "OLD-2", uses: [], currency: "INR" }] } });
    await p.waitFor((x) => /Your credit/.test(x));
    const t = p.$("#creditsblock")!.textContent as string;
    expect(t).toContain("US$ 17 of US$ 51"); expect(t).not.toContain("₹ 17"); expect(t).toContain("₹ 2,399.00");
  });
});

describe("WO-15 AI helper: a US time zone gets US$ only and no Diwali; India time keeps both (D-21 A)", () => {
  const ctx: GoCtx = { base: "http://localhost/ai/k", origin: "http://localhost", now: T, api: async () => ({ status: 500, json: {} }) };
  const q = (o: Record<string, string>) => new URLSearchParams(o);
  const all = (s: { say: string; choices: { label: string }[] }) => [s.say, ...s.choices.map((c) => c.label)].join("\n");
  test("the occasion, size and read-back screens in US Eastern time", async () => {
    const at = { z: "et", d: "2026-10-03", t: "1600" };
    const occ = await goScreen(ctx, "occ", q(at)); expect(all(occ)).not.toMatch(/diwali/i); expect(occ.choices.some((c) => c.label === "Holiday party")).toBe(true);
    const size = await goScreen(ctx, "size", q({ ...at, o: "holiday" })); expect(all(size)).not.toContain("₹"); expect(all(size)).toContain("Up to 250 people: US$ 51");
    const back = await goScreen(ctx, "review", q({ ...at, o: "diwali", c: "250" })); expect(all(back)).not.toMatch(/diwali|₹/i); expect(all(back)).toContain("People: up to 250 (US$ 51)");
  });
  test("India time keeps the Diwali choice and the rupee price first", async () => {
    const at = { z: "in", d: "2026-10-03", t: "1600" };
    expect(all(await goScreen(ctx, "occ", q(at)))).toContain("Diwali party");
    expect(all(await goScreen(ctx, "review", q({ ...at, o: "diwali", c: "250" })))).toContain("People: up to 250 (₹3,499 (about US$ 51))");
  });
  test("the AI manual has no Diwali example and shows the schedule call with a US time", () => {
    const key = "cba_" + "a".repeat(48);
    for (const t of [manualText("http://localhost", key, "ai", T), JSON.stringify(manualJson("http://localhost", key, "ai", T)), CONVERSATION.join("\n")]) expect(t).not.toMatch(/diwali/i);
    expect(manualText("http://localhost", key, "ai", T)).toContain("z/schedule?at=2026-10-20T16:00:00-04:00&tz=America/New_York");
  });
});

describe("WO-15 partner page: US$ only outside India (D-21 A)", () => {
  const partner = async (o: O, cur: "USD" | "INR", me?: unknown) => {
    const p = await openPage(o.world, { url: "http://localhost/partner.html", html: "partner.html", scripts: ["common.js", "consent.js", "partner.js"], afterLoad: (win: any, f: string) => {
      if (f !== "keep.js") return;
      win.document.cookie = "cb-ipcur=" + cur;
      if (!me) return;
      win.localStorage.setItem("cbz-pkey", "k".repeat(40));
      const real = win.fetch;
      win.fetch = async (input: any, init?: any) => (new URL(String(input), "http://localhost").pathname === "/api/partner/me" ? new Response(JSON.stringify(me), { status: 200, headers: { "content-type": "application/json" } }) : real(input, init));
    } });
    open.push(p); return p;
  };
  test("a visitor outside India: the table, the top figure, the calculator, the example and '0 to join' are in US$, with no rupee sign", async () => {
    const o = await organizer(); const p = await partner(o, "USD"); const doc = p.win.document;
    const rows = [...doc.querySelectorAll("#earn-table .rrow:not(.rh)")].map((r: any) => r.textContent.replace(/\s+/g, " "));
    expect(rows.length).toBe(8); expect(rows[0]).toContain("US$ 34"); expect(rows[0]).toContain("US$ 17");
    expect(rows.join(" ")).not.toContain("₹");
    (doc.getElementById("calc-n") as any).value = "4"; (doc.getElementById("calc-pack") as any).value = "0"; (doc.getElementById("calc-n") as any).dispatchEvent(new p.win.Event("input"));
    expect(doc.getElementById("calc-out")!.textContent).toBe("US$ 68");
    expect(doc.getElementById("top-earn")!.textContent).toBe("US$ 210");
    expect(["ex-cup", "ex-first", "ex-repeat", "join-zero"].map((id) => doc.getElementById(id)!.textContent)).toEqual(["US$ 34", "US$ 17", "US$ 6.80", "US$ 0"]);
    expect(doc.getElementById("calc-pack")!.textContent).not.toContain("₹");
  });
  test("a visitor in India sees rupees and US$ side by side, as before", async () => {
    const o = await organizer(); const p = await partner(o, "INR"); const doc = p.win.document;
    expect(doc.getElementById("ex-cup")!.textContent).toBe("₹2,399"); expect(doc.getElementById("join-zero")!.textContent).toBe("₹0");
    (doc.getElementById("calc-n") as any).value = "4"; (doc.getElementById("calc-pack") as any).value = "0"; (doc.getElementById("calc-n") as any).dispatchEvent(new p.win.Event("input"));
    expect(doc.getElementById("calc-out")!.textContent).toBe("₹4,798 / US$ 68");
  });
  test("the partner's own page: a US$ sale reads US$, a rupee sale reads rupees, and the US$ earnings are counted", async () => {
    const o = await organizer();
    const me = { code: "ABCD2345", name: "Test Partner", state: "active", link: "http://localhost/?ref=ABCD2345", attributionDays: 30, rateAnnounced: true, rate: 0.5, repeatRate: 0.5,
      totals: { sales: 2, accruedInr: 1199.5, paidInr: 0, waitingForRate: 0, blocked: 0 },
      sales: [{ date: T, pack: 250, currency: "USD", status: "accrued", reason: null, amount: 25.5 }, { date: T, pack: 100, currency: "INR", status: "accrued", reason: null, amount: 1199.5 }] };
    const p = await partner(o, "USD", me);
    const dash = () => String(p.win.document.getElementById("dash")?.textContent ?? "").replace(/\s+/g, " ");
    for (let i = 0; i < 100 && !/Your sales/.test(dash()); i++) await new Promise((r) => setTimeout(r, 40));
    const cells = [...p.win.document.querySelectorAll("#dash table tr td:last-child")].map((e: any) => e.textContent);
    expect(cells).toEqual(["US$ 25.50", "₹1,199.5"]);
    expect(dash()).toContain("₹1,199.5 · US$ 25.50");
  });
});

describe("WO-15 brochure.pdf is rebuilt from its source (D-21 A)", () => {
  test("the PDF carries the owner's one refund sentence and no 'Refunds are not given'", async () => {
    const LIB = join(ROOT, "apps/web/public/vendor/pdfjs");
    const lib: any = await import(pathToFileURL(join(LIB, "pdf.min.mjs")).href);
    lib.GlobalWorkerOptions.workerSrc = pathToFileURL(join(LIB, "pdf.worker.min.mjs")).href;
    const doc = await lib.getDocument({ data: new Uint8Array(readFileSync(join(ROOT, "apps/web/public/brochure.pdf"))), useSystemFonts: true }).promise;
    const text = (await (await doc.getPage(1)).getTextContent()).items.map((x: any) => x.str).join(" ").replace(/\s+/g, " ").replace(/\s+([,.;?])/g, "$1");
    expect(text).not.toContain("Refunds are not given");
    expect(text).toContain("A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full.");
  });
});
