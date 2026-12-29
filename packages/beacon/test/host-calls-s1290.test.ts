// Project CORP_TAMBOLA (Corporate Bingo) 1.13.0, CHG-CORP_TAMBOLA-20261229-BGHOSTCALL, 29 Dec 2026. REG-S1290: the Host or the Organizer presses for each next number.
// A whole simulated host-called game (real Worker, real phone runtime, fake public randomness and clock), then the refusals: time bounds, old saved pages, limits, old games.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { bytesToHex } from "@noble/hashes/utils";
import { sha256 } from "@noble/hashes/sha256";
import { type Env } from "../../../apps/edge/src/worker";
import { handle } from "../../../apps/edge/test/with-terms";
import { makeD1 } from "../../../apps/edge/test/d1-sqlite";
import { HOST_CALL_FROM_MS, hostEndWords } from "../../../apps/edge/src/hostcall";
import { gameLogEvents } from "../../../apps/edge/src/gamelog";
import { setDrandFetchForTests } from "../../../apps/edge/src/lifecycle";
import { PhoneRuntime, type PhoneDeps } from "../src/phone-runtime";
import { completionIndexKey, fateOf, ticketsFor } from "../src/game";
import { GRACE_ROUNDS, HOST_CALL_MAX } from "../src/config";
import { NEXT_REFUSALS, nextMessage, publicKeyFromSecret, readPublished, signControlWithSecret, type ControlAction, type KV } from "../src/control";
import { deriveCalls, roundAt, roundTimeMs, type Fetcher, type Round } from "../src";

setDefaultTimeout(180_000);
const EID = "CALL-1", PLAT = { "x-organizer": "plat" };
const ORG = "11".repeat(32), GUEST = "33".repeat(32);
const NEW = HOST_CALL_FROM_MS + 3_600_000, OLD = HOST_CALL_FROM_MS - 3_600_000;
const rnd = (r: number) => bytesToHex(sha256(new TextEncoder().encode("fake" + r)));
const REWARDS = [{ pattern: "line", ordinal: 1, text: "Mug" }, { pattern: "line", ordinal: 2, text: "Pen" }, { pattern: "blackout", ordinal: 1, text: "Voucher" }];
let env: Env, raw: ReturnType<typeof makeD1>["raw"], t = 0, T0 = 0, START = 0;
const now = () => T0 + t;
const call = (method: string, path: string, body?: unknown, h: Record<string, string> = {}) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...h }, body: body === undefined ? undefined : JSON.stringify(body) }), env, now());
const j = async (r: Response) => (await r.json()) as any;
const kv = (): KV => ({ get: async (k) => (raw.query("SELECT v FROM kv WHERE k=?").get(k) as any)?.v ?? null, put: async () => {} });

async function setup(createdAt: number, over: Record<string, unknown> = {}, id = EID) {
  const d = makeD1(); raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "http://localhost", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
  START = roundAt(createdAt) + 2000; T0 = createdAt; t = 0;
  const r = await call("POST", "/api/z", { id, startRound: START - GRACE_ROUNDS, callSeconds: 9, cap: 50, rewards: REWARDS, callMode: "host", ...over }, PLAT);
  return r;
}
const key = async (id = EID) => expect((await call("PUT", `/api/z/${id}/control/key`, { publicKey: publicKeyFromSecret(ORG) }, PLAT)).status).toBe(200);
const message = async (action: ControlAction, at = now(), secret = ORG, id = EID) => signControlWithSecret(secret, nextMessage((await readPublished(kv(), id))!, roundAt(at), { action }));
const post = async (msg: unknown, id = EID) => { const r = await call("POST", `/api/z/${id}/control`, { message: msg }); return { status: r.status, body: await j(r) }; };

const api: PhoneDeps["api"] = async (method, path, body) => {
  const r = await call(method, path, body), b = await r.json().catch(() => ({})) as any;
  if (!r.ok) throw Object.assign(new Error(b.error ?? "http " + r.status), { status: r.status, code: b.code });
  return b;
};
const fetcher: Fetcher = async (url) => {
  const last = url.split("/").pop()!, nowR = roundAt(now()), r = last === "latest" ? nowR : Number(last);
  if (r > nowR) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => ({ round: r, randomness: rnd(r), signature: "aa" } as Round) };
};
async function join(n: number) {
  const mem = new Map<string, string>();
  const p = new PhoneRuntime(EID, { api, noEarlyEnd: true, mono: () => t, store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) }, beacon: { fetcher, mirrors: ["https://a.test", "https://b.test"], timeoutMs: 500 }, verify: (x) => x.signature === "aa" && x.randomness === rnd(x.round) });
  await p.boot(); expect(await p.join("9" + (100000000 + n), "P" + n)).toBe(true);
  return p;
}
setDrandFetchForTests(async (r) => (r !== "latest" && r <= roundAt(now()) ? { round: r, randomness: rnd(r), signature: "aa" } : null));
afterAll(() => setDrandFetchForTests(null));

describe("a whole host-called game", () => {
  test("nothing comes without a press; 75 presses give the public numbers; phones, store and winners record agree", async () => {
    expect((await setup(NEW)).status).toBe(200);
    await key();
    const all: PhoneRuntime[] = []; for (let n = 1; n <= 5; n++) all.push(await join(n));
    expect((await j(await call("GET", `/api/z/${EID}/info`))).callMode).toBe("host");
    T0 = roundTimeMs(START + 3); t = 0; // the start time has passed
    for (let i = 0; i < 5; i++) { t += 3000; for (const p of all) await p.tick(); }
    for (const p of all) { const v = p.view(); expect(v.log).toEqual([]); expect(v.waitingForHost).toBe(true); expect(v.nextCallInSec).toBeNull(); }
    const rounds: number[] = [];
    for (let k = 0; k < 75; k++) {
      const msg = await message("next");
      expect((await post(msg)).status).toBe(200);
      rounds.push(msg.atBeaconRound);
      for (let i = 0; i < 4; i++) { t += 3000; for (const p of all) { const v = await p.tick(); if (v.claim?.open.length) await p.claimNow(); } }
    }
    t += 60_000; for (const p of all) await p.tick();
    await call("GET", `/api/z/${EID}/results`);
    for (let i = 0; i < 3; i++) { t += 30_000; for (const p of all) await p.tick(); }
    const log = deriveCalls(EID, rounds.map(rnd));
    for (const p of all) expect(p.view().log).toEqual(log);
    // every card pressed in time: earliest call first, on the same call the fixed public order
    const want: string[] = [];
    for (const k of ["line", "blackout"] as const) {
      const left = all.map((p) => ({ pid: p.pid!, idx: completionIndexKey(ticketsFor(EID, p.pid!, 1), k, log) })).filter((x) => x.idx >= 0);
      for (const ordinal of REWARDS.filter((r) => r.pattern === k).map((r) => r.ordinal)) {
        left.sort((a, b) => a.idx - b.idx || (fateOf(EID, a.pid, k, ordinal) < fateOf(EID, b.pid, k, ordinal) ? -1 : 1));
        const w = left.shift(); if (w) want.push(`${k}:${ordinal}:${w.idx}:${w.pid}`);
      }
    }
    const got = (raw.query("SELECT pattern,ordinal,idx,pids FROM settled WHERE eid=?").all(EID) as any[]).map((r) => `${r.pattern}:${r.ordinal}:${r.idx}:${JSON.parse(r.pids)[0]}`).sort();
    expect(got).toEqual(want.sort());
    expect((raw.query("SELECT COUNT(*) AS c FROM winner WHERE eid=?").get(EID) as any).c).toBe(want.length);
    const extra = await post(await message("next"));
    expect(extra.status).toBe(422); expect(extra.body.error).toBe(NEXT_REFUSALS.done);
  });
});

describe("a press is bound to the present moment", () => {
  test("before the start, back-dated, held, future-dated, too soon and a guest key are all refused; pause blocks it", async () => {
    await setup(NEW); await key();
    const early = await post(await message("next"));
    expect(early.status).toBe(422); expect(early.body.error).toBe(NEXT_REFUSALS.early);
    T0 = roundTimeMs(START + 100); t = 0;
    for (const at of [now() - 60_000, now() - 6_000, now() + 60_000]) { const r = await post(await message("next", at)); expect(r.status).toBe(422); expect(r.body.error).toBe(NEXT_REFUSALS.lead); }
    const held = await message("next"); t += 12_000;
    expect((await post(held)).status).toBe(422);
    expect((await post(await message("next", now(), GUEST))).status).toBe(403);
    const first = await message("next");
    expect((await post(first)).status).toBe(200);
    expect((await post(first)).body.duplicate).toBe(true);
    const soon = await post(await message("next"));
    expect(soon.status).toBe(422); expect(soon.body.error).toBe(NEXT_REFUSALS.order);
    t += 30_000;
    expect((await post(await message("pause"))).status).toBe(200);
    t += 60_000;
    const paused = await post(await message("next"));
    expect(paused.status).toBe(422); expect(paused.body.error).toBe(NEXT_REFUSALS.paused);
    expect((await readPublished(kv(), EID))!.messages.filter((m) => m.action === "next")).toHaveLength(1);
  });
  test("with a manual start nothing can be pressed before Start", async () => {
    await setup(NEW); await key();
    expect((await call("POST", `/api/z/${EID}/startmode`, { startMode: "manual" }, PLAT)).status).toBe(200);
    T0 = roundTimeMs(START + 100); t = 0;
    const r = await post(await message("next"));
    expect(r.status).toBe(422); expect(r.body.error).toBe(NEXT_REFUSALS.start);
    expect((await call("POST", `/api/z/${EID}/startgame`, {}, PLAT)).status).toBe(200);
    t += (GRACE_ROUNDS + 3) * 3000;
    expect((await post(await message("next"))).status).toBe(200);
  });
});

describe("the report and the game log count what was really called", () => {
  test("a game left after 3 presses, or ended by the organizer, never says all numbers were called", () => {
    expect(hostEndWords(3, 1, false, false)).toBe("The game was closed after 3 numbers had been called: no further number was pressed for.");
    expect(hostEndWords(0, 1, false, false)).toMatch(/without any number being called/);
    expect(hostEndWords(1, 1, true, false)).toBe("The organizer ended the game after 1 number had been called.");
    expect(hostEndWords(75, 1, false, false)).toBe("All 75 numbers were called.");
    const nextRounds = [START, START + 4, START + 8], at = (r: number) => roundTimeMs(r);
    const base = { id: EID, startRound: START - GRACE_ROUNDS, callSeconds: 9, rounds: 1, breaks: [], winners: [], lines: { line: 2, blackout: 1 }, hostCalled: true, endSrc: "schedule" };
    for (const stopRound of [null, START + 20]) {
      const ev = gameLogEvents({ ...base, st: { intervals: [], stopRound, host: true, nextRounds } as any, endMs: at(START + 20) + 60_000 });
      expect(ev.filter((e) => e.kind === "call")).toHaveLength(3);
      const end = ev.find((e) => e.kind === "end")!.text;
      expect(end).toContain("after 3 numbers had been called");
      expect(end).not.toMatch(/All 75|All prizes/);
    }
  });
});

describe("old saved pages, limits and other games", () => {
  test("a page that does not say it understands presses cannot join and is told to hold", async () => {
    await setup(NEW);
    const old = await call("POST", `/api/z/${EID}/join`, { phone: "9100000001", name: "Old", device: "ab".repeat(16) });
    expect(old.status).toBe(423); expect((await j(old)).code).toBe("reload");
    expect((await j(await call("GET", `/api/z/${EID}/control`))).locked).toBe(true); // even before any key exists
    await key();
    expect((await j(await call("GET", `/api/z/${EID}/control`))).locked).toBe(true);
    const fresh = await j(await call("GET", `/api/z/${EID}/control?hc=1`));
    expect(fresh.locked).toBeUndefined(); expect(fresh.callMode).toBe("host");
  });
  test("up to 100 people (free Workers plan); only new games; the default game is as before", async () => {
    expect(HOST_CALL_MAX).toBe(100);
    const big = await setup(NEW, { cap: 101 });
    expect(big.status).toBe(409); expect((await j(big)).error).toMatch(/Games above 100 people are called by the game itself/);
    expect((await setup(NEW, { cap: 100 })).status).toBe(200);
    expect((await call("PATCH", `/api/z/${EID}/settings`, { cap: 101 }, PLAT)).status).toBe(409);
    expect((await setup(NEW, { cap: 500, callMode: "auto" })).status).toBe(200); // automatic games are not limited by this
    expect((await call("PATCH", `/api/z/${EID}/settings`, { callMode: "host" }, PLAT)).status).toBe(409);
    expect((await setup(OLD)).status).toBe(409);
    expect((await setup(OLD, { callMode: "auto" })).status).toBe(200);
    expect((await call("PATCH", `/api/z/${EID}/settings`, { callMode: "host" }, PLAT)).status).toBe(409);
    expect((await setup(NEW, { callMode: undefined })).status).toBe(200);
    expect((await j(await call("GET", `/api/z/${EID}/info`))).callMode).toBeUndefined();
    expect((await call("GET", `/api/z/${EID}/control`)).status).toBe(404);
    await key();
    const r = await post(await message("next"));
    expect(r.status).toBe(422); expect(r.body.error).toBe(NEXT_REFUSALS.auto);
  });
  test("the setting can be changed before the start and the control file follows", async () => {
    await setup(NEW, { callMode: "auto" }); await key();
    expect((await call("PATCH", `/api/z/${EID}/settings`, { callMode: "host" }, PLAT)).status).toBe(200);
    expect((await readPublished(kv(), EID))!.callMode).toBe("host");
    expect((await call("PATCH", `/api/z/${EID}/settings`, { callMode: "auto" }, PLAT)).status).toBe(200);
    expect((await readPublished(kv(), EID))!.callMode).toBeUndefined();
  });
});
