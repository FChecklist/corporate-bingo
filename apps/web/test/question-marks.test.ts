// 1.8.1 (owner, 5 Dec 2026): every question in the organizer steps says where it stands.
//   Saved and unchanged: a small dark blue "Completed" mark.
//   Save found it wrong: a small maroon "Please recheck" mark, one line under it saying what to fix, and the step heading says "1 to recheck".
//   No cross before Save is pressed; the cross goes as soon as that answer changes.
// FALSIFIED BY: a cross shown before Save, a cross that stays after the answer changes, a wrong answer saved with no mark on its question.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { newWorld, openPage, roundAt, T, type Page } from "./harness";
import { PRIZE_HOUSES } from "../../../packages/beacon/src/config";

setDefaultTimeout(60_000);
const ZC_SCRIPTS = "zgame.js control.js zc.js".split(" ");
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

async function organizer() {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
  return { ...w, token: s.token as string, aiKey: s.aiKey as string, aiMessage: s.aiMessage as string };
}
async function page(o: Awaited<ReturnType<typeof organizer>>, url: string) {
  const afterLoad = (win: any, f: string) => { if (f === "zgame.js" && win.ZG && !win.ZG.PRIZE_HOUSES) win.ZG.PRIZE_HOUSES = PRIZE_HOUSES; };
  const p = await openPage(o.world, { url: "http://localhost" + url, html: "zc.html", scripts: ZC_SCRIPTS, session: { "cbz-org": o.token, "cbz-aimsg": o.aiMessage, "cbz-email": "boss@acme.com" }, afterLoad });
  open.push(p); return p;
}
const until = async (cond: () => boolean, ms = 20000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 50)); } };
const typeIn = (p: Page, sel: string, v: string) => { const el = p.$(sel); if (el.focus) el.focus(); el.value = v; el.dispatchEvent(new p.win.Event("input", { bubbles: true })); };

describe("question marks in the organizer steps", () => {
  test("wrong answer + Save -> maroon mark and a line on that question; changing it clears the mark; a good Save -> Completed", async () => {
    const o = await organizer();
    expect((await o.api("POST", "/api/z", { id: "QM-ONE", startRound: roundAt(T) + 1200, callSeconds: 12, cap: 100 }, o.aiKey)).status).toBe(200);
    const p = await page(o, "/zc?e=QM-ONE"); await p.waitFor((x) => /Hello/.test(x)); p.click('.zc-dot[data-open="2"]');
    await until(() => !!p.$("#f-cap"));

    // before Save: no cross anywhere
    expect(p.$(".zc-qm-bad")).toBeNull(); expect(p.$(".zc-qbad")).toBeNull();

    typeIn(p, "#f-cap", "0");
    p.click('[data-save="2"]');
    await until(() => !!p.$('.zc-qm-bad[data-qm="cap"]'));
    const mark = p.$('.zc-qm-bad[data-qm="cap"]');
    expect(mark.textContent).toContain("Please recheck");
    expect(p.$("#qbad-cap").textContent).toBe("Please give the number of participants, for example 180.");
    expect(p.$("#qbad-cap").nextElementSibling.id).toBe("f-cap"); // the line sits on the question it is about
    expect(p.$("#sec2 .zc-qm-head").textContent).toContain("1 to recheck");
    expect(p.$("#sec2 .zc-sech .zc-st")).toBeNull(); // the pill replaces the tick or circle
    expect(p.win.document.activeElement && p.win.document.activeElement.id).toBe("f-cap");

    // changing that answer takes the cross away at once
    typeIn(p, "#f-cap", "180");
    expect(p.$('.zc-qm-bad[data-qm="cap"]')).toBeNull();
    expect(p.$("#qbad-cap")).toBeNull();
    expect(p.$("#sec2 .zc-qm-head")).toBeNull();
    expect((p.$("#f-cap") as any).value).toBe("180");

    // a good Save: the question says Completed
    p.click('[data-save="2"]');
    await until(() => !p.$('[data-save="2"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-cap")) { const b = p.$('.zc-dot[data-open="2"]') || p.$('.zc-sech[data-open="2"]'); if (b) b.click(); } return !!p.$('.zc-qm-ok[data-qm="cap"]'); });
    expect(p.$('.zc-qm-ok[data-qm="cap"]').textContent).toContain("Completed");
    expect(p.$(".zc-qm-bad")).toBeNull();
  });
});

// Fix round 1 (audit A of c1f7dd2, findings F1-F9): each test below failed on c1f7dd2.
const IST = 5.5 * 3600000, ymd = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
const marksOf = (p: Page) => [...p.win.document.querySelectorAll("[data-qm]")].map((m: any) => m.getAttribute("data-qm") + ":" + (m.classList.contains("zc-qm-ok") ? "ok" : "bad"));
const head = (p: Page, n: number) => { const h = p.$(`#sec${n} .zc-qm-head`); return h ? h.textContent.trim() : ""; };
const focused = (p: Page) => { const a = p.win.document.activeElement; return a ? a.id || `${a.getAttribute("data-ck")}=${a.getAttribute("data-v")}` : ""; };
async function game(id: string, over: Record<string, unknown> = {}) {
  const o = await organizer();
  for (const g of [id, ...(over.also ? [over.also as string] : [])]) expect((await o.api("POST", "/api/z", { id: g, startRound: roundAt(T) + 1200, callSeconds: 12, cap: 100 }, o.aiKey)).status).toBe(200);
  const p = await page(o, "/zc?e=" + id); await p.waitFor((x) => /Hello/.test(x));
  return p;
}
async function openStep(p: Page, n: number, ready: string) { p.click(`.zc-dot[data-open="${n}"]`); await until(() => !!p.$(ready)); }
const pressSave = async (p: Page, n: number, done: () => boolean) => { p.click(`[data-save="${n}"]`); await until(done); };

describe("fix round 1: the cross sits on the right question, clears on change, and Completed is never false", () => {
  test("F1/F2: an empty other date and other time each get a cross on their own box; typing a date clears only the date cross", async () => {
    const p = await game("QM-F1");
    await openStep(p, 1, '[data-ck="day"]');
    p.click('[data-ck="day"][data-v="other"]'); p.click('[data-ck="time"][data-v="other"]');
    typeIn(p, "#f-dayo", ""); typeIn(p, "#f-timeo", "");
    await pressSave(p, 1, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad")).sort()).toEqual(["dayo:bad", "timeo:bad"]);
    expect(head(p, 1)).toContain("2 to recheck");
    expect(focused(p)).toBe("f-dayo");
    typeIn(p, "#f-dayo", ymd(T + 2 * 86400000));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["timeo:bad"]);
    expect(head(p, 1)).toContain("1 to recheck");
  });

  test("F2: a date too far ahead is marked on the date box, focus goes there, and a new date clears it", async () => {
    const p = await game("QM-F2");
    await openStep(p, 1, '[data-ck="day"]');
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 60 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["dayo:bad"]);
    expect(focused(p)).toBe("f-dayo");
    typeIn(p, "#f-dayo", ymd(T + 3 * 86400000));
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("F3: Other with no name is refused with a cross on the name question, never Saved; typing the name clears it", async () => {
    const p = await game("QM-F3");
    await openStep(p, 1, '[data-ck="occ"]');
    p.click('[data-ck="occ"][data-v="Other"]'); typeIn(p, "#f-oname", "  ");
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 3 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["oname:bad"]);
    expect(p.$("#qbad-oname").textContent).toBe("Please write a name for your game.");
    expect(p.text()).not.toContain("Saved.");
    expect(focused(p)).toBe("f-oname");
    typeIn(p, "#f-oname", "Diwali night");
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("F4/F9: no prize ticked gives one cross (one line, one id); a bundle clears it; after a real save the prizes say Completed", async () => {
    const p = await game("QM-F4");
    await openStep(p, 3, "[data-hc]");
    for (const c of [...p.win.document.querySelectorAll("[data-hc]")] as any[]) if (c.checked) { c.checked = false; c.dispatchEvent(new p.win.Event("change", { bubbles: true })); }
    await pressSave(p, 3, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["hs:bad"]);
    p.click('[data-ck="bundle"][data-v="Classic"]');
    expect(p.$(".zc-qm-bad")).toBeNull();
    expect(p.win.document.querySelectorAll(".zc-qbad").length).toBe(0);
    expect(head(p, 3)).toBe("");
    await pressSave(p, 3, () => !p.$('[data-save="3"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("[data-hc]")) p.click('.zc-dot[data-open="3"]'); return !!p.$('.zc-qm-ok[data-qm="hs"]'); });
    expect(p.win.document.querySelectorAll('[data-qm="hs"]').length).toBe(1);
  });

  test("F5: a name with no accent colour is marked on the colour question and focus goes to the first colour", async () => {
    const p = await game("QM-F5");
    await openStep(p, 4, "#f-brand-name");
    typeIn(p, "#f-brand-name", "Acme");
    await pressSave(p, 4, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["brandcolor:bad"]);
    expect(p.$("#qbad-brandcolor").textContent).toContain("accent colour");
    expect(p.win.document.activeElement.getAttribute("data-ck")).toBe("brand.color");
    p.click('[data-ck="brand.color"][data-v="#0B3D91"]');
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("F6: switching invites off takes away the guest-kind cross and the heading count", async () => {
    const p = await game("QM-F6");
    await openStep(p, 2, "#f-cap");
    if (!p.$('[data-ck="cats"]')) p.click('[data-bool="inv"]');
    await until(() => !!p.$('[data-ck="cats"]'));
    for (const b of [...p.win.document.querySelectorAll('[data-ck="cats"][aria-pressed="true"]')].map((x: any) => x.getAttribute("data-v"))) p.click(`[data-ck="cats"][data-v="${b}"]`);
    await pressSave(p, 2, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["cats:bad"]);
    p.click('[data-bool="inv"]');
    expect(head(p, 2)).toBe("");
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("F7: a moment link the server refuses (http://) is marked on that moment; changing the link clears it", async () => {
    const p = await game("QM-F7");
    await openStep(p, 4, '[data-ck="opN"]');
    p.click('[data-ck="opN"][data-v="1"]'); await until(() => !!p.$('[data-ck="op.0.k"]'));
    p.click('[data-ck="op.0.k"][data-v="yt"]'); await until(() => !!p.$("#f-op-0-v"));
    typeIn(p, "#f-op-0-v", "http://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await pressSave(p, 4, () => !!p.$(".zc-qm-bad") || !!p.$(".zc-toast"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["op.0:bad"]);
    expect(p.$("#qbad-op-0").textContent).toContain("https://");
    expect(head(p, 4)).toContain("1 to recheck");
    expect(focused(p)).toBe("f-op-0-v");
    typeIn(p, "#f-op-0-v", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("F8: a cross on game A never shows on game B", async () => {
    const p = await game("QM-A", { also: "QM-B" });
    await openStep(p, 2, "#f-cap");
    typeIn(p, "#f-cap", "0");
    await pressSave(p, 2, () => !!p.$(".zc-qm-bad"));
    p.click("#back"); await until(() => !!p.$('[data-open-game="QM-B"]'));
    p.click('[data-open-game="QM-B"]'); await p.waitFor((x) => /Hello/.test(x));
    await openStep(p, 2, "#f-cap");
    expect(p.$(".zc-qm-bad")).toBeNull(); expect(p.$(".zc-qbad")).toBeNull(); expect(head(p, 2)).toBe("");
  });

  test("F9: after a real save of step 1 the occasion and the day say Completed", async () => {
    const p = await game("QM-F9");
    await openStep(p, 1, '[data-ck="occ"]');
    p.click('[data-ck="occ"][data-v="Holiday party"]');
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 3 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !p.$('[data-save="1"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$('[data-ck="occ"]')) p.click('.zc-dot[data-open="1"]'); return !!p.$('.zc-qm-ok[data-qm="occ"]'); });
    const ok = marksOf(p).filter((m) => m.endsWith(":ok"));
    for (const k of ["occ:ok", "day:ok", "time:ok"]) expect(ok).toContain(k);
    expect(p.$(".zc-qm-bad")).toBeNull();
  });
});

// Fix round 2 (audit B of b6bb55e): each test below failed on b6bb55e.
describe("fix round 2: Completed goes the moment a saved answer changes; a past day is marked on the day", () => {
  test("B1/B3: after a good save, typing a new number or a new own date removes Completed at once; typing the saved value back brings it back", async () => {
    const p = await game("QM-B1");
    await openStep(p, 2, "#f-cap");
    typeIn(p, "#f-cap", "180");
    await pressSave(p, 2, () => !p.$('[data-save="2"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-cap")) p.click('.zc-dot[data-open="2"]'); return !!p.$('.zc-qm-ok[data-qm="cap"]'); });
    typeIn(p, "#f-cap", "200");
    expect(p.$('.zc-qm-ok[data-qm="cap"]')).toBeNull();
    expect(focused(p)).toBe("f-cap"); expect(p.$("#f-cap").value).toBe("200");
    typeIn(p, "#f-cap", "180");
    expect(p.$('.zc-qm-ok[data-qm="cap"]')).not.toBeNull();
    await openStep(p, 1, '[data-ck="day"]');
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 3 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !p.$('[data-save="1"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-dayo")) p.click('.zc-dot[data-open="1"]'); return !!p.$('.zc-qm-ok[data-qm="day"]'); });
    typeIn(p, "#f-dayo", ymd(T + 4 * 86400000));
    const ok = marksOf(p).filter((m) => m.endsWith(":ok"));
    expect(ok).not.toContain("day:ok"); expect(ok).not.toContain("dayo:ok");
    expect(focused(p)).toBe("f-dayo");
  });

  test("B2: a past own date is marked on the date box (not the time), Which day? shows no Completed, fixing the date clears it", async () => {
    const p = await game("QM-B2");
    await openStep(p, 1, '[data-ck="day"]');
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T - 2 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["dayo:bad"]);
    expect(p.$("#qbad-dayo").textContent).toContain("day has already passed");
    expect(marksOf(p)).not.toContain("day:ok");
    expect(focused(p)).toBe("f-dayo");
    typeIn(p, "#f-dayo", ymd(T + 2 * 86400000));
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("B4: typing the company name does not take away the Pick an accent colour cross", async () => {
    const p = await game("QM-B4");
    await openStep(p, 4, "#f-brand-name");
    typeIn(p, "#f-brand-name", "Acme");
    await pressSave(p, 4, () => !!p.$(".zc-qm-bad"));
    typeIn(p, "#f-brand-name", "Acme Ltd");
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["brandcolor:bad"]);
  });

  test("B5: today with a passed time, then a later day: the passed-time cross goes", async () => {
    const p = await game("QM-B5");
    await openStep(p, 1, '[data-ck="day"]');
    const days = [...p.win.document.querySelectorAll('[data-ck="day"]')].map((b: any) => b.getAttribute("data-v"));
    p.click(`[data-ck="day"][data-v="${days[0]}"]`); p.click('[data-ck="time"][data-v="10:00"]'); // today 10 am, already passed (the harness clock is 3:30 pm India time)
    await pressSave(p, 1, () => !!p.$(".zc-qm-bad"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["time:bad"]);
    p.click(`[data-ck="day"][data-v="${days[1]}"]`);
    expect(p.$(".zc-qm-bad")).toBeNull();
  });

  test("B6: a refused opening length puts the cursor in that moment's seconds box", async () => {
    const p = await game("QM-B6");
    await openStep(p, 4, '[data-ck="opN"]');
    p.click('[data-ck="opN"][data-v="1"]'); await until(() => !!p.$("#f-op-0-s"));
    typeIn(p, "#f-op-0-t", "Welcome everyone"); typeIn(p, "#f-op-0-s", "20");
    await pressSave(p, 4, () => !!p.$(".zc-qm-bad") || !!p.$(".zc-toast"));
    expect(marksOf(p).filter((m) => m.endsWith(":bad"))).toEqual(["op.0:bad"]);
    expect(focused(p)).toBe("f-op-0-s");
  });
});

// Fix round 3 (audit C of d3f10ed): typing over a saved answer must never rebuild the box being typed in.
describe("fix round 3: the box being typed in is never rebuilt", () => {
  test("C1: after a good save, typing over a text, number, date and time box keeps the SAME box with the focus, while Completed goes and comes back", async () => {
    const p = await game("QM-C1");
    await openStep(p, 1, '[data-ck="occ"]');
    p.click('[data-ck="occ"][data-v="Other"]'); typeIn(p, "#f-oname", "Diwali night");
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 3 * 86400000));
    p.click('[data-ck="time"][data-v="other"]'); typeIn(p, "#f-timeo", "10:30");
    await pressSave(p, 1, () => !p.$('[data-save="1"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-dayo")) p.click('.zc-dot[data-open="1"]'); return !!p.$('.zc-qm-ok[data-qm="dayo"]'); });
    const keepsBox = (sel: string, other: string, saved: string, key: string) => {
      const box = p.$(sel); box.focus();
      typeIn(p, sel, other);
      expect([sel, p.$(sel) === box, p.win.document.activeElement === box, !!p.$(`.zc-qm-ok[data-qm="${key}"]`)]).toEqual([sel, true, true, false]);
      typeIn(p, sel, saved);
      expect([sel, p.$(sel) === box, p.win.document.activeElement === box, !!p.$(`.zc-qm-ok[data-qm="${key}"]`)]).toEqual([sel, true, true, true]);
    };
    keepsBox("#f-oname", "Diwali nights", "Diwali night", "oname");
    keepsBox("#f-dayo", ymd(T + 4 * 86400000), ymd(T + 3 * 86400000), "dayo");
    keepsBox("#f-timeo", "11:45", "10:30", "timeo");
    await openStep(p, 2, "#f-cap");
    typeIn(p, "#f-cap", "180");
    await pressSave(p, 2, () => !p.$('[data-save="2"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$("#f-cap")) p.click('.zc-dot[data-open="2"]'); return !!p.$('.zc-qm-ok[data-qm="cap"]'); });
    keepsBox("#f-cap", "200", "180", "cap");
  });

  test("C1: a cross that goes while typing goes in place: same box, focus kept, the line and the heading count go too", async () => {
    const p = await game("QM-C1B");
    await openStep(p, 2, "#f-cap");
    typeIn(p, "#f-cap", "0");
    await pressSave(p, 2, () => !!p.$(".zc-qm-bad"));
    const box = p.$("#f-cap"); box.focus();
    typeIn(p, "#f-cap", "150");
    expect(p.$("#f-cap") === box).toBe(true); expect(p.win.document.activeElement === box).toBe(true);
    expect(p.$(".zc-qm-bad")).toBeNull(); expect(p.$("#qbad-cap")).toBeNull(); expect(head(p, 2)).toBe("");
    expect(p.$("#sec2 .zc-sech .zc-st")).not.toBeNull();
  });

  test("C2: back to the saved preset occasion after trying Other shows Completed again (the hidden name does not count)", async () => {
    const p = await game("QM-C2");
    await openStep(p, 1, '[data-ck="occ"]');
    p.click('[data-ck="occ"][data-v="Holiday party"]');
    p.click('[data-ck="day"][data-v="other"]'); typeIn(p, "#f-dayo", ymd(T + 3 * 86400000)); p.click('[data-ck="time"][data-v="10:00"]');
    await pressSave(p, 1, () => !p.$('[data-save="1"]') || p.text().includes("Saved."));
    await until(() => { if (!p.$('[data-ck="occ"]')) p.click('.zc-dot[data-open="1"]'); return !!p.$('.zc-qm-ok[data-qm="occ"]'); });
    p.click('[data-ck="occ"][data-v="Other"]'); typeIn(p, "#f-oname", "Something else");
    expect(p.$('.zc-qm-ok[data-qm="occ"]')).toBeNull();
    p.click('[data-ck="occ"][data-v="Holiday party"]');
    expect(p.$('.zc-qm-ok[data-qm="occ"]')).not.toBeNull();
  });
});

