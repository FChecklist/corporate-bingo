// P05 Bingo 1.8.12 (route review D2 of 12 Dec 2026): the open writes claims, vote and over, the first-party funnel beacon (/api/f/e) and the master console bridge
// had only the shared daily write budget, so one script could use the whole budget up and block joins. Now each network has its own daily allowance per route
// (the same network key as the join limit), and a refusal is the same calm "busy" answer that a join gets. A network under its allowance is not affected.
import { beforeEach, describe, expect, test } from "bun:test";
import { type Env, WRITE_PER_IP_DAY } from "../src/worker";
const DEFAULT_CAPS = { ...WRITE_PER_IP_DAY };
import { handle } from "./with-terms";
import type { PayEnv } from "../src/pay";
import { makeD1 } from "./d1-sqlite";

const T = Date.UTC(2026, 9, 1, 10, 0, 0);
let env: PayEnv;
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env as Env, now);
const j = async (r: Response) => (await r.json()) as any;
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;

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
  env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "https://bingo.test", DATA_KEY: "k" } as PayEnv;
});

describe("claims: one network has its own daily allowance", () => {
  test("a network over its allowance gets the calm busy answer; another network is not affected", async () => {
    WRITE_PER_IP_DAY.claims = 2;
    await published("WRC-1");
    const post = (ip: string) => call("POST", "/api/z/WRC-1/claims", { pid: "nobody", claims: [] }, { "cf-connecting-ip": ip });
    expect((await post("5.5.5.5")).status).toBe(403); // refused for the card, not for the allowance
    expect((await post("5.5.5.5")).status).toBe(403);
    const r = await post("5.5.5.5");
    expect(r.status).toBe(429);
    expect((await j(r)).code).toBe("busy");
    expect((await post("6.6.6.6")).status).toBe(403);
  });
});

describe("vote and over: the same per-network allowance", () => {
  test("vote: the second try from one network is refused calmly", async () => {
    WRITE_PER_IP_DAY.vote = 1;
    await published("WRC-2");
    const post = (ip: string) => call("POST", "/api/z/WRC-2/vote", { pid: "nobody", votes: [] }, { "cf-connecting-ip": ip });
    expect((await post("9.9.9.9")).status).not.toBe(429);
    const r = await post("9.9.9.9");
    expect(r.status).toBe(429);
    expect((await j(r)).code).toBe("busy");
  });

  test("over: the second try from one network is refused calmly", async () => {
    WRITE_PER_IP_DAY.over = 1;
    await published("WRC-3");
    const post = (ip: string) => call("POST", "/api/z/WRC-3/over", { pid: "nobody" }, { "cf-connecting-ip": ip });
    expect((await post("8.8.8.8")).status).not.toBe(429);
    const r = await post("8.8.8.8");
    expect(r.status).toBe(429);
    expect((await j(r)).code).toBe("busy");
  });
});

describe("funnel beacon: always the same empty answer, even when a network is over its allowance", () => {
  test("a flood from one network still gets 204 and nothing breaks", async () => {
    WRITE_PER_IP_DAY.funnel = 1;
    for (let i = 0; i < 3; i++) {
      const r = await call("POST", "/api/f/e", { event: "x", at: T, visit: "v" }, { "cf-connecting-ip": "4.4.4.4" });
      expect(r.status).toBe(204);
    }
  });
});

describe("the master console bridge: one network has its own daily allowance", () => {
  test("a request over the console allowance gets the calm busy answer; one under it is not refused by the allowance", async () => {
    WRITE_PER_IP_DAY.console = 1;
    const post = (ip: string) => call("POST", "/api/console/ping", {}, { "cf-connecting-ip": ip });
    expect((await post("3.3.3.3")).status).not.toBe(429); // under the allowance: the request goes on to the bridge
    const r = await post("3.3.3.3");
    expect(r.status).toBe(429);
    expect((await j(r)).code).toBe("busy");
    expect((await post("4.4.4.4")).status).not.toBe(429); // another network is not affected
  });
});
