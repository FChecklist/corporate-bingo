// Project: corporate-bingo (Corporate Bingo). Version 1.9.0. Change: owner UX decisions OD-1, OD-3, OD-4, OD-6 (option A, 23 Dec 2026).
// NOTE: never put a DOM element in expect(): a failing diff of a happy-dom node exhausts memory. Compare booleans and text.
// What the owner accepted, in plain words:
//   OD-1 a Quick start is the first screen of a new game: three answers (cards, budget, participants); the system fills every step, then "Check and publish" opens with every step open to change. "Step by step" stays.
//   OD-3 a new game starts with a day three days ahead and a usual time (4 pm), in the device's time zone.
//   OD-4 the Housie prize planner comes to Bingo: a budget in, the prizes split by the system. "Manual" is today's tick list.
//   OD-6 the e-mail at Publish starts with the sign-in's e-mail; the mobile number stays typed.
// FALSIFIED BY: the Quick start missing or asking more than three things, a step left unsaved after the Quick start, a day not three days ahead or a time other than 16:00,
// a plan whose amounts do not add up to the budget, a plan the server would refuse, an e-mail box left empty although the sign-in has an e-mail, an e-mail typed before being overwritten.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { BRAND_COLORS, PRIZE_HOUSES, validateCfg } from "../../../packages/beacon/src/config";
import { newWorld, openPage, type Page } from "./harness";

setDefaultTimeout(120_000);
const PUB = join(import.meta.dir, "../public");
const rd = (f: string) => readFileSync(join(PUB, f), "utf8");
const PACKS = [{ upTo: 100, inr: 2399, usd: 34 }, { upTo: 250, inr: 3499, usd: 51 }, { upTo: 500, inr: 4699, usd: 67 }];
type Call = { method: string; path: string; body: any };

/** The new organizer screens as /zc.html?flow=new loads them: the game's descriptor, the shared pack and (unless told not to) this release's file. */
function flow(o: { url?: string; whoami?: any; quick?: boolean; session?: Record<string, string> } = {}) {
  const win: any = new Window({ url: o.url ?? "http://localhost/zc.html?flow=new" });
  win.document.body.innerHTML = '<main id="app"></main>';
  win.ZG = { roundAt: (ms: number) => Math.floor(ms / 3000), PRIZE_HOUSES };
  for (const [k, v] of Object.entries(o.session ?? { "ctz-org": "cbm_" + "0".repeat(48) })) win.sessionStorage.setItem(k, v);
  const calls: Call[] = [];
  const fetch = async (url: string, init?: any) => {
    const path = String(url), method = (init && init.method) || "GET", body = init && init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    const out = path.endsWith("/api/z/ai-manifest") ? { packs: PACKS, choices: { brand_colors: [...BRAND_COLORS] } } : path === "/api/whoami" ? o.whoami ?? { kind: "master" } : {};
    return { ok: true, status: 200, json: async () => out };
  };
  const run = (f: string) => new Function("window", "document", "location", "fetch", "localStorage", "sessionStorage", rd(f))(win, win.document, win.location, fetch, win.localStorage, win.sessionStorage);
  run("zc-flow-game.js"); run("pack/zc-flow.js"); if (o.quick !== false) run("zc-flow-quick.js");
  const $ = (s: string) => win.document.querySelector(s);
  const type = (s: string, v: string) => { const b = $(s); b.value = v; b.dispatchEvent(new win.Event("input", { bubbles: true })); b.dispatchEvent(new win.Event("change", { bubbles: true })); };
  return { win, d: win.document, F: win.ZFLOW, Q: win.ZBQUICK, calls, $, type };
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)); };
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const dayIn = (ms: number, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

describe("OD-3: a new game starts three days ahead at 4 pm, in the device's time zone", () => {
  test("before this release the day and time started empty; now they are filled", () => {
    const before = flow({ quick: false });
    expect(before.F.form.date).toBe(""); expect(before.F.form.time).toBe(""); // the old behaviour the owner changed
    const { F, Q } = flow();
    const zone = F.form.zone === "other" ? F.form.zoneOther : F.form.zone;
    expect(F.form.date).toBe(dayIn(Date.now() + 3 * 86400000, zone));
    expect(F.form.time).toBe("16:00");
    expect(F.whenProblems(F.form, Date.now())).toEqual([]); // the filled answer is one step 1 accepts as it is
    expect(Q.DAYS_AHEAD).toBe(3); expect(Q.USUAL_TIME).toBe("16:00");
  });
  test("the device's zone is used: a listed zone is chosen in the list, any other goes in Other with its own name", () => {
    const { F, Q } = flow(), ids = F.ZONES.map((z: any) => z.id), now = Date.UTC(2026, 11, 23, 20, 0);
    expect(Q.usualStart(now, "Asia/Kolkata", ids)).toMatchObject({ date: "2026-12-27", time: "16:00", zone: "Asia/Kolkata", zoneOther: "" }); // 01:30 on 24 Dec in India: three days later is 27 Dec
    expect(Q.usualStart(now, "America/New_York", ids)).toMatchObject({ date: "2026-12-26", zone: "America/New_York" }); // still 23 Dec in New York
    expect(Q.usualStart(now, "Asia/Tokyo", ids)).toMatchObject({ date: "2026-12-27", zone: "other", zoneOther: "Asia/Tokyo" });
    expect(Q.usualStart(now, "Not/AZone", ids)).toMatchObject({ zone: "Asia/Kolkata" }); // an unreadable zone falls back to India time
  });
  test("Step by step shows the filled day and time in step 1; an existing game keeps what it holds (nothing is filled over it)", async () => {
    const { $, F } = flow(); await settle();
    $('[data-qmode="steps"]').click();
    expect($("#zf-date").value).toBe(F.form.date);
    expect($("#zf-time option[selected]").getAttribute("value")).toBe("16:00"); // the selected option (happy-dom reads select.value wrongly when options carry the selected attribute)
    const old = flow({ url: "http://localhost/zc.html?flow=new&e=EXISTING1" });
    expect(old.F.form.date).toBe(""); expect(old.F.form.time).toBe("");
  });
});

describe("OD-4: the prize planner (budget in, prizes split by the system)", () => {
  test("every split adds up to 100 and uses only Bingo's own prizes, each once and within its winner limit", () => {
    const { Q } = flow();
    for (const n of Q.COUNTS) {
      const s = Q.SPLITS[n];
      expect(s.length).toBe(n);
      expect(s.reduce((a: number, p: any) => a + p[1], 0)).toBe(100);
      expect(new Set(s.map((p: any) => p[0])).size).toBe(n);
      for (const [id] of s) expect(PRIZE_HOUSES.some((h) => h.id === id)).toBe(true);
      expect(s[s.length - 1][0]).toBe("blackout"); // the hardest prize gets the biggest share
      expect(Math.max(...s.map((p: any) => p[1]))).toBe(s[s.length - 1][1]);
    }
  });
  test("the amounts add up to the budget exactly (what rounding leaves goes to the biggest prize); a tiny budget is too small", () => {
    const { Q } = flow();
    expect(Q.plan(10000, 4).map((r: any) => [r.id, r.amount])).toEqual([["line", 1500], ["corners", 1500], ["x", 2000], ["blackout", 5000]]);
    for (const [b, n] of [[999, 8], [12345, 6], [7, 3], [100001, 4]]) expect(Q.plan(b, n).reduce((a: number, r: any) => a + r.amount, 0)).toBe(b);
    expect(Q.tooSmall(5, 8)).toBe(true); expect(Q.tooSmall(1000, 8)).toBe(false);
    expect(Q.num("10,000")).toBe(10000); expect(Number.isNaN(Q.num("-5"))).toBe(true); expect(Q.num("")).toBe(0);
  });
  test("step 3 opens on Auto with a budget box; before this release step 3 had no budget at all", async () => {
    const before = flow({ quick: false });
    before.F.state.eid = "E1"; before.F.state.done = { 1: true, 2: true }; before.F.state.open = 3; before.F.draw();
    expect(!!before.$("#zb-budget")).toBe(false); expect(!!before.$("#zf-tick-line")).toBe(true); // today's tick list was the only way
    const { $, F, type, calls } = flow(); await settle(); // the sizes for the Quick start arrive and redraw once
    F.state.eid = "E1"; F.state.done = { 1: true, 2: true }; F.state.open = 3; F.draw();
    expect($('[data-pmode="auto"]').getAttribute("aria-checked")).toBe("true");
    expect([...$("#zb-table").querySelectorAll("tbody tr")].map((r: any) => r.getAttribute("data-prize"))).toEqual(["line", "corners", "x", "blackout"]);
    $("#zb-save3").click(); await settle();
    expect($("#zb-msg3").textContent).toContain("Enter your budget"); // nothing is saved without a budget
    expect(writes(calls).length).toBe(0);
    type("#zb-budget", "10,000");
    expect($('[data-amount="blackout"]').textContent).toBe("₹5,000");
    $('[data-count="6"]').click();
    expect($("#zb-table").querySelectorAll("tbody tr").length).toBe(6);
    $("#zb-save3").click(); await settle();
    const w = writes(calls); expect(w.length).toBe(1);
    expect(w[0]!.method).toBe("PATCH"); expect(w[0]!.path).toBe("/api/z/E1/settings");
    expect(w[0]!.body.tickets).toBe(1);
    expect(w[0]!.body.rewards.map((r: any) => r.text)).toEqual(["Gift voucher (worth up to ₹1,000)", "Gift voucher (worth up to ₹1,000)", "Gift voucher (worth up to ₹1,300)", "Gift voucher (worth up to ₹1,300)", "Gift voucher (worth up to ₹1,900)", "Gift voucher (worth up to ₹3,500)"]);
    const v = validateCfg({ tickets: 1, rewards: w[0]!.body.rewards }); expect(v.ok).toBe(true); // the server's own rules accept the plan as it is
    expect(F.state.done[3]).toBe(true);
  });
  test("each prize is chosen from a list (Other asks for the words); Manual keeps today's tick list, started from the plan", async () => {
    const { $, F, type, calls } = flow(); await settle();
    F.state.eid = "E2"; F.state.done = { 1: true, 2: true }; F.state.open = 3; F.draw();
    type("#zb-budget", "10000");
    const g = $("#zb-g-x"); g.value = "Other"; g.dispatchEvent(new (g.ownerDocument.defaultView.Event)("change", { bubbles: true }));
    expect(!!$("#zb-o-x")).toBe(true);
    $("#zb-save3").click(); await settle();
    expect($("#zb-msg3").textContent).toBe("Please write the prize for X.");
    type("#zb-o-x", "Team lunch");
    $('[data-pmode="manual"]').click();
    expect(!!$("#zf-tick-line")).toBe(true); // today's step 3
    expect($("#zf-tick-blackout").checked).toBe(true); expect($("#zf-tick-plus").checked).toBe(false);
    expect($("#zf-w-blackout").value).toBe("5000"); expect($("#zf-o-x").value).toBe("Team lunch");
    expect(!!$("#zb-foot")).toBe(true);
    $("#zf-save3").click(); await settle(); // the tick list's own Save
    const w = writes(calls); expect(w.length).toBe(1);
    expect(w[0]!.body.rewards.find((r: any) => r.pattern === "x").text).toBe("Team lunch (worth up to ₹2,000)");
  });
});

describe("OD-1: Quick start, three answers, then Check and publish", () => {
  test("the first screen of a new game asks three things only; Step by step keeps today's step 1", () => {
    const before = flow({ quick: false });
    expect(!!before.$("#zf-date")).toBe(true); expect(!!before.$("#zb-modes")).toBe(false); // before: step 1 (date and time) came first
    const { $ } = flow();
    expect($('[data-qmode="quick"]').getAttribute("aria-checked")).toBe("true");
    expect($('[data-qmode="steps"]').getAttribute("aria-checked")).toBe("false");
    expect([...$("#zf-sec1").querySelectorAll("h3")].map((h: any) => h.textContent)).toEqual(["1. Cards for each participant", "2. Your total budget for the prizes", "3. How many participants?"]);
    expect($('#zb-qtix [role="radio"]').getAttribute("aria-checked")).toBe("true"); // one card per player in Bingo: already chosen
    expect(!!$("#zb-qbudget")).toBe(true); expect($("#zb-qsize").tagName).toBe("SELECT");
    expect(!!$("#zf-date")).toBe(false); // nothing else is asked
    $('[data-qmode="steps"]').click();
    expect(!!$("#zf-date")).toBe(true); expect(!!$("#zf-save1")).toBe(true); expect(!!$("#zb-qbudget")).toBe(false);
  });
  test("no budget: nothing is made; with a budget every step is saved and Check and publish opens with every step open to change", async () => {
    const { $, F, type, calls } = flow();
    await settle(); // the sizes arrive
    $("#zb-quickgo").click(); await settle();
    expect($("#zb-qmsg").textContent).toBe("Please type your total budget for the prizes, for example 10000.");
    expect(writes(calls).length).toBe(0);
    type("#zb-qbudget", "20000");
    const s = $("#zb-qsize"); s.value = "250"; s.dispatchEvent(new (s.ownerDocument.defaultView.Event)("change", { bubbles: true }));
    $("#zb-quickgo").click(); await settle();
    const w = writes(calls);
    expect(w.map((c) => c.method + " " + c.path.replace(/E[a-z0-9]{6}/, "<id>"))).toEqual(["POST /api/z", "PATCH /api/z/<id>/settings", "PATCH /api/z/<id>/settings"]);
    expect(w[0]!.body).toMatchObject({ name: "Team party", cap: 10, callSeconds: 12 }); // step 1, as the step itself saves it
    expect(w[0]!.body.startRound).toBe(Math.floor(F.wallToMs(F.form.date, "16:00", F.form.zone === "other" ? F.form.zoneOther : F.form.zone) / 3000));
    expect(w[1]!.body).toMatchObject({ cap: 250, whoCanJoin: "list", invites: { on: false } }); // step 2: your people, the size chosen
    expect(w[2]!.body.tickets).toBe(1);
    expect(w[2]!.body.rewards.map((r: any) => r.pattern + ":" + r.text)).toEqual(["line:Gift voucher (worth up to ₹3,000)", "corners:Gift voucher (worth up to ₹3,000)", "x:Gift voucher (worth up to ₹4,000)", "blackout:Gift voucher (worth up to ₹10,000)"]);
    expect(validateCfg({ tickets: 1, rewards: w[2]!.body.rewards }).ok).toBe(true);
    expect(F.state.open).toBe(5); expect([1, 2, 3, 4].every((n) => F.state.done[n])).toBe(true);
    expect(!!$("#zf-publish")).toBe(true); // Check and publish is open
    for (const n of [1, 2, 3, 4, 5]) expect($(`[data-step="${n}"]`).hasAttribute("disabled")).toBe(false); // every step can be opened and changed
    expect($("#zf-read").textContent).toContain("Blackout"); expect($("#zf-read").textContent).toContain("worth up to ₹10,000");
    $('[data-step="1"]').click();
    expect(!!$("#zf-date")).toBe(true); expect(!!$("#zb-modes")).toBe(false); // the game exists now: step 1 is today's step, filled
    expect($('[data-qm="when"]').textContent).toContain("Completed");
  });
});

describe("OD-6: the e-mail at Publish starts with the sign-in's e-mail; the mobile number stays typed", () => {
  const atPublish = async (o: Parameters<typeof flow>[0]) => { const x = flow(o); await settle(); x.F.state.eid = "E3"; x.F.state.done = { 1: true, 2: true, 3: true, 4: true }; x.F.state.open = 5; x.F.draw(); return x; };
  test("before this release the box was empty; now it holds the sign-in's e-mail, and Publish sends it", async () => {
    const before = await atPublish({ quick: false, whoami: { kind: "master", email: "boss@acme.com" } });
    expect(before.$("#zf-pemail").value).toBe("");
    const { $, calls, type } = await atPublish({ whoami: { kind: "master", email: "boss@acme.com" } });
    expect($("#zf-pemail").value).toBe("boss@acme.com");
    expect($("#zf-pphone").value).toBe(""); // the mobile number stays typed
    type("#zf-pphone", "98765 43210");
    $("#zf-publish").click(); await settle();
    const p = writes(calls).find((c) => c.path === "/api/z/E3/publish");
    expect(p && p.body.email).toBe("boss@acme.com"); // the pack itself holds the filled value, not only the screen
  });
  test("an e-mail already there is never overwritten; a Host's sign-in (no e-mail) leaves the box as it was", async () => {
    const kept = await atPublish({ whoami: { kind: "master", email: "boss@acme.com" }, session: { "ctz-org": "cbm_" + "0".repeat(48), "ctz-email": "typed@acme.com" } });
    expect(kept.$("#zf-pemail").value).toBe("typed@acme.com");
    const host = await atPublish({ whoami: { kind: "host" } });
    expect(host.$("#zf-pemail").value).toBe("");
  });
});

describe("OD-6 on the previous screens (the default /zc.html): Publish starts with the account's e-mail", () => {
  let open: Page[] = [];
  afterEach(async () => { for (const p of open) await p.close(); open = []; });
  test("a sign-in that left no e-mail on this device (the console hand-off) still finds the e-mail in the box", async () => {
    const w = newWorld();
    const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
    const rewards = [{ pattern: "line", scope: "ticket", ordinal: 1, text: "A gift" }, { pattern: "blackout", scope: "ticket", ordinal: 1, text: "A hamper" }];
    expect((await w.api("POST", "/api/z", { id: "OD6-OLD", startRound: 2_000_000, callSeconds: 6, cap: 100, rewards }, s.aiKey)).status).toBe(200);
    const p = await openPage(w.world, {
      url: "http://localhost/zc?e=OD6-OLD", html: "zc.html", scripts: ["zgame.js", "control.js", "zc.js"], session: { "cbz-org": s.token }, // no cbz-email: as after a console hand-off
      afterLoad: (win: any, f: string) => { if (f === "zgame.js" && win.ZG && !win.ZG.PRIZE_HOUSES) win.ZG.PRIZE_HOUSES = PRIZE_HOUSES; },
    });
    open.push(p);
    await p.waitFor(() => !!p.$('.zc-dot[data-open="7"]')); p.click('.zc-dot[data-open="7"]'); await p.waitFor((t) => /Check your game/.test(t));
    p.click("#publishopen"); await p.waitFor(() => !!p.$("#pubEmail"));
    expect(p.$("#pubEmail").value).toBe("boss@acme.com");
    expect(p.$("#pubPhone").value).toBe(""); // the mobile number stays typed
  });
});

describe("wiring", () => {
  test("/zc.html loads the new file right after the shared pack, and the build ships it", () => {
    const html = rd("zc.html");
    expect(html).toContain('<script src="/pack/zc-flow.js"></script><script src="/zc-flow-quick.js"></script>');
    expect(readFileSync(join(import.meta.dir, "../../../pages/build.mjs"), "utf8")).toContain('"zc-flow-quick.js"');
  });
  test("the shared pack file is not edited by this release: everything new lives in zc-flow-quick.js", () => {
    const pack = rd("pack/zc-flow.js");
    for (const s of ["ZBQUICK", "zb-", "Quick start", "zc-flow-quick"]) expect(pack.includes(s)).toBe(false);
  });
});

describe("Step 4: the colour swatches are the server's list", () => {
  test("every swatch shown is a colour the server accepts", async () => {
    const { win, F } = flow(), box = win.document.createElement("div");
    win.document.body.appendChild(box);
    F.registry[4](box, {});
    await settle();
    const shown = Array.from(box.querySelectorAll('[aria-label="Colour"] [data-color]')).map((x: any) => x.getAttribute("data-color"));
    expect(shown).toEqual([...BRAND_COLORS]);
  });
});
