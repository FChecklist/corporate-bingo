// Audit A of 1.8.6: only the last 20 holds were kept, so numbers already called moved after hold 21; and the game log said the organizer had paused.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
setDefaultTimeout(120_000);
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { MAX_HOLDS, ControlTracker, SAFETY_STANDARD, callRound, cleanHolds, publicKeyFromSecret } from "../../../packages/beacon/src/control";
import { startClaimHold, storedHolds } from "../src/claimhold";
import { callTimeMs } from "../src/lifecycle";
import { gameLogEvents } from "../src/gamelog";
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";

const T = Date.UTC(2026, 9, 1, 10, 0, 0), G = 1692803367;
const roundAt = (ms: number) => Math.floor((ms / 1000 - G) / 3) + 1;
const OPEN = roundAt(T) + 2400, START = OPEN + GRACE_ROUNDS, AT = T + 2 * 3_600_000; // calls start after the grace rounds
const setup = async () => {
  const d = makeD1(), env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "http://localhost", CLAIM_HOLD: "1" } as any as Env;
  const call = async (method: string, path: string, body?: unknown, now = T) => handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", "x-organizer": "plat" }, body: body ? JSON.stringify(body) : undefined }), env, now);
  expect((await call("POST", "/api/z", { id: "CH-9", startRound: OPEN, callSeconds: 9, cap: 100, rounds: 5 })).status).toBe(200);
  d.raw.prepare("UPDATE engagement SET pack=100 WHERE id='CH-9'").run();
  expect((await call("PUT", "/api/z/CH-9/control/key", { publicKey: publicKeyFromSecret("11".repeat(32)) })).status).toBe(200);
  return { env, raw: d.raw, call };
};

describe("many claim holds", () => {
  test("60 holds over several rounds: a call already made never moves, on the phone or on the server", async () => {
    const { env, raw, call } = await setup();
    const e = raw.query("SELECT * FROM engagement WHERE id='CH-9'").get() as any;
    const control = async (now: number) => (await (await call("GET", "/api/z/CH-9/control", undefined, now)).json()) as any;
    const first = await control(T);
    const phone = new ControlTracker({ pubKey: first.pubKey, maxPauseRounds: first.maxPauseRounds, leadRounds: first.leadRounds }, "CH-9", SAFETY_STANDARD, roundAt(T));
    const made = new Map<number, number>(); // call number on the whole schedule -> the public round it used
    const look = async (now: number) => {
      expect(await phone.ingest(roundAt(now), await control(now))).toBe(true);
      for (const [k, r] of made) expect(callRound(phone.state, START, 3, k)).toBe(r);
      for (let k = made.size; k < 375; k++) { const r = callRound(phone.state, START, 3, k)!; if (r > roundAt(now)) break; made.set(k, r); }
    };
    for (let h = 0; h < 60; h++) {
      const t = AT + h * 90_000;
      expect(await startClaimHold(env, "CH-9", t)).toBe(true);
      for (let s = 1; s < 90; s += 6) await look(t + s * 1000);
    }
    expect(await storedHolds(env, "CH-9")).toHaveLength(60);
    expect(phone.holds).toHaveLength(60);
    expect(made.size).toBeGreaterThan(75); // more than one round was played
    const server = await callTimeMs(env as any, e, 1, 74);
    expect(server).toBe((G + (made.get(74)! - 1) * 3) * 1000);
  });
  test("at the cap no new hold is made and no old one is dropped; every reader takes them all", async () => {
    const { env, raw } = await setup();
    const iv = Array.from({ length: MAX_HOLDS }, (_, i) => ({ start: 100 + i * 30, cap: 120 + i * 30, base: 0, k: 1, tLast: 0, end: 105 + i * 30 }));
    raw.prepare("INSERT INTO kv(k,v) VALUES('chold/CH-9',?)").run(JSON.stringify({ iv }));
    expect(await startClaimHold(env, "CH-9", AT)).toBe(false);
    const all = await storedHolds(env, "CH-9");
    expect(all).toHaveLength(MAX_HOLDS); expect(all[0]!.start).toBe(100);
    expect(cleanHolds(all)).toEqual(all);
  });
  test("the game log does not say the organizer paused for a claim check", () => {
    const base = { id: "CH-9", startRound: OPEN, callSeconds: 9, rounds: 1, breaks: [], endMs: (G + (START + 400) * 3) * 1000, endSrc: "phones", winners: [], lines: {} };
    const st = { intervals: [{ start: START + 30, end: START + 35 }], stopRound: null };
    expect(gameLogEvents({ ...base, st, pauses: [] }).filter((x) => x.kind === "pause" || x.kind === "restart")).toEqual([]);
    expect(gameLogEvents({ ...base, st, pauses: [{ start: START + 60, end: START + 70 }] }).filter((x) => x.kind === "pause")).toHaveLength(1);
  });
});
