// WO-23: this game's own checkout is gone. Every old pay address is turned away whatever PAY_VIA_CONSOLE says, and none of them calls Razorpay.
// Everything here goes through the REAL Worker (callRaw), never the fixtures in legacy-order.ts / legacy-credit.ts.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { T, W, callRaw, j, reset, restore } from "./param-harness";

setDefaultTimeout(60_000);
const ROOT = join(import.meta.dir, "../../..");
const TOKEN = "a".repeat(48);
const ROUTES: [string, string][] = [
  ["POST", "/api/checkout"], ["POST", "/api/proforma"],
  ["POST", "/api/payments/test"], ["POST", "/api/payments/verify"], ["POST", "/api/payments/paytest"], ["GET", "/api/payments/paytest"],
  ["GET", `/api/paylink/${TOKEN}`], ["POST", `/api/paylink/${TOKEN}/checkout`], ["POST", "/api/z/ABCD-1234/paylink"],
  ["GET", "/api/org/credit"], ["POST", "/api/z/ABCD-1234/apply-credit"], ["POST", "/api/z/ABCD-1234/pay-with-credit"],
];
let outside: string[] = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
  reset(); outside = [];
  globalThis.fetch = (async (u: any) => { outside.push(String(u?.url ?? u)); throw new Error("no outside call is expected"); }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; restore(); });

describe("the old pay routes are gone", () => {
  for (const flag of ["1", "0", undefined, "yes"]) {
    test(`PAY_VIA_CONSOLE ${flag ?? "unset"}: every old route answers 410, every old page goes to the console, nothing is called outside`, async () => {
      (W.env as any).PAY_VIA_CONSOLE = flag;
      for (const [m, p] of ROUTES) {
        const r = await callRaw(m, p, m === "POST" ? {} : undefined, {}, T);
        expect([p, r.status, (await j(r)).code]).toEqual([p, 410, "pay-in-console"]);
      }
      for (const p of ["/pay", "/pay.html", "/paylink", "/paytest.html"]) {
        const r = await callRaw("GET", p, undefined, {}, T);
        expect([p, r.status]).toEqual([p, 302]);
      }
      expect(outside).toEqual([]);
    });
  }
  test("the webhook for money already paid is still there: an unsigned call is refused, not turned away as removed", async () => {
    const r = await callRaw("POST", "/api/payments/webhook", {}, {}, T);
    expect([404, 410]).not.toContain(r.status);
  });
  test("the old pages and scripts are not in the site folder or the build list", () => {
    const build = readFileSync(join(ROOT, "pages/build.mjs"), "utf8");
    for (const f of ["pay.html", "pay.js", "paylink.html", "paylink.js", "paytest.html", "paytest.js", "paykit.js", "paykit.css", "payfields.js"]) {
      expect([f, existsSync(join(ROOT, "apps/web/public", f)), build.includes(`"${f}"`)]).toEqual([f, false, false]);
    }
  });
});
