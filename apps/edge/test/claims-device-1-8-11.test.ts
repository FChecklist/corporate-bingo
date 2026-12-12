// claims-device-1-8-11.test.ts (1.8.11, owner decision DEC-P05-019): a claim counts only from the phone that holds the card. The participant id is public (it is on the seat list).
// A claim with a device key must carry the card's own device; empty, null, malformed and wrong values are always refused.
// A claim with NO device key (an old cached script) is accepted only before TOLERATE_NO_DEVICE_UNTIL_MS (13 Dec 2026 06:00 UTC), is logged, and the tolerance is removed in 1.8.12.
// FALSIFIED BY: a claim from another phone accepted; an empty or null device accepted; the tolerance accepted after the cutoff; the cutoff not logged.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { deviceOf, withDevice } from "./device";
import { type Env, TOLERATE_NO_DEVICE_UNTIL_MS } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { setClaimCheckForTests } from "../src/claim-check";
// These tests are about who may claim, not about the claim check itself (its own tests cover that). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

const SECRET = "org-secret";
let env: Env;
const T = Date.UTC(2026, 9, 1, 10, 0, 0);            // well before the cutoff
const AFTER = TOLERATE_NO_DEVICE_UNTIL_MS + 60_000;  // just after the cutoff
const FAR_START = Math.floor(((T + 2 * 86_400_000) / 1000 - 1692803367) / 3) + 1; // a game two days ahead, as in the other route tests
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: withDevice(method, path, body) }), env, now);
const org = { "x-organizer": SECRET };
const phone = (i: number) => "9" + String(100000000 + i);

// capture the server log lines, so the tolerance can be checked as logged
let logs: string[] = [];
const realLog = console.log;
beforeEach(() => {
  const d = makeD1();
  env = { DB: d.db, ORGANIZER_SECRET: SECRET, RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "80000", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
  logs = [];
  console.log = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
});
afterEach(() => { console.log = realLog; });

describe("1.8.11 claims come from the card's own phone", () => {
  let pid: string;
  const mine = deviceOf(phone(1));
  const claim = (b: unknown, now = T) => call("POST", "/api/z/ENG1/claims", b, {}, now);
  beforeEach(async () => {
    await call("POST", "/api/z", { id: "ENG1", startRound: FAR_START, callSeconds: 6, cap: 400 }, org);
    // the phone joins with its own device id; the seat keeps only a hash of it
    const j = (await (await call("POST", "/api/z/ENG1/join", { phone: phone(1), name: "P1", device: mine })).json()) as any;
    pid = j.pid;
  });

  test("right device: the card's own phone may claim, before and after the cutoff", async () => {
    expect((await claim({ pid, device: mine, claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(200);
    expect((await claim({ pid, device: mine, claims: [{ pattern: "line", idx: 3 }] }, AFTER)).status).toBe(200);
  });

  test("wrong device: another phone is refused, even though it knows the public pid", async () => {
    const r = await claim({ pid, device: deviceOf(phone(2)), claims: [{ pattern: "line", idx: 3 }] }, T);
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).code).toBe("other-phone");
  });

  test("malformed device is refused", async () => {
    expect((await claim({ pid, device: "not-a-device", claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
  });

  test("empty string and null device are refused at any time (no tolerance for them)", async () => {
    for (const now of [T, AFTER]) {
      expect((await claim({ pid, device: "", claims: [{ pattern: "line", idx: 3 }] }, now)).status).toBe(403);
      expect((await claim({ pid, device: null, claims: [{ pattern: "line", idx: 3 }] }, now)).status).toBe(403);
    }
  });

  test("no device key before the cutoff: accepted, and the tolerated claim is logged without the pid", async () => {
    expect((await claim({ pid, claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(200);
    expect(logs.some((l) => l.includes("tolerated claim with no device"))).toBe(true);
    expect(logs.some((l) => l.includes(pid))).toBe(false);
  });

  test("no device key after the cutoff: refused", async () => {
    const r = await claim({ pid, claims: [{ pattern: "line", idx: 3 }] }, AFTER);
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).code).toBe("other-phone");
  });

  test("a real participant pid without device is refused after the cutoff; a stranger pid is refused with or without a device", async () => {
    expect((await claim({ pid, claims: [{ pattern: "line", idx: 3 }] }, AFTER)).status).toBe(403);
    expect((await claim({ pid: "deadbeefdeadbeef", device: mine, claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
    expect((await claim({ pid: "deadbeefdeadbeef", claims: [{ pattern: "line", idx: 3 }] }, T)).status).toBe(403);
  });
});
