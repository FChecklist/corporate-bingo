// LR-1: no code path takes money from a participant. A participant joins, plays and wins without ever being asked for, or able to give, a payment.
// The only payers are the organizer (or someone the organizer gave the pay link to) for the licence fee, and nobody pays "into" a game.
import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { handle } from "./with-terms";
import { type Env as WorkerEnv } from "../src/worker";
import { makeD1 } from "./d1-sqlite";

const T = Date.UTC(2026, 9, 13, 10, 0, 0), GEN = 1692803367;
const START = Math.floor((T / 1000 - GEN) / 3) + 1200;
let env: WorkerEnv; let raw: ReturnType<typeof makeD1>["raw"]; let ip = 0;
const call = (method: string, path: string, body?: unknown, key?: string) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", "cf-connecting-ip": `6.6.6.${++ip % 200}`, ...(key ? { "x-organizer": key } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, T);
const j = async (r: Response) => (await r.json()) as any;
const rd = (rel: string) => readFileSync(new URL("../../../" + rel, import.meta.url), "utf8");
const dev = (i: number) => i.toString(16).padStart(4, "0").repeat(8);
beforeEach(() => { const d = makeD1(); raw = d.raw; ip = 0; env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "100000000", PUBLIC_ORIGIN: "https://bingo.test", PHONE_SALT: "salt", DATA_KEY: "k", TEST_MODE: "1" } as WorkerEnv; });

describe("LR-1: no code path takes money from a participant", () => {
  test("the pages a participant sees contain no payment call, no payment provider and no price", () => {
    for (const f of ["apps/web/public/z.js", "apps/web/public/zgame.js", "apps/web/public/big.js", "apps/web/public/demo.js", "apps/web/public/z.html", "apps/web/public/big.html", "apps/web/public/demo.html", "packages/beacon/src/phone-runtime.ts"]) {
      const s = rd(f);
      expect([f, /\/api\/(checkout|payments|paylink)|razorpay|checkout\.js|\bpaygo\b|TB\.pay\b|amount_paid|\bprice\(/i.test(s)]).toEqual([f, false]);
    }
  });
  test("joining, playing and the public answers create no payment, order, invoice or entitlement, and show no payment link", async () => {
    const k = (await j(await call("POST", "/api/start", { email: "boss@acme.com" }))).token as string;
    expect((await call("POST", "/api/z", { id: "LR1-1", startRound: START, callSeconds: 6, cap: 100 }, k)).status).toBe(200);
    expect((await call("POST", "/api/z/LR1-1/publish", { email: "boss@acme.com", phone: "98765 43210" }, k)).status).toBe(200);
    const before = JSON.stringify(["payment", "invoice", "entitlement", "refund", "paylink", "ledger"].map((t) => { try { return raw.query(`SELECT COUNT(*) c FROM ${t}`).get(); } catch { return null; } }));
    for (let i = 0; i < 5; i++) {
      // a participant may even try to send payment details along: they are ignored, nothing is created
      const r = await call("POST", "/api/z/LR1-1/join", { name: `Player ${i}`, device: dev(i + 1), amount: 500, payment: { id: "pay_x" }, price: 1 });
      expect(r.status).toBe(200);
      const body = JSON.stringify(await r.json());
      expect(body).not.toMatch(/razorpay|payUrl|checkout|amount|price|invoice|payment/i);
    }
    expect(raw.query("SELECT COUNT(*) c FROM participant").get()).toEqual({ c: 5 });
    const after = JSON.stringify(["payment", "invoice", "entitlement", "refund", "paylink", "ledger"].map((t) => { try { return raw.query(`SELECT COUNT(*) c FROM ${t}`).get(); } catch { return null; } }));
    expect(after).toBe(before);
    for (const path of ["/api/z/LR1-1/info", "/api/z/LR1-1/seats"]) {
      const s = JSON.stringify(await j(await call("GET", path)));
      expect([path, /razorpay|payUrl|checkout|invoice/i.test(s)]).toEqual([path, false]);
    }
  });
});
