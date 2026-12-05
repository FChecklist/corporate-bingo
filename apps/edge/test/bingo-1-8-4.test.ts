// 1.8.4 (6 Dec 2026, owner rule): India pays in rupees and the rest of the world in US$, picked by IP in the Pages function;
// audit 1.8.3 L2: the credit-expiry and ledger C timers run whatever PAY_VIA_CONSOLE says.
// FALSIFIED BY: ipCurrency mapping IN to USD, or any other country to INR, or an unknown country to USD; the middleware not setting cb-ipcur on a page
// (or setting it on /api/* or a non-HTML file); a flag value that skips the credit or ledger C timer.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { T, W, reset, restore } from "./param-harness";
import { ipCurrency, withIpCurrency, IP_CUR_COOKIE } from "../src/ip-currency";
import { onRequest } from "../../../pages/functions/_middleware";

const req = (country: string | null, cf?: string, path = "/pricing") => {
  const h: Record<string, string> = {}; if (country !== null) h["cf-ipcountry"] = country;
  const r = new Request("https://bingo.test" + path, { headers: h });
  if (cf !== undefined) Object.defineProperty(r, "cf", { value: { country: cf } });
  return r;
};

describe("the IP picks the currency", () => {
  test("IN -> INR, US -> USD, any other known country -> USD", () => {
    expect(ipCurrency(req("IN"))).toBe("INR");
    expect(ipCurrency(req("US"))).toBe("USD");
    for (const c of ["GB", "AE", "SG", "de"]) expect([c, ipCurrency(req(c))]).toEqual([c, "USD"]);
  });
  test("unknown -> INR: no header, XX, Tor T1, rubbish", () => {
    for (const c of [null, "", "XX", "T1", "1", "IND"]) expect([c, ipCurrency(req(c))]).toEqual([c, "INR"]);
  });
  test("request.cf.country is read first, then CF-IPCountry", () => {
    expect(ipCurrency(req("IN", "US"))).toBe("USD");
    expect(ipCurrency(req("US", "IN"))).toBe("INR");
  });
  test("an HTML page gets cb-ipcur; a non-HTML answer is untouched", async () => {
    const page = withIpCurrency(req("US"), new Response("<p>x</p>", { headers: { "content-type": "text/html; charset=utf-8" } }));
    expect(page.headers.get("set-cookie")).toBe(`${IP_CUR_COOKIE}=USD; Path=/; Max-Age=86400; SameSite=Lax; Secure`);
    expect(await page.text()).toBe("<p>x</p>");
    const css = withIpCurrency(req("US"), new Response("a{}", { headers: { "content-type": "text/css" } }));
    expect(css.headers.get("set-cookie")).toBeNull();
  });
});

describe("the Pages middleware sets the cookie on pages only", () => {
  const env = { PUBLIC_ORIGIN: "https://bingo.test", PAY_VIA_CONSOLE: "1" };
  const html = () => Promise.resolve(new Response("<html></html>", { headers: { "content-type": "text/html" } }));
  test("GET /pricing from India -> INR, from the USA -> USD, unknown -> INR", async () => {
    for (const [c, want] of [["IN", "INR"], ["US", "USD"], [null, "INR"]] as const) {
      const r = await onRequest({ request: req(c), env, next: html });
      expect([c, r.headers.get("set-cookie")]).toEqual([c, `cb-ipcur=${want}; Path=/; Max-Age=86400; SameSite=Lax; Secure`]);
    }
  });
  test("/api/* is never given the cookie, and the old pay page still goes to the console", async () => {
    const api = await onRequest({ request: req("US", undefined, "/api/x"), env, next: () => Promise.resolve(new Response("{}", { headers: { "content-type": "text/html" } })) });
    expect(api.headers.get("set-cookie")).toBeNull();
    const pay = await onRequest({ request: req("US", undefined, "/pay.html"), env, next: html });
    expect([301, 302, 303, 307, 308]).toContain(pay.status);
  });
});

describe("audit 1.8.3 L2: the timers run whatever the flag says", () => {
  beforeEach(() => reset());
  afterEach(restore);
  test("credit expiry and ledger C run for \"1\", \"0\", unset and odd values", async () => {
    const { runTick } = await import("../src/worker");
    for (const v of ["1", "0", undefined, "yes", " 1", "true", ""]) {
      (W.env as any).PAY_VIA_CONSOLE = v;
      const t: any = await runTick(W.env as any, T);
      expect([v, t.ledgerC === null, typeof t.creditLapsed]).toEqual([v, false, "number"]);
    }
  });
  test("an expired credit lapses while the flag holds an odd value", async () => {
    const { runTick } = await import("../src/worker");
    await runTick(W.env as any, T - 60_000); // the tick builds its tables first
    (W.env as any).PAY_VIA_CONSOLE = "yes";
    const { CREDIT_SCHEMA } = await import("../src/credit");
    for (const sql of CREDIT_SCHEMA) W.raw.exec(sql);
    W.raw.prepare("INSERT INTO credit(id, org, eid, total_inr, remaining_inr, currency, status, expires_ms, created_ms) VALUES ('c1','o1','e1',100,100,'INR','active',?,?)").run(T - 1000, T - 400 * 86_400_000);
    const out: any = await runTick(W.env as any, T);
    expect(out.creditLapsed).toBe(1);
    expect((W.raw.prepare("SELECT status FROM credit WHERE id='c1'").get() as any).status).toBe("expired");
  });
});
