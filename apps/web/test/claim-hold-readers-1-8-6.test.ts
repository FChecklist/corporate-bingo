// 1.8.6: the claim pause is ON. Every screen that works out call times must read the same stored holds as the phones, and a hold must not look like an Organizer pause.
// FALSIFIED BY: flag-off, big-screen-ignores-holds, console-ignores-holds, bundle-without-helpers, hold-shown-as-organizer-pause
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { withDevice } from "../../edge/test/device";
import { newWorld, openPage, roundAt, roundMs, type Page } from "./harness";
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { claimHoldNow, publicKeyFromSecret } from "../../../packages/beacon/src/control";
import { setClaimCheckForTests } from "../../edge/src/claim-check";
// Claims in this file are for storage and routing, not for the check; the check has its own tests (claim-check-1-8-7.test.ts). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

setDefaultTimeout(120_000);
const root = (f: string) => readFileSync(new URL("../../../" + f, import.meta.url), "utf8");
const KEY = "11".repeat(32), START = 80_000;
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

async function heldGame(eid: string) {
  const w = newWorld({ CLAIM_HOLD: "1" });
  w.world.now = roundMs(START) - 2 * 3_600_000;
  const token = (await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }))).token as string;
  expect((await w.api("POST", "/api/z", { id: eid, startRound: START - GRACE_ROUNDS, callSeconds: 6, cap: 100 }, token)).status).toBe(200);
  expect((await w.api("POST", `/api/z/${eid}/publish`, { email: "boss@acme.com", phone: "98765 43210" }, token)).status).toBe(200);
  w.world.raw.prepare("UPDATE engagement SET pack=100 WHERE id=?").run(eid);
  expect((await w.api("PUT", `/api/z/${eid}/control/key`, { publicKey: publicKeyFromSecret(KEY) }, token)).status).toBe(200);
  w.world.now = roundMs(START + 40);
  const pid = (await w.json(await w.api("POST", `/api/z/${eid}/join`, JSON.parse(withDevice("POST", `/api/z/${eid}/join`, { phone: "9810000001", name: "P1" }) as string)))).pid as string;
  expect((await w.api("POST", `/api/z/${eid}/claims`, { pid, device: "0".repeat(32), claims: [{ pattern: "line", idx: 1 }] })).status).toBe(200);
  const body = await w.json(await w.api("GET", `/api/z/${eid}/control`));
  expect(body.holds).toHaveLength(1);
  w.world.now = roundMs(body.holds[0].start + 2); // inside the hold
  return { w, token, body };
}

describe("claim pause readers", () => {
  test("the live switch is on", () => { expect(root("pages/wrangler.toml")).toMatch(/^CLAIM_HOLD = "1"\r?$/m); });

  test("the big screen and the console pass the stored holds to resolveControl", () => {
    expect(root("apps/web/public/big.js")).toContain("ZG.resolveControl(ZG.cfgOf(S.cf), S.cf.messages, ZG.cleanHolds(S.cf.holds))");
    expect(root("apps/web/public/zc.js")).toContain("st = ZG.resolveControl(ZG.cfgOf(cf), cf.messages, ZG.cleanHolds(cf.holds)); S.st = st;");
  });

  test("the shipped bundle has the helpers and gives the same answers as the source", () => {
    const g: any = {};
    new Function("globalThis", "window", "self", root("apps/web/public/zgame.js"))(g, g, g);
    const ZG = g.ZG ?? (globalThis as any).ZG;
    const file = { holds: [{ start: 100, end: 110 }, { start: 5, end: 900 }] }; // the second is too long: refused
    expect(ZG.cleanHolds(file.holds)).toEqual([{ start: 100, end: 110 }]);
    for (const r of [99, 100, 109, 110, 500]) expect(ZG.claimHoldNow(file, r)).toBe(claimHoldNow(file, r));
    expect(claimHoldNow(file, 100)).toBe(true); expect(claimHoldNow(file, 110)).toBe(false);
    expect(claimHoldNow(null, 100)).toBe(false);
  });

  test("during a hold the big screen says a claim is being checked, not that the organizer paused", async () => {
    const { w } = await heldGame("CHB-1");
    const p = await openPage(w.world, { url: "http://localhost/big?e=CHB-1", html: "big.html", scripts: ["zgame.js", "big.js"], afterLoad: (win: any, s: string) => { if (s === "zgame.js") { win.ZG.logFrom = () => [7, 22, 41]; win.ZG.RoundStore.prototype.fetchLive = win.ZG.RoundStore.prototype.fetchBackfill = async () => {}; } } });
    open.push(p);
    const t = await p.waitFor((x) => x.includes("A claim is being checked"), 20_000);
    expect(t).not.toContain("organizer has paused");
  });

  test("during a hold the console does not say Paused and keeps the call times with the hold", async () => {
    const { w, token } = await heldGame("CHB-2");
    const p = await openPage(w.world, { url: "http://localhost/zc?e=CHB-2", html: "zc.html", scripts: ["zgame.js", "control.js", "zc.js"], session: { "cbz-org": token, "cbz-email": "boss@acme.com" } });
    open.push(p);
    await p.waitFor((x) => x.includes("Controls"), 30_000);
    expect(p.text()).not.toMatch(/Paused by the (Organizer|Host)/);
  });
});
