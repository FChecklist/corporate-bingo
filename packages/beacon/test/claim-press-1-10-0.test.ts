// Project CORP_TAMBOLA (Corporate Bingo) 1.10.0, CHG-CORP_TAMBOLA-20261228-BGCLAIM, 28 Dec 2026. Press-Claim rules (REG-S1298, S1434, S1436).
// A whole simulated game: real Worker, real phone runtime, fake public randomness and clock. Then the edges: old games, late, unpressed, large games.
import { beforeEach, afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { bytesToHex } from "@noble/hashes/utils";
import { sha256 } from "@noble/hashes/sha256";
import { type Env } from "../../../apps/edge/src/worker";
import { handle } from "../../../apps/edge/test/with-terms";
import { makeD1 } from "../../../apps/edge/test/d1-sqlite";
import { CLAIM_PRESS_FROM_MS, SETTLE_GRACE_MS, claimPressOn } from "../../../apps/edge/src/claimpress";
import { setDrandFetchForTests } from "../../../apps/edge/src/lifecycle";
import { PhoneRuntime, type PhoneDeps } from "../src/phone-runtime";
import { completionIndexKey, fateOf, ticketsFor } from "../src/game";
import { GRACE_ROUNDS } from "../src/config";
import { deriveCalls, roundAt, roundTimeMs, type Fetcher, type Round } from "../src";

setDefaultTimeout(180_000);
const EID = "PRESS-1", CALL = 9, STRIDE = CALL / 3, PLAT = { "x-organizer": "plat" };
const rnd = (r: number) => bytesToHex(sha256(new TextEncoder().encode("fake" + r)));
const NEW = CLAIM_PRESS_FROM_MS + 86_400_000, OLD = CLAIM_PRESS_FROM_MS - 30 * 86_400_000;
const REWARDS = [{ pattern: "line", ordinal: 1, text: "Mug" }, { pattern: "line", ordinal: 2, text: "Pen" }, { pattern: "blackout", ordinal: 1, text: "Voucher" }];
let env: Env, raw: ReturnType<typeof makeD1>["raw"], t = 0, T0 = 0, START = 0;
const now = () => T0 + t;
const call = (method: string, path: string, body?: unknown, h: Record<string, string> = {}) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...h }, body: body === undefined ? undefined : JSON.stringify(body) }), env, now());
const j = async (r: Response) => (await r.json()) as any;

/** A game created at `createdAt`, with every beacon value the claim check will need already cached. */
async function setup(createdAt: number, cap = 50) {
  const d = makeD1(); raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "http://localhost", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
  START = roundAt(createdAt) + 2000; T0 = createdAt; t = 0;
  expect((await call("POST", "/api/z", { id: EID, startRound: START - GRACE_ROUNDS, callSeconds: CALL, cap, rewards: REWARDS }, PLAT)).status).toBe(200);
  const put = raw.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)");
  for (let r = START; r <= START + 80 * STRIDE; r++) put.run("drand/" + r, rnd(r));
  T0 = roundTimeMs(START - 3);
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
const log = () => deriveCalls(EID, Array.from({ length: 75 }, (_, k) => rnd(START + k * STRIDE)));
const idxOf = (pid: string, key: any) => completionIndexKey(ticketsFor(EID, pid, 1), key, log());
/** Who must win: among the cards that pressed, earliest call first; on the same call the fixed public order. */
function expected(pids: string[]) {
  const out: string[] = [];
  for (const key of ["line", "blackout"] as const) {
    const left = pids.map((pid) => ({ pid, idx: idxOf(pid, key) })).filter((x) => x.idx >= 0);
    for (const ordinal of REWARDS.filter((r) => r.pattern === key).map((r) => r.ordinal)) {
      left.sort((a, b) => a.idx - b.idx || (fateOf(EID, a.pid, key, ordinal) < fateOf(EID, b.pid, key, ordinal) ? -1 : 1));
      const w = left.shift(); if (w) out.push(`${key}:${ordinal}:${w.idx}:${w.pid}`);
    }
  }
  return out.sort();
}
const settledRows = () => (raw.query("SELECT pattern,ordinal,idx,pids FROM settled WHERE eid=?").all(EID) as any[]).map((r) => `${r.pattern}:${r.ordinal}:${r.idx}:${JSON.parse(r.pids)[0]}`).sort();

// stored-value tests: the Worker's drand fetch answers with the same fake values the phones see
let fetched = 0;
const fakeDrand = () => setDrandFetchForTests(async (r) => { fetched++; return r !== "latest" && r <= roundAt(now()) ? { round: r, randomness: rnd(r), signature: "aa" } : null; });
afterAll(() => setDrandFetchForTests(null));

describe("the release time", () => {
  test("only games created from the release instant on", () => {
    expect(claimPressOn({ created_ms: CLAIM_PRESS_FROM_MS - 1 })).toBe(false);
    expect(claimPressOn({ created_ms: CLAIM_PRESS_FROM_MS })).toBe(true);
    expect(claimPressOn({})).toBe(false);
  });
});

describe("a whole game where a prize needs a press", () => {
  beforeEach(() => setup(NEW));
  test("only cards that pressed in time win; the card that never presses wins nothing; phones, store and winners record agree", async () => {
    const all: PhoneRuntime[] = []; for (let n = 1; n <= 7; n++) all.push(await join(n));
    // the card that completes a line first never presses: it must not win
    const silent = [...all].sort((a, b) => idxOf(a.pid!, "line") - idxOf(b.pid!, "line"))[0]!;
    const pressers = all.filter((p) => p !== silent);
    let sawButton = 0, silentSawButton = 0;
    for (let i = 0; i < 75 * STRIDE + 40; i++) {
      t += 3000;
      for (const p of all) {
        const v = await p.tick();
        expect(v.claim).not.toBeNull();
        if (v.claim!.open.length) {
          expect(v.claim!.secondsLeft!).toBeGreaterThanOrEqual(0); expect(v.claim!.secondsLeft!).toBeLessThanOrEqual(CALL + 3);
          if (p === silent) silentSawButton++; else { sawButton++; await p.claimNow(); }
        }
      }
    }
    t += 60_000; for (const p of all) await p.tick();
    await call("GET", `/api/z/${EID}/results`);
    expect(sawButton).toBeGreaterThan(0); expect(silentSawButton).toBeGreaterThan(0);
    const want = expected(pressers.map((p) => p.pid!));
    expect(settledRows()).toEqual(want);
    expect(want.length).toBeGreaterThanOrEqual(3);
    expect(silent.view().won).toEqual([]);
    const phoneWins = all.flatMap((p) => p.view().won.map((w) => `${w.pattern}:${w.ordinal}:${w.idx}:${p.pid}`)).sort();
    expect(phoneWins).toEqual(want);
    expect((raw.query("SELECT COUNT(*) AS c FROM winner WHERE eid=?").get(EID) as any).c).toBe(want.length);
    expect((raw.query("SELECT COUNT(*) AS c FROM prize WHERE eid=?").get(EID) as any).c).toBe(want.length);
  });
});

describe("the edges", () => {
  const claim = (p: PhoneRuntime, pattern: string, idx: number, device: string, extra: object = { press: true }) => call("POST", `/api/z/${EID}/claims`, { pid: p.pid, device, ...extra, claims: [{ pattern, idx }] });
  const dev = (p: any) => p.deps.store.get("cbz:device") as string;
  const atCall = (k: number, plus = 1000) => { t = roundTimeMs(START + k * STRIDE) + plus - T0; };

  test("in time is accepted and settled only after the window closes; late is refused; a claim for a won prize is refused", async () => {
    await setup(NEW);
    const [a, b, c] = [await join(1), await join(2), await join(3)].sort((x, y) => idxOf(x.pid!, "blackout") - idxOf(y.pid!, "blackout")) as [PhoneRuntime, PhoneRuntime, PhoneRuntime];
    const ia = idxOf(a.pid!, "blackout"), ib = idxOf(b.pid!, "blackout");
    atCall(ia, CALL * 1000 - 500); // just before the next number
    expect(await j(await claim(a, "blackout", ia, dev(a)))).toMatchObject({ ok: true, stored: 1 });
    expect(settledRows()).toEqual([]);
    atCall(ia + 1, SETTLE_GRACE_MS + 500); await call("GET", `/api/z/${EID}/results`);
    expect(settledRows()).toEqual([`blackout:1:${ia}:${a.pid}`]);
    if (ib > ia) {
      atCall(ib, 1000);
      const taken = await claim(b, "blackout", ib, dev(b)); expect(taken.status).toBe(409); expect((await j(taken)).code).toBe("claim-taken");
    }
    const il = idxOf(c.pid!, "line"); atCall(il + 1, 100); // the next number has been announced
    const late = await claim(c, "line", il, dev(c)); expect(late.status).toBe(409); expect((await j(late)).code).toBe("claim-late");
    expect((raw.query("SELECT COUNT(*) AS c FROM claim WHERE eid=? AND pid=?").get(EID, c.pid) as any).c).toBe(0);
  });

  /** A game whose store holds no random value at all, and the card and call with the latest line completion (so the most values are needed). */
  async function emptyStore() {
    await setup(NEW);
    const phones = [await join(1), await join(2), await join(3), await join(4)].sort((x, y) => idxOf(y.pid!, "blackout") - idxOf(x.pid!, "blackout"));
    raw.prepare("DELETE FROM kv WHERE k >= 'drand/' AND k < 'drand0'").run(); fetched = 0; fakeDrand();
    const a = phones[0]!, i = idxOf(a.pid!, "blackout");
    expect(i).toBeGreaterThan(36); // needs more than three requests' worth of values
    return { a, i };
  }
  const cached = () => (raw.query("SELECT COUNT(*) AS c FROM kv WHERE k >= 'drand/' AND k < 'drand0'").get() as any).c as number;

  test("empty store, claim at a late call: pressed in time, it is accepted even though checking it runs past the next number", async () => {
    const { a, i } = await emptyStore();
    atCall(i, CALL * 1000 - 1500); // pressed 1.5 s before the next number
    let r = await claim(a, "blackout", i, dev(a)), tries = 1;
    expect(r.status).toBe(503);
    await call("GET", `/api/z/${EID}/results`); // nothing may be given away while it waits
    while (r.status === 503 && tries < 12) { t += 1000; r = await claim(a, "blackout", i, dev(a)); tries++; }
    expect(t).toBeGreaterThan(roundTimeMs(START + (i + 1) * STRIDE) - T0); // the next number is already out
    expect(await j(r)).toMatchObject({ ok: true, stored: 1 });
    t += SETTLE_GRACE_MS + 1000; await call("GET", `/api/z/${EID}/results`);
    expect(settledRows()).toEqual([`blackout:1:${i}:${a.pid}`]);
    expect((raw.query("SELECT COUNT(*) AS c FROM kv WHERE k >= 'press/' AND k < 'press0'").get() as any).c).toBe(0);
  });

  test("a first press after the next number is still too late, whatever is stored", async () => {
    const { a, i } = await emptyStore();
    atCall(i + 1, 500);
    const r = await claim(a, "blackout", i, dev(a));
    expect(r.status).toBe(409); expect((await j(r)).code).toBe("claim-late");
  });

  test("the results polls keep the values stored, so a late-game claim is checked on its first arrival", async () => {
    const { a, i } = await emptyStore();
    for (let k = 0; k < i; k++) { atCall(k, 1000); await call("GET", `/api/z/${EID}/results`); }
    expect(cached()).toBe(i);
    atCall(i, CALL * 1000 - 500);
    const before = fetched;
    expect(await j(await claim(a, "blackout", i, dev(a)))).toMatchObject({ ok: true, stored: 1 });
    expect(fetched - before).toBeLessThanOrEqual(1);
  });

  test("while an earlier claim waits to be checked, no later claim is given its line", async () => {
    await setup(NEW);
    const [a, b] = [await join(1), await join(2)].sort((x, y) => idxOf(x.pid!, "blackout") - idxOf(y.pid!, "blackout")) as [PhoneRuntime, PhoneRuntime];
    const ia = idxOf(a.pid!, "blackout"), ib = idxOf(b.pid!, "blackout");
    expect(ib).toBeGreaterThan(ia);
    atCall(ib, 1000);
    expect(await j(await claim(b, "blackout", ib, dev(b)))).toMatchObject({ stored: 1 });
    raw.prepare("INSERT INTO kv(k,v) VALUES(?,?)").run(`press/${EID}/1/blackout/${a.pid}`, JSON.stringify({ at: now() + 5000, idx: ia }));
    atCall(ib + 1, SETTLE_GRACE_MS + 500); await call("GET", `/api/z/${EID}/results`);
    expect(settledRows()).toEqual([]);
    t += 120_000; await call("GET", `/api/z/${EID}/results`); // it was never checked: the wait ends and the game goes on
    expect(settledRows()).toEqual([`blackout:1:${ib}:${b.pid}`]);
  });

  test("an older saved page (no press) stores nothing, and phone reports cannot settle a pattern prize", async () => {
    await setup(NEW);
    const a = await join(1), i = idxOf(a.pid!, "line");
    atCall(i);
    expect(await j(await claim(a, "line", i, dev(a), {}))).toEqual({ ok: true, stored: 0 });
    atCall(i + 2);
    await call("POST", `/api/z/${EID}/vote`, { pid: a.pid, device: dev(a), results: [{ pattern: "line", ordinal: 1, round: 1, idx: i, pids: [a.pid] }] });
    await call("GET", `/api/z/${EID}/results`);
    expect(settledRows()).toEqual([]);
  });

  test("a large game (above the claim-tracking size) still stores a pressed claim", async () => {
    await setup(NEW, 5000);
    const a = await join(1), i = idxOf(a.pid!, "line"); atCall(i);
    expect(await j(await claim(a, "line", i, dev(a)))).toMatchObject({ stored: 1 });
  });

  test("a game created before the release behaves as before: no press asked, the claim sends itself, phone reports settle", async () => {
    await setup(OLD);
    const a = await join(1);
    expect((await j(await call("GET", `/api/z/${EID}/info`))).claimPress).toBeUndefined();
    const i = idxOf(a.pid!, "line");
    for (let k = 0; k < (i + 8) * STRIDE; k++) { t += 3000; await a.tick(); }
    expect(a.view().claim).toBeNull();
    expect((raw.query("SELECT COUNT(*) AS c FROM claim WHERE eid=? AND pid=? AND pattern='line'").get(EID, a.pid) as any).c).toBe(1);
    expect(settledRows().some((r) => r.startsWith("line:1:"))).toBe(true);
  });
});
