// CORP_TAMBOLA | Corporate Bingo | CHG-CORP_TAMBOLA-20270102-JOIN | 2 Jan 2027
// Walks the join a real player walks in a new game with the default free settings, ID joining switched on as on the live site.
// Before this fix an ID that was not on the list was told to check a mobile number, and no box for the name the server wanted was shown.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { newWorld, openPage, roundAt, type Page } from "./harness";

setDefaultTimeout(120_000);
const NOW = Date.UTC(2027, 0, 2, 10, 0, 0); // after the ID-and-invitation rules began
const flag = globalThis as { __OWNER28_OFF?: boolean };
let was: boolean | undefined, open: Page[] = [];
beforeEach(() => { was = flag.__OWNER28_OFF; flag.__OWNER28_OFF = false; });
afterEach(async () => { flag.__OWNER28_OFF = was; for (const p of open) await p.close(); open = []; });

describe.each([["ID-only switch on (the live site)", "1"], ["ID-only switch off", "0"]])("a player who is not on the list, %s", (_label, idOnly) => {
  test("is asked for a name and a location, never a mobile number, waits, is let in and gets a card", async () => {
    const w = newWorld({ ID_ONLY: idOnly }); w.world.now = NOW;
    const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
    // the game the console makes by default: by invitation, people give an ID (the test helper would otherwise say "mobile" for a game that does not say)
    const made = await w.api("POST", "/api/z", { id: "JOIN-1", startRound: roundAt(NOW) + 1200, callSeconds: 12, cap: 10, whoCanJoin: "list", demo: false, verify: "id" }, s.aiKey); expect([made.status, (await w.json(made)).error]).toEqual([200, undefined]);
    expect((await w.api("POST", "/api/z/JOIN-1/publish", { email: "boss@acme.com", phone: "98765 43210" }, s.token)).status).toBe(200);
    const p = await openPage(w.world, { url: "http://localhost/z?e=JOIN-1", html: "z.html", scripts: ["audio.js", "zgame.js", "guide.js", "z.js"] }); open.push(p);
    await p.waitFor((x) => /Join the game/.test(x));
    const type = (sel: string, v: string) => { const el = p.$(sel) as any; el.value = v; el.dispatchEvent(new p.win.Event("input", { bubbles: true })); };
    expect(!!p.$("#ph")).toBe(false);
    type("#emp", "TEST01"); if (p.$("#loc")) type("#loc", "Pune"); p.click("#go");
    // the server now needs a name (and a location): the boxes appear and the words say so
    await p.waitFor((x) => /Please type your name and your location/.test(x));
    expect(/mobile number is needed here|valid mobile number/i.test(String(p.win.document.body.textContent))).toBe(false);
    expect([!!p.$("#nm"), !!p.$("#loc"), !!p.$("#ph")]).toEqual([true, true, false]);
    await p.waitFor(() => !!p.$("#nm") && !p.$("#go").disabled, 30_000); // the page may paint the words before the button is ready again
    await new Promise((r) => setTimeout(r, 600)); // the guide puts the cursor in the box just after the words appear; a person presses later than that
    type("#nm", "Test Player"); type("#loc", "Pune"); p.click("#go");
    await p.waitFor((x) => /Please wait a moment/.test(x), 30_000);
    const list = await w.json(await w.api("GET", "/api/z/JOIN-1/waiting", undefined, s.token));
    expect(list.waiting.length).toBe(1);
    expect((await w.api("POST", `/api/z/JOIN-1/waiting/${list.waiting[0].id}`, { decision: "admit" }, s.token)).status).toBe(200);
    await p.waitFor((x) => /Your card/.test(x), 30_000);
    expect(w.world.raw.prepare("SELECT COUNT(*) AS c FROM seat WHERE eid='JOIN-1'").get()).toEqual({ c: 1 });
    expect(p.errors).toEqual([]);
  });
});
