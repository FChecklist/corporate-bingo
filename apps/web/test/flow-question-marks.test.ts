// Question marks in step 1 of the new organizer flow (owner, 5 Dec 2026).
// FALSIFIED BY: a Completed before Save, a Completed after a refused Save, a Completed after the saved answer changed,
// a cross that stays after the name is typed, focus that does not move to the wrong question, a maroon line too faint in dark mode.
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const PACK = join(import.meta.dir, "../public/pack"); // vendored from the console repo (packages/game-pack); the same test lives there as tests/flow-question-marks.test.ts
const src = readFileSync(join(PACK, "zc-flow.js"), "utf8"), css = readFileSync(join(PACK, "zc-flow.css"), "utf8");
function page() {
  const win: any = new Window({ url: "http://localhost/zc.html?flow=new" });
  win.document.body.innerHTML = '<main id="app"></main>';
  const srv = { status: 200, body: {} as any, calls: 0 };
  const fetch = async () => { srv.calls++; return { ok: srv.status < 300, status: srv.status, json: async () => srv.body }; };
  win.ZG = { roundAt: () => 1 };
  new Function("window", "document", "location", "fetch", src)(win, win.document, win.location, fetch);
  return { win, d: win.document, F: win.ZFLOW, srv };
}
const marks = (d: any) => [...d.querySelectorAll("[data-qm]")].map((m: any) => m.getAttribute("data-qm") + ":" + (m.classList.contains("zc-qm-ok") ? "ok" : "bad"));
const save = async (d: any) => { d.getElementById("zf-save1").click(); for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)); };
const later = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

test("never Completed before a real save; a refused save shows no Completed; after a save, a changed answer loses Completed", async () => {
  const { d, F, srv } = page();
  expect(marks(d)).toEqual([]); // nothing before Save
  await save(d); // no day or time
  expect(marks(d)).toEqual(["when:bad"]); // the occasion is fine but NOT saved: no Completed (was a false Completed)
  expect(d.activeElement && d.activeElement.id).toBe("zf-date"); // focus moves to the wrong question
  F.form.date = later; F.form.time = "11:00"; F.draw();
  expect(marks(d)).toEqual([]); // answers look right, but nothing is saved yet: still no Completed
  srv.status = 409; srv.body = { error: "Refused." };
  await save(d);
  expect(marks(d).filter((m) => m.endsWith(":ok"))).toEqual([]); // refused: no Completed
  srv.status = 200; srv.body = {};
  await save(d);
  F.state.open = 1; F.draw();
  expect(marks(d)).toEqual(["occ:ok", "when:ok"]);
  F.form.time = "12:00"; F.draw();
  expect(marks(d)).toEqual(["occ:ok"]); // the day and time changed and are not saved again
});

test("Other with no name: the cross sits on the occasion and goes as soon as the name is typed; focus goes to the name box", async () => {
  const { d, F, win } = page();
  F.form.occ = "Other"; F.form.oname = ""; F.form.date = later; F.form.time = "11:00"; F.draw();
  await save(d);
  expect(marks(d)).toEqual(["occ:bad"]);
  expect(d.getElementById("qbad-occ").textContent).toContain("name for your game");
  expect(d.activeElement && d.activeElement.id).toBe("zf-oname");
  const box = d.getElementById("zf-oname"); box.value = "Diwali party"; box.dispatchEvent(new win.Event("input", { bubbles: true }));
  expect(marks(d)).toEqual([]);
  expect(d.getElementById("qbad-occ")).toBeNull();
  expect(d.activeElement && d.activeElement.id).toBe("zf-oname");
});

test("the maroon line has a light colour in dark mode (contrast at least 4.5:1 on the dark card)", () => {
  const m = /@media \(prefers-color-scheme: dark\)[^\n]*\.zc-qbad \{ color: (#[0-9a-f]{6})/i.exec(css);
  expect(m).not.toBeNull();
  const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  expect(ratio(m![1]!, "#101a30")).toBeGreaterThanOrEqual(4.5);
});

test("after a good save, typing a new game name takes Completed off the occasion at once; typing the saved name back brings it back", async () => {
  const { d, F, win } = page();
  F.form.occ = "Other"; F.form.oname = "Party A"; F.form.date = later; F.form.time = "11:00"; F.draw();
  await save(d);
  F.state.open = 1; F.draw();
  expect(marks(d)).toEqual(["occ:ok", "when:ok"]);
  const type = (v: string) => { const box = d.getElementById("zf-oname"); box.focus(); box.value = v; box.dispatchEvent(new win.Event("input", { bubbles: true })); };
  type("Party B");
  expect(marks(d)).toEqual(["when:ok"]);
  expect(d.activeElement && d.activeElement.id).toBe("zf-oname");
  type("Party A");
  expect(marks(d)).toEqual(["occ:ok", "when:ok"]);
});
