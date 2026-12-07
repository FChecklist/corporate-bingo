// 1.8.5 (7 Dec 2026, UAT bug-fix batch): /fair carries the page security headers; the AI size list says US$ not USD; the retention table wraps on a 360 px phone;
// country code A1 (unknown) gives INR (already true: visitorCountry takes exactly two letters; pinned here).
// FALSIFIED BY (each tried, then restored): the /fair row removed from PAGES; "US$" back to "USD" in ai-link.ts; retention rule removed from site.css from the retention cells; visitorCountry accepting letter+digit codes.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { visitorCountry, currencyForCountry } from "../src/payfirst";
import { ipCurrency } from "../src/ip-currency";

const ROOT = join(import.meta.dir, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("1.8.5", () => {
  test("after a build, /fair and /fair.html carry a Content-Security-Policy and nosniff", () => {
    const r = Bun.spawnSync([process.execPath, "pages/build.mjs"], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    expect(r.exitCode).toBe(0);
    const h = read("pages/public/_headers");
    for (const p of ["/fair.html", "/fair"]) {
      const block = h.split(/\n(?=\S)/).find((b) => b.split("\n")[0]!.trim() === p) ?? "";
      expect([p, /Content-Security-Policy: default-src/.test(block), /X-Content-Type-Options: nosniff/.test(block)]).toEqual([p, true, true]);
    }
  }, 60000);
  test("the AI size list says US$, not the letters USD (the price code still asks for USD)", () => {
    const l = read("apps/edge/src/ai-link.ts");
    expect(l).toContain("no GST is added / US$): ");
    expect(l).toContain('/ US$ ${price(n, "USD").total}');
    expect(l).not.toMatch(/\/ USD[ )]/);
  });
  test("the retention table has fixed columns and wraps long words (no sideways scroll at 360 px)", () => {
    const css = read("apps/web/public/site.css"); // document.css is linked by no page, so the live rule is in site.css (UAT replica proved it)
    expect(css).toMatch(/\.legal-doc table\.retention\{[^}]*table-layout:fixed/); expect(css).toMatch(/table\.retention td\{[^}]*overflow-wrap:anywhere/);
  });
  test("country A1 (unknown) gives INR; real countries as before", () => {
    const req = (c: string) => new Request("https://x.test/", { headers: { "CF-IPCountry": c } });
    for (const c of ["A1", "B2", "XX", "T1", ""]) expect([c, visitorCountry(req(c)), ipCurrency(req(c))]).toEqual([c, null, "INR"]);
    expect(ipCurrency(req("IN"))).toBe("INR"); expect(ipCurrency(req("US"))).toBe("USD"); expect(currencyForCountry("AE")).toBe("USD");
  });
});
