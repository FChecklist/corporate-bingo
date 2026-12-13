// claims-device-1-8-11.test.ts (1.8.11, owner decision DEC-P05-019; 1.8.12 removes the old-script tolerance): a claim counts only from the phone that holds the card.
// The participant id is public (it is on the seat list). A claim must carry the card's own device; empty, null, malformed, wrong and ABSENT device values are always refused.
// The 1.8.11 tolerance for old cached scripts (a claim with no device key, accepted until 13 Dec 2026 06:00 UTC) is gone in 1.8.12: a claim with no device key is refused at any time.
// FALSIFIED BY: a claim from another phone accepted; an empty or null device accepted; a claim with no device key accepted at any time.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { deviceOf, withDevice } from "./device";
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { setClaimCheckForTests } from "../src/claim-check";
// These tests are about who may claim, not about the claim check itself (its own tests cover that). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

const SECRET = "org-secret";
let env: Env;
const T = Date.UTC(2026, 9, 1, 10, 0, 0);            // an ordinary time, long before 13 Dec 2026
const LATER = Date.UTC(2026, 11, 20, 10, 0, 0);       // any later time: the answer must not change
const FAR_START = Math.floor(((T + 2 * 86_400_000) / 1000 - 1692803367) / 3) + 1; // a game two days ahead, as in the other route tests
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: withDevice(method, path, body) }), env, now);
const org = { "x-organizer": SECRET };
const phone = (i: number) => "9" + String(100000000 + i);

beforeEach(() => {
  const d = makeD1();
  env = { DB: d.db, ORGANIZER_SECRET: SECRET, RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "80000", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
});

describe("1.8.12 claims come from the card's own phone, always", () => {
  let pid: string;
  const mine = deviceOf(phone(1));
  const claim = (b: unknown, now = T) => call("POST", "/api/z/ENG1/claims", b, {}, now);
  beforeEach(async () => {
    await call("POST", "/api/z", { id: "ENG1", startRound: FAR_START, callSeconds: 6, cap: 400 }, org);
    // the phone joins with its own device id; the seat keeps only a hash of it
    const j = (await (await call("POST", "/api/z/ENG1/join", { phone: phone(1), name: "P1", device: mine })).json()) as any;
    pid = j.pid;
  });

  test("right device: the card's own phone may claim", async () => {
    expect((await claim({ pid, device: mine, claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(200);
    expect((await claim({ pid, device: mine, claims: [{ pattern: "line", idx: 3 }] }, LATER)).status).toBe(200);
  });

  test("wrong device: another phone is refused, even though it knows the public pid", async () => {
    const r = await claim({ pid, device: deviceOf(phone(2)), claims: [{ pattern: "line", idx: 3 }] }, T);
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).code).toBe("other-phone");
  });

  test("malformed device is refused", async () => {
    expect((await claim({ pid, device: "not-a-device", claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
  });

  test("empty string and null device are refused at any time", async () => {
    for (const now of [T, LATER]) {
      expect((await claim({ pid, device: "", claims: [{ pattern: "line", idx: 3 }] }, now)).status).toBe(403);
      expect((await claim({ pid, device: null, claims: [{ pattern: "line", idx: 3 }] }, now)).status).toBe(403);
    }
  });

  test("no device key is refused at any time (the 1.8.11 tolerance is removed in 1.8.12)", async () => {
    for (const now of [T, LATER]) {
      const r = await claim({ pid, claims: [{ pattern: "line", idx: 3 }] }, now);
      expect(r.status).toBe(403);
      expect(((await r.json()) as any).code).toBe("other-phone");
    }
  });

  test("a stranger pid is refused with or without a device", async () => {
    expect((await claim({ pid: "deadbeefdeadbeef", device: mine, claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
    expect((await claim({ pid: "deadbeefdeadbeef", claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
  });
});
