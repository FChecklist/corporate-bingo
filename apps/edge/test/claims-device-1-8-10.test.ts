// 1.8.10 (12 Dec 2026): a claim counts only from the phone that holds the card. The participant id is public (it is on the seat list), so anyone who knows it must not be able to post claims for that participant.
// A phone that sends its device must match the device that joined with the card. A phone that sends no device is an old cached script: it is let through for now, and the server log counts it, until the next release removes that tolerance.
// FALSIFIED BY: the device check skipped for claims when check-in is off; a claim from another phone accepted; the card's own phone refused.
import { beforeEach, describe, expect, test } from "bun:test";
import { deviceOf, withDevice } from "./device";
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { setClaimCheckForTests } from "../src/claim-check";
// These tests are about who may claim, not about the claim check itself (its own tests cover that). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

const SECRET = "org-secret";
let env: Env;
const T = Date.UTC(2026, 9, 1, 10, 0, 0);
const FAR_START = Math.floor(((T + 2 * 86_400_000) / 1000 - 1692803367) / 3) + 1; // a game two days ahead, as in the other route tests
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: withDevice(method, path, body) }), env, now);
const org = { "x-organizer": SECRET };
const phone = (i: number) => "9" + String(100000000 + i);

beforeEach(() => {
  const d = makeD1();
  env = { DB: d.db, ORGANIZER_SECRET: SECRET, RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "80000", JOIN_PER_IP_DAY: "1000000", JOIN_PER_IP_MINUTE: "1000000" } as any;
});

describe("1.8.10 claims come from the card's own phone", () => {
  let pid: string;
  const mine = deviceOf(phone(1));
  const claim = (b: unknown) => call("POST", "/api/z/ENG1/claims", b);
  beforeEach(async () => {
    await call("POST", "/api/z", { id: "ENG1", startRound: FAR_START, callSeconds: 6, cap: 400 }, org);
    // the phone joins with its own device id; the seat keeps only a hash of it
    const j = (await (await call("POST", "/api/z/ENG1/join", { phone: phone(1), name: "P1", device: mine })).json()) as any;
    pid = j.pid;
  });

  test("the card's own phone (device sent and matching) may claim", async () => {
    const r = await claim({ pid, device: mine, claims: [{ pattern: "line", idx: 3 }] });
    expect(r.status).toBe(200);
  });

  test("another phone cannot claim for this card, even though it knows the public pid", async () => {
    const r = await claim({ pid, device: deviceOf(phone(2)), claims: [{ pattern: "line", idx: 3 }] });
    expect(r.status).toBe(403);
    expect(((await r.json()) as any).code).toBe("other-phone");
  });

  test("a malformed device is refused, not treated as no device", async () => {
    const r = await claim({ pid, device: "not-a-device", claims: [{ pattern: "line", idx: 3 }] });
    expect(r.status).toBe(403);
  });

  test("a claim with no device (old cached script) is tolerated until the next release", async () => {
    const r = await claim({ pid, claims: [{ pattern: "line", idx: 3 }] });
    expect(r.status).toBe(200);
  });

  test("a stranger pid is still refused, with or without a device", async () => {
    expect((await claim({ pid: "deadbeefdeadbeef", device: mine, claims: [{ pattern: "line", idx: 3 }] })).status).toBe(403);
    expect((await claim({ pid: "deadbeefdeadbeef", claims: [{ pattern: "line", idx: 3 }] })).status).toBe(403);
  });
});
