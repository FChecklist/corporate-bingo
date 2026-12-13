// P05 Bingo 1.8.12 (change CHG-P05-20261213-D2, route review D2 of 12 Dec 2026): the open writes claims, vote and over had only the shared daily write budget.
// Now each network has its own daily allowance per route (the join limit's network key), and a refusal is a calm 429 "busy". A request is charged only after it passed its own checks,
// so junk posts never use an office's allowance. The master console bridge is not capped (server to server, keyed).
import { beforeEach, describe, expect, test } from "bun:test";
import { deviceOf } from "./device";
import { type Env, WRITE_PER_IP_DAY, writeOverLimit, writeOverFull, writeCharge } from "../src/worker";
import { handle } from "./with-terms";
import type { PayEnv } from "../src/pay";
import { makeD1 } from "./d1-sqlite";

const T = Date.UTC(2026, 9, 1, 10, 0, 0);
const DAY = 86_400_000;
const DEFAULT_CAPS = { ...WRITE_PER_IP_DAY };
let env: PayEnv;
let raw: ReturnType<typeof makeD1>["raw"];
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env as Env, now);
const j = async (r: Response) => (await r.json()) as any;
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;
const req = (ip: string) => new Request("http://x/", { headers: { "cf-connecting-ip": ip } });

// A published game that is not yet locked, so the writes below reach their own checks.
async function published(id: string) {
  const x = await j(await call("POST", "/api/start", { email: "boss" + id + "@acme.com" }, { "cf-connecting-ip": "10.3.0." + id.length }));
  const h = { "x-organizer": x.token as string };
  await call("POST", "/api/z", { id, startRound: roundAt(T) + 1200, callSeconds: 6, cap: 500 }, h);
  await call("POST", "/api/z/" + id + "/publish", { email: "boss" + id + "@acme.com", phone: "98765 43210" }, h);
  return h;
}

beforeEach(() => {
  Object.assign(WRITE_PER_IP_DAY, DEFAULT_CAPS); // every test starts from the real figures
  const d = makeD1();
  raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "https://bingo.test", DATA_KEY: "k", TEST_OPEN_JOIN: "1" } as PayEnv;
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

describe("claims: a calm refusal on the real route, charged only after the card and its device passed their checks", () => {
  test("junk posts (unknown card) are refused as before and use none of the allowance; the real card is counted", async () => {
    WRITE_PER_IP_DAY.claims = 1;
    await published("WRC-1");
    const join = await call("POST", "/api/z/WRC-1/join", { phone: "9811111111", name: "Asha", device: deviceOf("9811111111") }, { "cf-connecting-ip": "1.1.1.1" });
    const pid = (await j(join)).pid as string;
    expect(typeof pid).toBe("string");
    const junk = () => call("POST", "/api/z/WRC-1/claims", { pid: "nobody", device: deviceOf("9811111111"), claims: [{ pattern: "line", idx: 3 }] }, { "cf-connecting-ip": "2.2.2.2" });
    for (let i = 0; i < 3; i++) expect((await junk()).status).toBe(403); // never 429: junk is not charged
    const real = () => call("POST", "/api/z/WRC-1/claims", { pid, device: deviceOf("9811111111"), claims: [{ pattern: "line", idx: 3 }] }, { "cf-connecting-ip": "2.2.2.2" });
    expect((await real()).status).toBe(200); // the first real post is counted
    const r = await real();
    expect(r.status).toBe(429);
    expect(await j(r)).toEqual({ error: "Busy day. Your claim is kept on your phone and will be sent again.", code: "busy" });
  });
});

describe("over on the real route", () => {
  test("junk 'over' posts that the game refuses are not charged, so they never reach the allowance", async () => {
    WRITE_PER_IP_DAY.over = 1;
    await published("WRC-3");
    const junk = () => call("POST", "/api/z/WRC-3/over", { pid: "nobody" }, { "cf-connecting-ip": "8.8.8.8" });
    for (let i = 0; i < 3; i++) expect((await junk()).status).not.toBe(429);
  });
});
