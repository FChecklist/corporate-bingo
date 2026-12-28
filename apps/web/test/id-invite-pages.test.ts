// 20 Nov 2026 (owner): "Invite people with just an ID". The real console (zc.js) and the real join page (z.js) run in a DOM against the real Worker code.
// Console: the owner's five lines are on the invite screens; no Name and no Mobile box; list input is one ID per line with a visible "Paste a list" button (PDF and CSV upload stay); "Anyone with the link" is not offered.
// Join page: one box, "Enter your ID". Pasting A-1101, A 1101 and A/1101 adds ONE person.
// NOTE: never put a DOM element in expect(): a failing diff of a happy-dom node exhausts memory. Compare booleans and text.
// FALSIFIED BY: idpage-name-box-returns, idpage-owner-text-reworded, idpage-three-ids-three-people
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { newWorld, openPage, roundAt, T, type Page } from "./harness";
import { INVITES_TEN_FROM_MS } from "../../edge/src/invitecap";
import { PRIZE_HOUSES } from "../../../packages/beacon/src/config";

setDefaultTimeout(60_000);
const START = roundAt(T) + 1200;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

const OWNER_TEXT = [
  "Invite people with just an ID",
  "No names or personal details are needed.",
  "Just upload or paste the IDs of the people you want to invite: employee ID, associate ID, vendor ID or customer ID, whichever you use.",
  "Your invitee opens the game link and enters their ID. If it is on your list, they join and play. If it is not, you get a request to approve or decline.",
  "The list and all IDs are auto-deleted within 24 hours after the game ends. A winner's details are kept 365 days in the winners' record.",
];
async function idGame(eid: string) {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
  const o = { ...w, token: s.token as string, aiKey: s.aiKey as string, aiMessage: s.aiMessage as string };
  expect((await o.api("POST", "/api/z", { id: eid, startRound: START, callSeconds: 9, cap: 100, whoCanJoin: "list" }, o.aiKey)).status).toBe(200);
  expect((await o.api("POST", `/api/z/${eid}/publish`, { email: "boss@acme.com", phone: "98765 43210" }, o.token)).status).toBe(200);
  expect((await o.api("PATCH", `/api/z/${eid}/settings`, { verify: "id" }, o.token)).status).toBe(200);
  return o;
}
type O = Awaited<ReturnType<typeof idGame>>;
async function consolePage(o: O, eid: string) {
  const p = await openPage(o.world, {
    url: "http://localhost/zc?e=" + eid, html: "zc.html", scripts: "zgame.js control.js idlist.js zc.js".split(" "), session: { "cbz-org": o.token, "cbz-aimsg": o.aiMessage, "cbz-email": "boss@acme.com" },
    afterLoad: (win: any, f: string) => { if (f === "zgame.js" && win.ZG && !win.ZG.PRIZE_HOUSES) win.ZG.PRIZE_HOUSES = PRIZE_HOUSES; },
  });
  open.push(p); await p.waitFor((x) => /Hello|Last step|Your game|Hi\./i.test(x)); return p;
}
const openStep = async (p: Page, n: number, re: RegExp) => { p.click(`.zc-dot[data-open="${n}"]`); await p.waitFor((x) => re.test(x)); };
const setVal = (p: Page, sel: string, v: string) => { const el = p.$(sel) as any; el.value = v; el.dispatchEvent(new p.win.Event("input", { bubbles: true })); };
const tick = (p: Page, kind: string) => { for (const c of Array.from(p.win.document.querySelectorAll(`[data-cbc="${kind}"] input[type=checkbox]`)) as any[]) { c.checked = true; c.dispatchEvent(new p.win.Event("change", { bubbles: true })); } };

describe("the people screen of an ID game", () => {
  test("shows the owner's text word for word, no Name and no Mobile box, a visible Paste a list button, and keeps PDF and CSV upload", async () => {
    const o = await idGame("IDP-1"); const p = await consolePage(o, "IDP-1");
    await openStep(p, 6, /(people are|person is) on your list/);
    const box = String((p.$("#mypeople #idinvite") as any)?.textContent ?? "");
    for (const line of OWNER_TEXT) expect([line, box.includes(line)]).toEqual([line, true]);
    const chips = Array.from(p.win.document.querySelectorAll("#mypeople [data-mode]")).map((e: any) => e.textContent.trim());
    expect(chips).toEqual(["Paste a list", "Upload a PDF", "Upload a CSV"]); // no "Add a name and number", no contacts, no country
    expect(!!p.$("#rosterTxt")).toBe(true); expect(!!p.$("#gname")).toBe(false); expect(!!p.$("#gphone")).toBe(false);
    expect(/Name, Mobile|Add a name and number|Mobile \(optional\)/i.test(String((p.$("#mypeople") as any)?.textContent ?? "").replace(/No name, mobile number or e-mail address is needed\./, ""))).toBe(false);
    p.click('[data-mode="file"]'); await wait(50); expect(!!p.$("#gfile")).toBe(true);
    p.click('[data-mode="pdf"]'); await wait(50); expect(!!p.$("#gpdf")).toBe(true); expect(p.errors).toEqual([]);
  });
  test("pasting A-1101, A 1101 and A/1101 on three lines adds one person; the row shows the ID, not a name or a number", async () => {
    const o = await idGame("IDP-2"); const p = await consolePage(o, "IDP-2");
    await openStep(p, 6, /(people are|person is) on your list/);
    tick(p, "K6"); setVal(p, "#rosterTxt", "A-1101\nA 1101\nA/1101\nB2202"); await wait(50); p.click("#rosterGo");
    await p.waitFor((x) => /2 people are on your list/.test(x));
    const rows = Array.from(p.win.document.querySelectorAll("#mypeople .zc-prow")).map((e: any) => e.querySelector("b").textContent.trim()).sort();
    expect(rows).toEqual(["A1101", "B2202"]);
    expect(/2 good, 2 duplicates removed/.test(p.text())).toBe(true); expect(p.errors).toEqual([]);
  });
  test("an ID that asked to come in is listed under People asking to join with the ID alone; letting it in and declining another both appear in the invite log", async () => {
    const o = await idGame("IDP-3");
    for (const [i, x] of ["Z 9001", "Z-9002"].entries()) { const r = await o.api("POST", "/api/z/IDP-3/join", { empId: x, device: (String(i) + "d").padEnd(32, "d") }); expect(r.status).toBe(403); }
    const p = await consolePage(o, "IDP-3"); await openStep(p, 6, /People asking to join: 2/);
    const w = String((p.$("#waitpanel") as any).textContent);
    expect(/Z9001/.test(w) && /Z9002/.test(w)).toBe(true); expect(/ - /.test(w.replace(/Asking through[^A-Z]*/g, ""))).toBe(false); // the ID only: no name part
    p.click('#waitpanel [data-decide="admit"]'); await wait(300);
    p.click("#logtoggle"); await p.waitFor(() => !!p.$("#invitelogrows"));
    const log = String((p.$("#invitelogrows") as any).textContent);
    expect(/Z9001|Z9002/.test(log)).toBe(true); expect(/through/.test(log)).toBe(true); expect(/was let in/.test(log)).toBe(true); expect(/asked to join/.test(log)).toBe(true);
    expect(/name|phone|mobile/i.test(log.replace(/No name/, ""))).toBe(false);
  });
});

describe("Who is this game for? has no Anyone-with-the-link choice", () => {
  test.each([[10, INVITES_TEN_FROM_MS], [4, INVITES_TEN_FROM_MS - 1]])("step 2 carries the owner's text; the family switch is visible; it offers 1 to %i with 4 as the default (REG-S1455; a game created before the release keeps 4)", async (max, made) => {
    const o = await idGame("IDP-4"); o.world.raw.prepare("UPDATE engagement SET created_ms=? WHERE id=?").run(made, "IDP-4"); const p = await consolePage(o, "IDP-4");
    await openStep(p, 2, /Invite people with just an ID/);
    expect(/Anyone with the link/i.test(p.text())).toBe(false); expect(!!p.$("#familyswitch")).toBe(true);
    p.click("#familyswitch [data-bool]"); await wait(80);
    const per = Array.from(p.win.document.querySelectorAll('[data-ck="per"]')).map((e: any) => e.textContent.trim());
    expect(per).toEqual(Array.from({ length: max }, (_, i) => String(i + 1)));
    const on = Array.from(p.win.document.querySelectorAll('[data-ck="per"][aria-pressed="true"]')).map((e: any) => e.textContent.trim()); expect(on).toEqual(["4"]);
    expect(p.errors).toEqual([]);
  });
  test("step 1 and step 2 carry the approved start and number wording; 12 seconds is the sentence, 9 changes the number", async () => {
    const o = await idGame("IDP-5"); const p = await consolePage(o, "IDP-5");
    await openStep(p, 1, /The game starts by itself/); expect(p.text()).toMatch(/The game begins at the time you set\. You do nothing\./);
    await openStep(p, 2, /Numbers come by themselves/);
    p.click('[data-ck="spd"][data-v="12"]'); await wait(50); expect(p.text()).toMatch(/A new random number appears every 12 seconds\./);
    p.click('[data-ck="spd"][data-v="9"]'); await wait(50); expect(p.text()).toMatch(/A new random number appears every 9 seconds\./);
  });
});

describe("the join page of an ID game", () => {
  test("has one box, Enter your ID: no name, no mobile number, no e-mail", async () => {
    const o = await idGame("IDJ-1");
    const p = await openPage(o.world, { url: "http://localhost/z?e=IDJ-1", html: "z.html", scripts: ["audio.js", "zgame.js", "guide.js", "z.js"] }); open.push(p);
    await p.waitFor((x) => /Join the game/.test(x));
    expect(!!p.$("#emp")).toBe(true); expect(!!p.$("#nm")).toBe(false); expect(!!p.$("#ph")).toBe(false); expect(!!p.$("#mail")).toBe(false);
    expect(/Enter your ID/.test(p.text())).toBe(true);
    expect(p.win.document.querySelectorAll("#app input:not([type=checkbox])").length).toBe(1);
  });
});
