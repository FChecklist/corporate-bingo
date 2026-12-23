// 1.8.2 (owner rule, 5 Dec 2026): every game goes only through console -> Moneypenny -> IT Services by Rajat Agarwal -> Razorpay; Corporate Bingo never takes money itself.
// Refund = Moneypenny Credits, one sentence. The console's go-live gate (CONSOLE_DECISIONS, audit 047-A H2): a cancelled game paid through the console is never moved back, whatever the flag.
// FALSIFIED BY: a status answer with no viaConsole, a console-paid cancelled game that can be reopened (flag 1, 0 or unset), an own order route that is not a polite 410 with the flag on,
// the short /pay address not sent to the console, the wrangler switch not "1", a cancel mail without the owner's sentence, an old "stays as credit for 365 days" sentence on a customer path.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HOUR, T, W, call, callRaw, create, j, one, organizer, publish, q, reset, restore, startIn, uid } from "./param-harness";
import { makeKeyPair, signAssertion, type Payload } from "../src/console-bridge/assertion";
import { legacyPayGate } from "../src/console-pay";
import { payRoute } from "../src/pay";

setDefaultTimeout(60_000); // the first test of a cold run builds the schema and the console bridge
const ROOT = join(import.meta.dir, "../../..");
const CONSOLE_CREDIT_REOPEN = "This game's payment came back as Moneypenny Credits. Please create a new game and use the credits.";
const OWNER = "A paid game can be cancelled until its start time. A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full.";
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
let kp: Awaited<ReturnType<typeof makeKeyPair>>, n = 0;
beforeEach(async () => {
  reset(); kp = await makeKeyPair();
  W.env.PUBLIC_ORIGIN = "https://bingo.test"; (W.env as any).CONSOLE_PUBKEYS = "k1:" + kp.publicB64u; (W.env as any).CONSOLE_ORIGIN = "https://console.test"; (W.env as any).PAY_VIA_CONSOLE = "1";
});
afterEach(restore);

const paidNotice = async (email: string, eid: string) => {
  const payload: Payload = { v: 1, kid: "k1", aud: "https://bingo.test", sub: await sha("email|" + email.toLowerCase()), act: "paid", eid, jti: "c182" + (++n) + "x".repeat(20), iat: Math.floor(T / 1000), exp: Math.floor(T / 1000) + 60 } as any;
  return signAssertion(payload, kp.privateKey);
};
/** a published 20-person game, paid through the console (the signed paid notice), then cancelled before its start */
async function consolePaidCancelled() {
  const o = await organizer(`c182n${++n}@acme.com`), id = uid("CO");
  expect((await create(o.key, id, { cap: 20 })).status).toBe(200);
  expect((await publish(o.key, id)).status).toBe(200);
  const r = await callRaw("POST", "/api/console/paid", { assertion: await paidNotice(o.email, id), eid: id, item: "100", orderRef: "GAME-bingo-" + id }, {}, T);
  expect(r.status).toBe(200);
  expect(one("SELECT pack FROM engagement WHERE id=?", id).pack).toBe(100);
  const c = await call("POST", `/api/z/${id}/cancel`, { confirmations: 3 }, o.h, T + HOUR / 2);
  expect(c.status).toBe(200);
  return { ...o, id };
}
const reopen = (g: { id: string; h: Record<string, string> }) => call("POST", `/api/z/${g.id}/reopen`, { startRound: startIn(5 * 24 * HOUR) }, g.h, T + HOUR);

describe("GET /api/payments/status says how payment is taken", () => {
  test("PAY_VIA_CONSOLE=1: viaConsole true with the console address; unset or 0: false; an odd value: null (1.8.3)", async () => {
    const on = await j(await callRaw("GET", "/api/payments/status", undefined, {}, T));
    expect(on.viaConsole).toBe(true); expect(on.consoleOrigin).toBe("https://console.test");
    for (const v of ["0", undefined]) { (W.env as any).PAY_VIA_CONSOLE = v; expect((await j(await callRaw("GET", "/api/payments/status", undefined, {}, T))).viaConsole).toBe(false); }
    (W.env as any).PAY_VIA_CONSOLE = "yes"; expect((await j(await callRaw("GET", "/api/payments/status", undefined, {}, T))).viaConsole).toBeNull(); // 1.8.3: an odd value is "not known", never the own pay path
  });
  test("the declared switch in pages/wrangler.toml is \"1\"", () => {
    expect(readFileSync(join(ROOT, "pages/wrangler.toml"), "utf8")).toMatch(/^PAY_VIA_CONSOLE\s*=\s*"1"/m);
  });
});

describe("a cancelled game paid through the console is never moved back (console go-live gate)", () => {
  for (const flag of ["1", "0", undefined]) {
    test(`flag ${flag ?? "unset"}: reopen answers 409 console-credit and the game stays cancelled; the preview says it cannot be moved`, async () => {
      const g = await consolePaidCancelled();
      const before = one("SELECT cancelled_ms, start_round FROM engagement WHERE id=?", g.id);
      (W.env as any).PAY_VIA_CONSOLE = flag;
      const r = await reopen(g);
      expect(r.status).toBe(409);
      const b = await j(r); expect(b.code).toBe("console-credit"); expect(b.error).toBe(CONSOLE_CREDIT_REOPEN);
      expect(one("SELECT cancelled_ms, start_round FROM engagement WHERE id=?", g.id)).toEqual(before);
      const pv = await j(await call("GET", `/api/z/${g.id}/cancel-preview`, undefined, g.h, T + HOUR));
      expect(pv).toMatchObject({ cancelled: true, canReschedule: false, consoleCredit: true, creditLine: OWNER, rescheduleReason: CONSOLE_CREDIT_REOPEN });
    });
  }
  test("the cancel mail of a console-paid game carries the owner's sentence, and the summary tells the console screen", async () => {
    const g = await consolePaidCancelled();
    const m = q("SELECT body FROM outbox WHERE subject LIKE '%Game cancelled:%' ORDER BY id").map((x: any) => x.body).join("\n");
    expect(m).toContain(OWNER);
    const s = await j(await call("GET", `/api/z/${g.id}/summary`, undefined, g.h, T + HOUR));
    expect(s).toMatchObject({ cancelled: true, canReschedule: false, consoleCredit: true, creditLine: OWNER });
  });
  test("MONEYPENNY_CREDIT_LINE is the owner's sentence, exactly", async () => { const w = await import("../src/console-words").catch(() => ({} as any)); expect(w.MONEYPENNY_CREDIT_LINE).toBe(OWNER); });
});

describe("no own order while the console takes the payment (fail closed)", () => {
  test("the pay module itself refuses every own-order route with 410 and the console line (not a 502), and opens nothing with Razorpay", async () => {
    const o = await organizer(`c182o${++n}@acme.com`);
    const outbound: string[] = []; const inner = globalThis.fetch; globalThis.fetch = (async (u: any, i?: any) => { outbound.push(String(u)); return inner(u, i); }) as any;
    for (const p of ["/api/checkout", "/api/payments/test", "/api/payments/paytest", "/api/proforma", "/api/paylink/" + "a".repeat(48) + "/checkout"]) {
      const r = await payRoute(new Request("http://x" + p, { method: "POST", headers: { "content-type": "application/json", ...o.h }, body: JSON.stringify({ pack: 100, country: "IN", consent: {} }) }), W.env as any, T, async () => true);
      expect([p, r?.status]).toEqual([p, 410]);
      expect(await j(r!)).toMatchObject({ code: "pay-in-console", error: "Payment is made in your console now. Please open your console and press Pay." });
    }
    expect(outbound.filter((u) => /razorpay|rzp\.test|api\/pay\/order/i.test(u))).toEqual([]);
  });
  test("the short pay addresses (/pay, /paylink, /paytest) go to the console like the .html ones", () => {
    for (const p of ["/pay?e=ABC-123", "/paylink?t=x", "/paytest"]) {
      const r = legacyPayGate(new Request("https://bingo.test" + p), W.env as any);
      expect([p, r?.status]).toEqual([p, 302]);
      expect(r!.headers.get("location")!.startsWith("https://console.test/")).toBe(true);
    }
    (W.env as any).PAY_VIA_CONSOLE = "0";
    expect(legacyPayGate(new Request("https://bingo.test/pay?e=ABC-123"), W.env as any)).toBeNull(); // roll back: the old page opens again
  });
});

describe("one refund sentence: the owner's", () => {
  // 1.9.3 (WO-12): the owner chose "stays with the game as credit for 365 days" on 23 Dec 2026 (D-06 answer A), so that phrase is no longer an old wording; the other old ones still fail.
  const OLD = /stays (with you )?as credit for (your next game|365 days)|becomes credit for your next game|stays with the Organizer as Moneypenny Credits/;
  const files = ["apps/web/public/index.html", "apps/web/public/terms.html", "apps/web/public/trust.html", "apps/web/public/guide.html", "apps/web/public/zc.js", "apps/web/public/site.js", "apps/web/public/pay.js", "apps/edge/src/ai-facts.ts", "apps/edge/src/ai-link.ts", "apps/edge/src/ai-functions.ts", "apps/web/tools/brochure-print.html"];
  for (const f of files) test(f, () => {
    const s = readFileSync(join(ROOT, f), "utf8");
    expect([f, OLD.exec(s)?.[0] ?? null]).toEqual([f, null]);
    expect([f, s.includes(OWNER)]).toEqual([f, true]);
  });
});
