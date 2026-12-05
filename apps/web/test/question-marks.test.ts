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
const typeIn = (p: Page, sel: string, v: string) => { const el = p.$(sel); el.value = v; el.dispatchEvent(new p.win.Event("input", { bubbles: true })); };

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
