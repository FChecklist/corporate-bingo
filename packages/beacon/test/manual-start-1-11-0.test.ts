// Project CORP_TAMBOLA (Corporate Bingo) 1.11.0, CHG-CORP_TAMBOLA-20261228-BGSTART, 28 Dec 2026. Manual Start with automatic calls (REG-S0427).
// A whole simulated game: real Worker, real phone runtime, fake public randomness and clock. Then the edges.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { bytesToHex } from "@noble/hashes/utils";
import { sha256 } from "@noble/hashes/sha256";
import { type Env } from "../../../apps/edge/src/worker";
import { handle } from "../../../apps/edge/test/with-terms";
import { makeD1 } from "../../../apps/edge/test/d1-sqlite";
import { endBoundMs, lifecycleTick, schedule, setDrandFetchForTests } from "../../../apps/edge/src/lifecycle";
import { MANUAL_START_FROM_MS, NEVER_STARTED_MS, chooseStart, manualStartAllowed, pressStart } from "../../../apps/edge/src/manualstart";
import { PhoneRuntime, type PhoneDeps } from "../src/phone-runtime";
import { completionIndexKey, fateOf, ticketsFor } from "../src/game";
import { GRACE_ROUNDS } from "../src/config";
import { deriveCalls, roundAt, roundTimeMs, type Fetcher, type Round } from "../src";

setDefaultTimeout(180_000);
const EID = "MSTART-1", CALL = 9, STRIDE = CALL / 3, PLAT = { "x-organizer": "plat" };
const rnd = (r: number) => bytesToHex(sha256(new TextEncoder().encode("fake" + r)));
const NEW = MANUAL_START_FROM_MS + 86_400_000, OLD = MANUAL_START_FROM_MS - 30 * 86_400_000;
const REWARDS = [{ pattern: "line", ordinal: 1, text: "Mug" }, { pattern: "line", ordinal: 2, text: "Pen" }, { pattern: "blackout", ordinal: 1, text: "Voucher" }];
let env: Env, raw: ReturnType<typeof makeD1>["raw"], t = 0, T0 = 0, PLANNED = 0;
const now = () => T0 + t;
const call = (method: string, path: string, body?: unknown, h: Record<string, string> = {}) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...h }, body: body === undefined ? undefined : JSON.stringify(body) }), env, now());
const j = async (r: Response) => (await r.json()) as any;
const row = () => raw.query("SELECT * FROM engagement WHERE id=?").get(EID) as any;
const mode = (startMode: string, h: Record<string, string> = PLAT) => call("POST", `/api/z/${EID}/startmode`, { startMode }, h);
const press = (h: Record<string, string> = PLAT) => call("POST", `/api/z/${EID}/startgame`, {}, h);
const info = async () => j(await call("GET", `/api/z/${EID}/info`));
const control = () => call("GET", `/api/z/${EID}/control`);
/** Jump the clock to `ms`. */
const at = (ms: number) => { t = ms - T0; };

/** A game created at `createdAt`, planned to start `rounds` beacon rounds (3 s each) later. */
async function setup(createdAt: number, cap = 50, rounds = 400) {
  const d = makeD1(); raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "http://localhost", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
  PLANNED = roundAt(createdAt) + rounds; T0 = createdAt; t = 0;
  expect((await call("POST", "/api/z", { id: EID, startRound: PLANNED, callSeconds: CALL, cap, rewards: REWARDS }, PLAT)).status).toBe(200);
}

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
const mkPhone = () => {
  const mem = new Map<string, string>();
  return new PhoneRuntime(EID, { api, noEarlyEnd: true, mono: () => t, store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) }, beacon: { fetcher, mirrors: ["https://a.test", "https://b.test"], timeoutMs: 500 }, verify: (x) => x.signature === "aa" && x.randomness === rnd(x.round) });
};
async function join(n: number) { const p = mkPhone(); await p.boot(); expect(await p.join("9" + (100000000 + n), "P" + n)).toBe(true); return p; }
setDrandFetchForTests(async (r) => (r !== "latest" && r <= roundAt(now()) ? { round: r, randomness: rnd(r), signature: "aa" } : null));
afterAll(() => setDrandFetchForTests(null));

describe("a whole game started by a press", () => {
  test("nothing is called before Start, even long after the planned time; after Start the game calls all 75 numbers and settles claimed prizes", async () => {
    await setup(NEW);
    expect((await mode("manual")).status).toBe(200);
    const phones: PhoneRuntime[] = []; for (let n = 1; n <= 5; n++) phones.push(await join(n));
    // before the planned time the press is refused
    const early = await press(); expect(early.status).toBe(409);
    // 40 minutes pass (20 past the planned time), the phones looking every few seconds: still waiting, no number
    for (let i = 0; i < 800; i++) { t += 3000; for (const p of phones) { const v = await p.tick(); expect(v.locked).toBe(true); expect(v.log).toEqual([]); } }
    expect(row().start_round).toBe(PLANNED); // the planned time is what every screen is given, and it is never moved
    const i1 = await info(); expect(i1.waitingStart).toBe(true); expect(i1.locked).toBe(true);
    const pressedAt = now();
    const r = await press(); expect(r.status).toBe(200);
    const START = row().start_round + GRACE_ROUNDS;
    expect(roundTimeMs(START) - pressedAt).toBeGreaterThan(110_000); expect(roundTimeMs(START) - pressedAt).toBeLessThan(130_000);
    expect((await j(await press())).already).toBe(true); // a second press changes nothing
    expect(row().start_round + GRACE_ROUNDS).toBe(START);
    expect((await mode("auto")).status).toBe(409);
    expect((await info()).waitingStart).toBeUndefined();
    const calls = deriveCalls(EID, Array.from({ length: 75 }, (_, k) => rnd(START + k * STRIDE)));
    for (let i = 0; i < 40 + 75 * STRIDE + 40; i++) {
      t += 3000;
      for (const p of phones) { const v = await p.tick(); if (v.claim?.open.length) await p.claimNow(); }
    }
    t += 60_000; for (const p of phones) await p.tick();
    await call("GET", `/api/z/${EID}/results`);
    for (const p of phones) expect(p.view().log).toEqual(calls);
    // who must win: the earliest call first; on the same call the fixed public order
    const want: string[] = [];
    for (const key of ["line", "blackout"] as const) {
      const left = phones.map((p) => ({ pid: p.pid!, idx: completionIndexKey(ticketsFor(EID, p.pid!, 1), key, calls) })).filter((x) => x.idx >= 0);
      for (const ordinal of REWARDS.filter((x) => x.pattern === key).map((x) => x.ordinal)) {
        left.sort((a, b) => a.idx - b.idx || (fateOf(EID, a.pid, key, ordinal) < fateOf(EID, b.pid, key, ordinal) ? -1 : 1));
        const w = left.shift(); if (w) want.push(`${key}:${ordinal}:${w.idx}:${w.pid}`);
      }
    }
    const got = (raw.query("SELECT pattern,ordinal,idx,pids FROM settled WHERE eid=?").all(EID) as any[]).map((x) => `${x.pattern}:${x.ordinal}:${x.idx}:${JSON.parse(x.pids)[0]}`).sort();
    expect(want.length).toBeGreaterThanOrEqual(3);
    expect(got).toEqual(want.sort());
  });
});

describe("who and when", () => {
  test("games made before the release, and the default choice, behave as before", async () => {
    expect(manualStartAllowed({ created_ms: MANUAL_START_FROM_MS - 1 })).toBe(false);
    expect(manualStartAllowed({ created_ms: MANUAL_START_FROM_MS })).toBe(true);
    expect(manualStartAllowed({ created_ms: MANUAL_START_FROM_MS, rehearsal_of: "X" })).toBe(false);
    await setup(OLD);
    expect((await mode("manual")).status).toBe(409);
    expect((await press()).status).toBe(409);
    const i = await info(); expect(i.manualStart).toBeUndefined(); expect(i.waitingStart).toBeUndefined();
    await setup(NEW); // chosen nothing: the start time is never moved
    at(roundTimeMs(PLANNED) + 60_000);
    await control();
    expect(row().start_round).toBe(PLANNED);
    expect((await info()).waitingStart).toBeUndefined();
  });
  test("a stranger can neither choose nor press, and does not see the controls", async () => {
    await setup(NEW);
    expect((await mode("manual", {})).status).toBeGreaterThanOrEqual(401);
    expect((await press({})).status).toBeGreaterThanOrEqual(401);
    expect((await j(await call("GET", `/api/z/${EID}/info`))).manualStart).toBeUndefined();
  });
  test("the choice closes 10 minutes before the start; switching back restores the planned time", async () => {
    await setup(NEW);
    expect((await mode("manual")).status).toBe(200);
    expect((await mode("auto")).status).toBe(200);
    expect(row().start_round).toBe(PLANNED);
    at(roundTimeMs(PLANNED) - 9 * 60_000);
    expect((await mode("manual")).status).toBe(409);
  });
  test("the planned time is shown and saved after it has passed; the step 1 save keeps it", async () => {
    await setup(NEW);
    await mode("manual");
    at(roundTimeMs(PLANNED) + 3_600_000);
    const i = await info(); expect(i.startRound).toBe(PLANNED); expect(i.startMs).toBe(roundTimeMs(PLANNED));
    expect((await call("PATCH", `/api/z/${EID}/settings`, { startRound: PLANNED, name: "Fun" }, PLAT)).status).toBe(200);
    expect(row().start_round).toBe(PLANNED);
    expect((await call("PATCH", `/api/z/${EID}/settings`, { startRound: PLANNED - 100 }, PLAT)).status).toBe(400);
    expect(((await schedule(env, row())).st as any).stopRound).toBe(PLANNED); // no call on any schedule before Start
  });
  test("a move or a press that happens in between is never overwritten", async () => {
    await setup(NEW);
    await mode("manual");
    at(roundTimeMs(PLANNED) + 60_000);
    // the start time is moved after the press has read the game and before it writes
    const real = env.DB, movedTo = PLANNED + 7;
    const racing = (move: () => void) => ({ prepare: (q: string) => real.prepare(q), batch: async (x: any[]) => { move(); return real.batch(x); } }) as any;
    const lost = await pressStart(racing(() => raw.query("UPDATE engagement SET start_round=? WHERE id=?").run(movedTo, EID)), row(), "master", now());
    expect(lost.status).toBe(409);
    expect(row().start_round).toBe(movedTo);
    expect((raw.query("SELECT v FROM kv WHERE k=?").get("mstart/" + EID) as any).v).toBe("{}");
    // a stale copy of the row cannot undo a press
    const stale = row();
    expect((await press()).status).toBe(200);
    const pressed = row().start_round;
    expect((await chooseStart(env.DB, { ...stale }, "auto", now(), true)).status).toBe(409);
    expect((await chooseStart(env.DB, { ...stale }, "manual", now(), true)).status).toBe(409);
    expect((await pressStart(env.DB, { ...stale }, "host", now())).body.already).toBe(true);
    expect(row().start_round).toBe(pressed);
    expect(JSON.parse((raw.query("SELECT v FROM kv WHERE k=?").get("mstart/" + EID) as any).v).by).toBe("platform");
  });
  test("an unpaid waiting game says payment pending as before, and cannot be started", async () => {
    await setup(NEW);
    await mode("manual");
    raw.query("UPDATE engagement SET pack=0 WHERE id=?").run(EID);
    raw.query("INSERT INTO kv(k,v) VALUES(?,?)").run("pub/" + EID, "1");
    at(roundTimeMs(PLANNED) + 60_000);
    expect((await press()).status).toBe(402);
    const c = await j(await control()); expect(c.locked).toBe(true); expect(c.waitingStart).toBeUndefined();
    const i = await info(); expect(i.locked).toBe(true); expect(i.waitingStart).toBeUndefined();
  });
  test("nobody presses for 24 hours: never started by the system, closed, the payment left as it is", async () => {
    await setup(NEW);
    await mode("manual");
    const p = await join(1);
    const pack = row().pack;
    expect(await endBoundMs(env, row())).toBe(roundTimeMs(PLANNED) + NEVER_STARTED_MS);
    at(roundTimeMs(PLANNED) + NEVER_STARTED_MS + 4 * 60_000);
    await lifecycleTick(env as any, now());
    const late = await press(); expect(late.status).toBe(409); expect((await j(late)).error).toContain("never started");
    expect(row().start_round).toBe(PLANNED);
    expect(row().pack).toBe(pack);
    expect((raw.query("SELECT end_ms FROM life WHERE eid=?").get(EID) as any).end_ms).toBe(roundTimeMs(PLANNED) + NEVER_STARTED_MS);
    expect((raw.query("SELECT COUNT(*) AS c FROM settled WHERE eid=?").get(EID) as any).c).toBe(0);
    await p.tick(); expect(p.view().log).toEqual([]);
  });
  test("up to 2,000 people; a waiting game cannot be raised above it", async () => {
    await setup(NEW, 2001);
    expect((await mode("manual")).status).toBe(400);
    await setup(NEW, 2000);
    expect((await mode("manual")).status).toBe(200);
    expect((await call("PATCH", `/api/z/${EID}/settings`, { cap: 2001 }, PLAT)).status).toBe(400);
  });
});
