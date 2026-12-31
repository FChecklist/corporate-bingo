// P05 Bingo 1.8.12 (change CHG-P05-20261213-D2, route review D2 of 12 Dec 2026): the open writes claims, vote, over and the first-party funnel beacon had only the shared daily write budget.
// A repeat over from a full network gets the calm 429, not a free 2xx (the network allowance is charged only for an over that is counted).
// Now each network has its own daily allowance per route. The vote route is exercised by the paid-pack test and its pack-0 control (the join limit's network key), and a refusal is a calm 429 "busy" (the funnel beacon answers 204).
// A request is charged only when it changed something: a claim only when it stored a new claim, an over only when counted, a funnel event only when valid while the funnel is on.
// Junk, repeats and no-ops are free. The master console bridge is not capped (server to server, keyed). The 1.8.11 tolerance is kept in this release (removal is 1.8.13).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { deviceOf } from "./device";
import { type Env, WRITE_PER_IP_DAY, writeOverLimit, writeOverFull, writeCharge } from "../src/worker";
import { setFunnelEnabled } from "../src/funnel";
import { handle } from "./with-terms";
import type { PayEnv } from "../src/pay";
import { makeD1 } from "./d1-sqlite";
import { setClaimCheckForTests } from "../src/claim-check";
// These tests are about the allowance, not the claim check itself (its own tests cover that). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

const T = Date.UTC(2026, 9, 1, 10, 0, 0);
const H = 3_600_000;
const DAY = 86_400_000;
const DEFAULT_CAPS = { ...WRITE_PER_IP_DAY };
let env: PayEnv;
let raw: ReturnType<typeof makeD1>["raw"];
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env as Env, now);
const j = async (r: Response) => (await r.json()) as any;
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;
const req = (ip: string) => new Request("http://x/", { headers: { "cf-connecting-ip": ip } });
const BUSY = { error: "It is busy right now. Please try again in a few minutes.", code: "busy" };

// A published game that is not yet locked (it starts an hour after T), so the joins below reach their own checks.
async function published(id: string) {
  const x = await j(await call("POST", "/api/start", { email: "boss" + id + "@acme.com" }, { "cf-connecting-ip": "10.3.0." + id.length }));
  const h = { "x-organizer": x.token as string };
  await call("POST", "/api/z", { id, startRound: roundAt(T) + 1200, callSeconds: 6, cap: 500, rewards: ["line","twolines","corners","plus","x","frame","stamp","blackout"].map((pattern) => ({ pattern, ordinal: 1 })) }, h);
  await call("POST", "/api/z/" + id + "/publish", { email: "boss" + id + "@acme.com", phone: "98765 43210" }, h);
  return h;
}

beforeEach(() => {
  Object.assign(WRITE_PER_IP_DAY, DEFAULT_CAPS); // every test starts from the real figures
  const d = makeD1();
  raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "https://bingo.test", DATA_KEY: "k", TEST_OPEN_JOIN: "1", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as PayEnv;
});
afterEach(() => setFunnelEnabled(false));

describe("claims: a 503 from the shared budget charges the rows stored before it", () => {
  test("the shared budget runs out after 3 of 7 new rows: 503 with stored 3, and the counter goes up by 3", async () => {
    WRITE_PER_IP_DAY.claims = 100;
    await published("WRC-6");
    const dev = deviceOf("9877777777");
    const pid = (await j(await call("POST", "/api/z/WRC-6/join", { phone: "9877777777", name: "Kiran", device: dev }, { "cf-connecting-ip": "7.7.7.7" }))).pid as string;
    expect(typeof pid).toBe("string");
    const used = Number((raw.query("SELECT COALESCE(SUM(writes),0) AS w FROM usage").get() as any).w);
    env.DAILY_WRITE_BUDGET = String(used + 3); // three rows fit in the shared budget, the fourth does not
    const pats = ["line", "twolines", "corners", "plus", "x", "frame", "stamp"];
    const r = await call("POST", "/api/z/WRC-6/claims", { pid, device: dev, claims: pats.map((p) => ({ pattern: p, idx: 3 })) }, { "cf-connecting-ip": "7.7.7.7" });
    expect(r.status).toBe(503);
    expect(await j(r)).toMatchObject({ stored: 3 });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/claims/%'").all()).toEqual([{ v: "3" }]); // the counter went up by the 3 rows stored
  });
});

describe("claims: a POST is charged by the rows it stores", () => {
  test("a POST of 7 new claims stores 7 and adds 7 to the counter; the next new claim from that network is refused calmly", async () => {
    WRITE_PER_IP_DAY.claims = 7;
    await published("WRC-5");
    const dev = deviceOf("9866666666");
    const pid = (await j(await call("POST", "/api/z/WRC-5/join", { phone: "9866666666", name: "Meena", device: dev }, { "cf-connecting-ip": "6.6.6.6" }))).pid as string;
    expect(typeof pid).toBe("string");
    const pats = ["line", "twolines", "corners", "plus", "x", "frame", "stamp"];
    const seven = await call("POST", "/api/z/WRC-5/claims", { pid, device: dev, claims: pats.map((p) => ({ pattern: p, idx: 3 })) }, { "cf-connecting-ip": "6.6.6.6" });
    expect(seven.status).toBe(200);
    expect(await j(seven)).toMatchObject({ ok: true, stored: 7 });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/claims/%'").all()).toEqual([{ v: "7" }]); // the counter went up by the 7 stored rows
    const r = await call("POST", "/api/z/WRC-5/claims", { pid, device: dev, claims: [{ pattern: "blackout", idx: 3 }] }, { "cf-connecting-ip": "6.6.6.6" });
    expect(r.status).toBe(429);
    expect(await j(r)).toEqual({ error: "Busy day. Your claim is kept on your phone and will be sent again.", code: "busy" });
  });
});


describe("the counter: the office floor, no count on a refusal, the day rollover, fail-open", () => {
  test("a paid office's floor raises the allowance: with a floor of 3 the fourth call in a day is refused", async () => {
    WRITE_PER_IP_DAY.claims = 1;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push(await writeOverLimit(env, req("5.5.5.5"), T, "claims", 3));
    expect(results).toEqual([false, false, false, true]);
  });

  test("a refused call is not counted: the stored count stops at the allowance", async () => {
    WRITE_PER_IP_DAY.claims = 3;
    for (let i = 0; i < 6; i++) await writeOverLimit(env, req("5.5.5.5"), T, "claims");
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/claims/%'").get()).toEqual({ v: "3" });
    expect(await writeOverFull(env, req("5.5.5.5"), T, "claims")).toBe(true);
  });

  test("the allowance starts again on a new day", async () => {
    WRITE_PER_IP_DAY.claims = 1;
    expect(await writeOverLimit(env, req("6.6.6.6"), T, "claims")).toBe(false);
    expect(await writeOverLimit(env, req("6.6.6.6"), T, "claims")).toBe(true);
    expect(await writeOverLimit(env, req("6.6.6.6"), T + DAY, "claims")).toBe(false);
  });

  test("fail-open: a counter that cannot be read or written never blocks a person", async () => {
    const broken = { DB: { prepare: () => { throw new Error("database down"); } } } as any;
    expect(await writeOverFull(broken, req("7.7.7.7"), T, "claims")).toBe(false);
    expect(await writeOverLimit(broken, req("7.7.7.7"), T, "claims")).toBe(false);
    await writeCharge(broken, req("7.7.7.7"), T, "claims"); // must not throw
  });
});

describe("claims: junk and repeats are free; a new stored claim uses the network's allowance; the refusal is calm", () => {
  test("junk posts use none; a repeat of a stored claim is a no-op; a second network's new claims are stored and charged; the next new claim from the first network is refused calmly", async () => {
    WRITE_PER_IP_DAY.claims = 2;
    await published("WRC-1");
    const dev = deviceOf("9811111111");
    const pid = (await j(await call("POST", "/api/z/WRC-1/join", { phone: "9811111111", name: "Asha", device: dev }, { "cf-connecting-ip": "1.1.1.1" }))).pid as string;
    expect(typeof pid).toBe("string");
    const counts = () => raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/claims/%' ORDER BY v").all();
    const junk = () => call("POST", "/api/z/WRC-1/claims", { pid: "nobody", device: dev, claims: [{ pattern: "line", idx: 3 }] }, { "cf-connecting-ip": "2.2.2.2" });
    for (let i = 0; i < 3; i++) expect((await junk()).status).toBe(403); // never 429: junk is not charged
    expect(counts()).toEqual([]);
    const post = (ip: string, pattern: string, idx: number) => call("POST", "/api/z/WRC-1/claims", { pid, device: dev, claims: [{ pattern, idx }] }, { "cf-connecting-ip": ip });
    expect(await j(await post("2.2.2.2", "line", 3))).toMatchObject({ ok: true, stored: 1 }); // a new claim: stored and charged once
    expect(counts()).toEqual([{ v: "1" }]);
    for (let i = 0; i < 5; i++) expect(await j(await post("2.2.2.2", "line", 3))).toMatchObject({ ok: true, stored: 0 }); // the same claim again: a no-op, not charged
    expect(counts()).toEqual([{ v: "1" }]);
    expect(await j(await post("3.3.3.3", "twolines", 3))).toMatchObject({ ok: true, stored: 1 }); // a new claim from another network: stored, charged to that network
    expect(counts()).toEqual([{ v: "1" }, { v: "1" }]);
    expect(await j(await post("2.2.2.2", "corners", 3))).toMatchObject({ ok: true, stored: 1 }); // the first network's second new claim: charged, its allowance of 2 is used up
    expect(counts()).toEqual([{ v: "1" }, { v: "2" }]);
    expect(await writeOverFull(env, req("2.2.2.2"), T, "claims")).toBe(true); // the first network holds its 2 charges: full
    expect(await writeOverFull(env, req("3.3.3.3"), T, "claims")).toBe(false); // the second network holds 1 charge: not full
    const r = await post("2.2.2.2", "plus", 3); // a third new claim from the first network: refused calmly
    expect(r.status).toBe(429);
    expect(await j(r)).toEqual({ error: "Busy day. Your claim is kept on your phone and will be sent again.", code: "busy" });
  });
});

describe("over: a no-op over is not charged; one counted over is; the next is refused calmly", () => {
  test("over before the game ended repeated many times is not charged; one counted over is; a repeat from the same phone gets the calm 429 once the network allowance of 1 is used up", async () => {
    WRITE_PER_IP_DAY.over = 1;
    await published("WRC-2");
    const dev = deviceOf("9822222222");
    const join = await call("POST", "/api/z/WRC-2/join", { phone: "9822222222", name: "Ravi", device: dev }, { "cf-connecting-ip": "4.4.4.4" });
    const pid = (await j(join)).pid as string;
    expect(typeof pid).toBe("string");
    for (let i = 0; i < 5; i++) expect(await j(await call("POST", "/api/z/WRC-2/over", { pid, device: dev }, { "cf-connecting-ip": "4.4.4.4" }, T))).toEqual({ ok: true, counted: false });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/over/%'").get()).toBe(null);
    const later = T + 2 * H; // the game has started by then, so the report is counted
    const over = () => call("POST", "/api/z/WRC-2/over", { pid, device: dev }, { "cf-connecting-ip": "4.4.4.4" }, later);
    const first = await over();
    expect(first.status).toBe(200);
    expect(await j(first)).toEqual({ ok: true, counted: true });
    const second = await over();
    expect(second.status).toBe(429);
    expect(await j(second)).toEqual(BUSY);
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/over/%'").get()).toEqual({ v: "1" });
  });
});

describe("funnel beacon: a malformed or refused event is free; a valid one is charged while the funnel is on", () => {
  test("malformed posts and a funnel that is off are not charged; one valid event is charged", async () => {
    WRITE_PER_IP_DAY.funnel = 1;
    setFunnelEnabled(false);
    for (let i = 0; i < 3; i++) await call("POST", "/api/f/e", { event: "viewed", at: T, visit: "abcdefghijkl" }, { "cf-connecting-ip": "9.9.9.9" });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/funnel/%'").get()).toBe(null); // off: nothing counted
    setFunnelEnabled(true);
    for (let i = 0; i < 3; i++) await call("POST", "/api/f/e", { event: "not-an-event" }, { "cf-connecting-ip": "9.9.9.9" });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/funnel/%'").get()).toBe(null); // malformed: nothing counted
    await call("POST", "/api/f/e", { event: "viewed", at: T, visit: "abcdefghijkl" }, { "cf-connecting-ip": "9.9.9.9" });
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/funnel/%'").get()).toEqual({ v: "1" });
  });
});

describe("vote: a paid pack passes 304 counted POSTs without a 429; a pack-0 office is refused at POST 301", () => {
  async function run(pack: number | null, id: string) {
    await published(id);
    if (pack !== null) raw.run("UPDATE engagement SET pack = ? WHERE id = ?", [pack, id]);
    const seats: { pid: string; dev: string }[] = [];
    for (let i = 0; i < 76; i++) {
      const phone = "9" + String(700000000 + i);
      const dev = deviceOf(phone);
      const pid = (await j(await call("POST", "/api/z/" + id + "/join", { phone, name: "S" + i, device: dev }, { "cf-connecting-ip": "5.5.5.5" }))).pid as string;
      seats.push({ pid, dev });
    }
    const keys = ["line","corners","x","blackout"];
    const statuses: number[] = [];
    for (const key of keys) for (const s of seats) { // one new counted row per seat per house (valid default keys only)
      const r = await call("POST", "/api/z/" + id + "/vote", { pid: s.pid, device: s.dev, results: [{ pattern: key, ordinal: 1, round: 1, idx: 3, pids: [s.pid] }] }, { "cf-connecting-ip": "5.5.5.5" });
      statuses.push(r.status);
    }
    return statuses;
  }
  test("a 100-seat paid office sends 304 counted POSTs; none is refused busy and the counter holds them all", async () => {
    const st = await run(100, "WRC-8");
    expect(st.length).toBe(304);
    expect(st.every((s) => s === 200)).toBe(true);
    expect(raw.query("SELECT v FROM kv WHERE k LIKE 'wlim/vote/%'").get()).toEqual({ v: "304" });
  });
  test("control: a pack-0 office gets 200 for its first 300 counted POSTs and the calm 429 at POST 301", async () => {
    const st = await run(null, "WRC-9");
    expect(st[299]).toBe(200);
    expect(st[300]).toBe(429);
  });
});
