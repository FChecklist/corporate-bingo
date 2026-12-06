// 1.8.2 (owner rule, 5 Dec 2026): every game is paid only through the console; and three small known bugs (NOW.md "Bingo 1.8.2").
// FALSIFIED BY: common.js loading checkout.razorpay.com; the service worker still on cb-game-v33; "Family and friends" or "Where do your people play?" without Completed after a good Save;
// the new flow rebuilding the date box when a new day is picked; the pay page showing a pay button or pay link while the status is unknown, or its own pay screen when the console takes payment.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { openPage, roundAt, T, type Page } from "./harness";
import { KIT, draftOnly, organizer, type O } from "./pay-helpers";
import { PRIZE_HOUSES } from "../../../packages/beacon/src/config";

setDefaultTimeout(60_000);
const PUB = join(import.meta.dir, "../public");
const TRY = "The system is still checking how this game is paid. Please try again in a moment.";
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });
const until = async (cond: () => boolean, ms = 20000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 50)); } };

describe("no own payment window", () => {
  test("common.js never loads Razorpay's checkout script", () => {
    expect(readFileSync(join(PUB, "common.js"), "utf8")).not.toContain("checkout.razorpay.com");
  });
});

describe("the service worker's saved copy is renewed", () => {
  test("cache name is cb-game-v34 (was v33 since 2 Nov while zc.js changed)", () => {
    const m = /const CACHE = "cb-game-v(\d+)"/.exec(readFileSync(join(PUB, "zsw.js"), "utf8"));
    expect(m).not.toBeNull(); expect(Number(m![1])).toBeGreaterThanOrEqual(34);
  });
});

describe("the two switch questions in step 2 show Completed after a good Save", () => {
  test("Family and friends (inv) and Where do your people play? (room)", async () => {
    const o = await organizer();
    expect((await o.api("POST", "/api/z", { id: "QM-SW1", startRound: roundAt(T) + 1200, callSeconds: 12, cap: 100 }, o.aiKey)).status).toBe(200);
    const afterLoad = (win: any, f: string) => { if (f === "zgame.js" && win.ZG && !win.ZG.PRIZE_HOUSES) win.ZG.PRIZE_HOUSES = PRIZE_HOUSES; };
    const p = await openPage(o.world, { url: "http://localhost/zc?e=QM-SW1", html: "zc.html", scripts: ["zgame.js", "control.js", "zc.js"], session: { "cbz-org": o.token, "cbz-email": "boss@acme.com" }, afterLoad });
    open.push(p); await p.waitFor((x) => /Hello/.test(x));
    p.click('.zc-dot[data-open="2"]'); await until(() => !!p.$("#f-cap"));
    expect(p.$('[data-qmw="inv"]')).not.toBeNull(); expect(p.$('[data-qmw="room"]')).not.toBeNull(); // a place for the mark beside each switch
    p.click('[data-save="2"]');
    await until(() => !p.$('[data-save="2"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-cap")) { const b = p.$('.zc-dot[data-open="2"]') || p.$('.zc-sech[data-open="2"]'); if (b) b.click(); } return !!p.$('.zc-qm-ok[data-qm="cap"]'); });
    expect(p.$('.zc-qm-ok[data-qm="inv"]')?.textContent).toContain("Completed");
    expect(p.$('.zc-qm-ok[data-qm="room"]')?.textContent).toContain("Completed");
  });
});

describe("new flow (?flow=new): a new day changes the step in place", () => {
  function flow() {
    const win: any = new Window({ url: "http://localhost/zc.html?flow=new" });
    win.document.body.innerHTML = '<main id="app"></main>';
    win.ZG = { roundAt: () => 1 };
    const fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
    new Function("window", "document", "location", "fetch", readFileSync(join(PUB, "pack/zc-flow.js"), "utf8"))(win, win.document, win.location, fetch);
    return { win, d: win.document, F: win.ZFLOW };
  }
  test("the date box keeps its node and focus; the time list follows the new day; the chosen time is cleared", () => {
    const { win, d, F } = flow();
    const later = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), later2 = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    F.form.date = later; F.form.time = "11:00"; F.draw();
    const box = d.getElementById("zf-date"); box.focus();
    expect(d.getElementById("zf-else")).not.toBeNull();
    box.value = later2; box.dispatchEvent(new win.Event("change", { bubbles: true }));
    expect(d.getElementById("zf-date")).toBe(box); // the same box: not rebuilt
    expect(d.activeElement).toBe(box);
    expect(F.form.date).toBe(later2); expect(F.form.time).toBe("");
    expect((d.getElementById("zf-time") as any).value).toBe("");
    expect(d.querySelectorAll("#zf-time option").length).toBeGreaterThan(1); // the new day's times are there
    expect(d.getElementById("zf-else")).toBeNull(); // no time chosen: no "elsewhere" box
  });
});

describe("the pay page while the console takes payment, and while it is not known", () => {
  const opn = async (o: O, eid: string, afterLoad?: (win: any, f: string) => void) => {
    const p = await openPage(o.world, { url: `http://localhost/pay.html?e=${eid}`, html: "pay.html", scripts: [...KIT, "pay.js"], session: { "cbz-org": o.token, "cbz-email": "boss@acme.com" }, afterLoad }); open.push(p); return p;
  };
  test("viaConsole true: only the way to the console, no pay button", async () => {
    const o = await organizer({ PAY_VIA_CONSOLE: "1" }); await draftOnly(o, "PG-VIA1", "Console Night");
    const p = await opn(o, "PG-VIA1"); await until(() => !!p.$("#payconsole"));
    expect(p.$("#paygo")).toBeNull();
    expect(p.$("#payconsolego").getAttribute("href")).toBe("https://console.corporatetambola.com/?game=bingo&eid=PG-VIA1&currency=INR");
  });
  test("status hangs: no pay button and no pay link, only the try-again line", async () => {
    const o = await organizer(); await draftOnly(o, "PG-VIA2", "Console Night");
    const hang = (win: any) => { if (win.__hang) return; win.__hang = 1; win.CB_STATUS_MS = 50; const real = win.fetch; win.fetch = (u: any, i?: any) => (/\/api\/payments\/status/.test(String(u)) ? new Promise(() => {}) : real(u, i)); };
    const p = await opn(o, "PG-VIA2", hang); await until(() => !!p.$("#paycheck"));
    expect(p.$("#paycheck").textContent).toContain(TRY);
    expect(p.$("#paygo")).toBeNull(); expect(p.$("#payconsolego")).toBeNull();
  });
  test("status answers 503: the same calm line", async () => {
    const o = await organizer(); await draftOnly(o, "PG-VIA3", "Console Night");
    const bad = (win: any) => { if (win.__bad) return; win.__bad = 1; const real = win.fetch; win.fetch = (u: any, i?: any) => (/\/api\/payments\/status/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify({ error: "busy" }), { status: 503 })) : real(u, i)); };
    const p = await opn(o, "PG-VIA3", bad); await until(() => !!p.$("#paycheck"));
    expect(p.$("#paygo")).toBeNull();
  });
});
