// Phase 1 batch 2: REG-S1320 (move a card to a new phone) and REG-S1292 (the game log names who paused). REG-S1303 is covered in clone.test.ts.
import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
setDefaultTimeout(60_000);
import { deviceOf, withDevice } from "./device";
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { gameLogEvents } from "../src/gamelog";

const T = Date.UTC(2026, 9, 1, 10, 0, 0);
const START = Math.floor((T / 1000 - 1692803367) / 3) + 1 + 2400;
let env: Env; let raw: ReturnType<typeof makeD1>["raw"];
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: withDevice(method, path, body) }), env, T);
const j = async (r: Response) => (await r.json()) as any;
const P = { "x-organizer": "plat" };
const PHONE = "9810000001";
beforeEach(() => { const d = makeD1(); raw = d.raw; env = { DB: d.db, DATA_KEY: "a-test-only-key", ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "http://localhost", PHONE_SALT: "salt" } as unknown as Env; });
const make = async (id: string, extra: Record<string, unknown> = {}) => expect((await call("POST", "/api/z", { id, startRound: START, callSeconds: 9, cap: 100, ...extra }, P)).status).toBe(200);

describe("REG-S1320: the same ticket on a second phone", () => {
  test("is refused with the ask-the-Organizer words; after Move to this phone (mobile or ticket number) the new phone gets it", async () => {
    for (const [id, who] of [["MV-1", { phone: PHONE }], ["MV-2", { seat: 1 }]] as const) {
      await make(id);
      expect((await call("POST", `/api/z/${id}/join`, { phone: PHONE, name: "Asha" })).status).toBe(200);
      const second = { phone: PHONE, name: "Asha", device: deviceOf("9999999999") };
      const r = await call("POST", `/api/z/${id}/join`, second);
      expect(r.status).toBe(423); expect((await j(r)).error).toMatch(/already open on another phone.*ask the Organizer to confirm.*Move to this phone/);
      expect((await call("POST", `/api/z/${id}/unbind`, who, P)).status).toBe(200);
      expect((await call("POST", `/api/z/${id}/join`, second)).status).toBe(200);
    }
  });
  test("an empty request and an unknown ID say so plainly", async () => {
    await make("MV-3");
    const none = await call("POST", "/api/z/MV-3/unbind", {}, P); expect(none.status).toBe(400); expect((await j(none)).error).toMatch(/their ID, their mobile number/);
    expect((await call("POST", "/api/z/MV-3/unbind", { empId: "E-404" }, P)).status).toBe(404);
    expect((await call("POST", "/api/z/MV-3/unbind", { empId: "404", phone: "404" }, P)).status).toBe(404); // a short number is read as an ID, not refused as a bad mobile number
  });
});

describe("REG-S1292: the game log names the role that paused", () => {
  const R = Math.floor((T / 1000 - 1692803367) / 3) + 1;
  const base = { id: "GL-1", startRound: R, callSeconds: 9, rounds: 1, breaks: [], endMs: (1692803367 + (R + 2000) * 3) * 1000, endSrc: "calls", winners: [], lines: {} };
  const iv = [{ start: R + 40, end: R + 60 }];
  const text = (signed: any[]) => gameLogEvents({ ...base, st: { intervals: iv, stopRound: null }, signed }).map((e) => e.text).join("\n");
  test("a Host's Pause and Resume", () => {
    const t = text([{ action: "pause", atBeaconRound: R + 40, by: "host" }, { action: "resume", atBeaconRound: R + 60, by: "host" }]);
    expect(t).toMatch(/Paused by the Host at /); expect(t).toMatch(/Resumed by the Host\. Play restarted at /);
  });
  test("the Organizer's Pause; a pause that ended by itself names nobody for the restart", () => {
    const t = text([{ action: "pause", atBeaconRound: R + 40, by: "organizer" }]);
    expect(t).toMatch(/Paused by the Organizer at /); expect(t).not.toMatch(/Resumed by/); expect(t).toMatch(/Play restarted at /);
  });
});
