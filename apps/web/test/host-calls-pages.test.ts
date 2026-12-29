// Project CORP_TAMBOLA (Corporate Bingo) 1.13.0, 29 Dec 2026. REG-S1290 on the screens: the console's choice in step 2, the Game day "Next number" button and its states,
// and the big screen. The real page scripts run in a DOM against the real Worker code; the public randomness is the test's own.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { newWorld, openPage, roundAt, roundMs, type Page } from "./harness";
import { HOST_CALL_FROM_MS } from "../../edge/src/hostcall";
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { nextMessage, publicKeyFromSecret, readPublished, signControlWithSecret, type KV } from "../../../packages/beacon/src/control";
import type { Fetcher, Round } from "../../../packages/beacon/src";

setDefaultTimeout(120_000);
const KEY = "11".repeat(32);
const NOW = HOST_CALL_FROM_MS + 3_600_000;
const START = roundAt(NOW) + 2400;
const rnd = (r: number) => createHash("sha256").update("fake" + r).digest("hex");
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

async function setup(eid: string, host: boolean) {
  const w = newWorld();
  w.world.now = NOW;
  const token = (await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }))).token as string;
  expect((await w.api("POST", "/api/z", { id: eid, startRound: START - GRACE_ROUNDS, callSeconds: 12, cap: 100, ...(host ? { callMode: "host" } : {}) }, token)).status).toBe(200);
  expect((await w.api("POST", `/api/z/${eid}/publish`, { email: "boss@acme.com", phone: "98765 43210" }, token)).status).toBe(200);
  w.world.raw.prepare("UPDATE engagement SET pack=100 WHERE id=?").run(eid);
  expect((await w.api("PUT", `/api/z/${eid}/control/key`, { publicKey: publicKeyFromSecret(KEY) }, token)).status).toBe(200);
  const kv: KV = { get: async (k) => (w.world.raw.prepare("SELECT v FROM kv WHERE k=?").get(k) as any)?.v ?? null, put: async () => {} };
  return { w, token, kv };
}
type X = Awaited<ReturnType<typeof setup>>;
const fakeBeacon = (x: X, win: any) => {
  const fetcher: Fetcher = async (url) => { const last = url.split("/").pop()!, nowR = roundAt(x.w.world.now), r = last === "latest" ? nowR : Number(last); if (r > nowR) return { ok: false, status: 404, json: async () => ({}) }; return { ok: true, status: 200, json: async () => ({ round: r, randomness: rnd(r), signature: "aa" } as Round) }; };
  const Orig = win.ZG.RoundStore;
  win.ZG.RoundStore = class extends Orig { constructor(o: any = {}) { super({ ...o, fetcher, mirrors: ["https://a.test", "https://b.test", "https://c.test"], timeoutMs: 500 }, (y: any) => y.signature === "aa" && y.randomness === rnd(y.round)); } };
  win.ZG.fetchRound = async (r: any) => { const res = await fetcher(`x/${r}`); return res.ok ? res.json() : null; };
};
async function consolePage(x: X, eid: string) {
  const p = await openPage(x.w.world, {
    url: `http://localhost/zc?e=${eid}`, html: "zc.html", scripts: ["zgame.js", "control.js", "zc.js"], session: { "cbz-org": x.token, "cbz-email": "boss@acme.com" },
    afterLoad: (win: any, f: string) => {
      if (f === "zgame.js" && win.ZG) fakeBeacon(x, win);
      // the browser's signing-key store needs a real browser: the page's own TBControl.sign is given the test's key
      if (f === "control.js") win.TBControl.sign = async (code: string, _a: unknown, action: any, o: any = {}) => signControlWithSecret(KEY, nextMessage((await readPublished(x.kv, code))!, roundAt(x.w.world.now), { action, ...o }));
    },
  });
  open.push(p); return p;
}
const openStep = async (p: Page, n: number) => { await p.waitFor(() => !!p.$(`[data-open="${n}"]`), 20_000); p.click(`[data-open="${n}"]`); };
const file = (x: X, eid: string) => readPublished(x.kv, eid);

describe("the console: who calls the numbers", () => {
  test("step 2 offers the choice; saving stores it, and the control file follows", async () => {
    const x = await setup("HCP-SET", false);
    const c = await consolePage(x, "HCP-SET");
    await openStep(c, 2); await c.waitFor((t) => /Who calls the numbers\?/.test(t), 20_000);
    c.click('[data-ck="cm"][data-v="host"]');
    await c.waitFor((t) => /Nobody can choose which number comes/.test(t));
    c.click('[data-save="2"]');
    await c.waitFor((t) => /Saved\./.test(t), 20_000);
    expect((await x.w.json(await x.w.api("GET", "/api/z/HCP-SET/info"))).callMode).toBe("host");
    expect((await file(x, "HCP-SET"))!.callMode).toBe("host");
    expect(c.errors).toEqual([]);
  });
});

describe("the console: a manual start in a host-called game", () => {
  test("the Start card does not say the game calls by itself", async () => {
    const x = await setup("HCP-MAN", true);
    expect((await x.w.api("POST", "/api/z/HCP-MAN/startmode", { startMode: "manual" }, x.token)).status).toBe(200);
    const c = await consolePage(x, "HCP-MAN");
    await openStep(c, 9);
    await c.waitFor((t) => /You press Start/.test(t) && /presses Next number for each number/.test(t), 20_000);
    expect(c.text()).not.toMatch(/calls the numbers by itself/);
  });
});

describe("Game day and the big screen", () => {
  test("the button is off before the start; a press releases one number; the big screen waits for the host and then shows it", async () => {
    const x = await setup("HCP-DAY", true);
    const c = await consolePage(x, "HCP-DAY");
    await openStep(c, 9); await c.waitFor((t) => /Call the numbers/.test(t), 20_000);
    expect((c.$("#nextnum") as any).disabled).toBe(true);
    expect(c.text()).toMatch(/The game has not started yet/);
    x.w.world.now = roundMs(START + 3);
    await c.waitFor((t) => /Press when you are ready for the next number/.test(t), 30_000);
    const big = await openPage(x.w.world, { url: "http://localhost/big.html?e=HCP-DAY", html: "big.html", scripts: ["zgame.js", "big.js"], afterLoad: (win, f) => { if (f === "zgame.js") fakeBeacon(x, win); } });
    open.push(big);
    await big.waitFor((t) => /Waiting for the host/.test(t), 30_000);
    c.click("#nextnum");
    await c.waitFor((t) => /Your press is sent/.test(t), 30_000);
    expect((await file(x, "HCP-DAY"))!.messages.map((m) => m.action)).toEqual(["next"]);
    x.w.world.now += 15_000;
    await c.waitFor((t) => /1 of 75 called/.test(t) && /Press when you are ready/.test(t), 30_000);
    await big.waitFor((t) => /1 of 75 numbers called/.test(t) && /Waiting for the host/.test(t), 30_000);
    expect(c.errors).toEqual([]); expect(big.errors).toEqual([]);
  });
});
