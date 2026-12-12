// 1.8.3 (5 Dec 2026, audit 1.8.2 L2/L3/L6 and builder open items): one shared reading of PAY_VIA_CONSOLE (only exactly "1" is the console; an odd value opens nothing),
// no page allows checkout.razorpay.com, the consent test carries no tool path, and every version file says 1.8.3.
// FALSIFIED BY: an odd flag value (" 1", "true", "yes", "") that opens an own order or reports viaConsole false; any CSP in pages/build.mjs naming checkout.razorpay.com;
// a stray snip path in consent.test.ts; a version file not on 1.8.3.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { T, W, callRaw, j, organizer, reset, restore } from "./param-harness";
import { payRoute } from "../src/pay";
import { payFlag, payViaConsole, ownPayAllowed } from "../src/pay-flag";
import { consolePayOff } from "../src/console-pay";

setDefaultTimeout(60_000);
const ROOT = join(import.meta.dir, "../../..");
const ODD = [" 1", "1 ", "true", "yes", "on", "", "01", "2"];
let n = 0;
beforeEach(() => { reset(); (W.env as any).CONSOLE_ORIGIN = "https://console.test"; });
afterEach(restore);

describe("fix 4: one shared helper reads the pay-mode flag", () => {
  test("only exactly \"1\" is the console; unset or \"0\" is the own path; anything else is closed", () => {
    expect(payFlag({ PAY_VIA_CONSOLE: "1" })).toBe("console");
    expect(payFlag({})).toBe("own"); expect(payFlag({ PAY_VIA_CONSOLE: "0" })).toBe("own");
    for (const v of ODD) { expect([v, payFlag({ PAY_VIA_CONSOLE: v })]).toEqual([v, "closed"]); expect([v, payViaConsole({ PAY_VIA_CONSOLE: v }), ownPayAllowed({ PAY_VIA_CONSOLE: v }), consolePayOff({ PAY_VIA_CONSOLE: v })]).toEqual([v, false, false, true]); }
  });
  test("no pay check outside pay-flag.ts compares PAY_VIA_CONSOLE itself", () => {
    for (const f of ["pay.ts", "console-pay.ts", "lifecycle.ts", "worker.ts", "console-origin.ts"]) {
      const code = readFileSync(join(import.meta.dir, "../src", f), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join("\n");
      expect([f, /PAY_VIA_CONSOLE\s*[!=]==?\s*"1"/.test(code)]).toEqual([f, false]);
    }
  });
  for (const v of ODD) {
    test(`flag ${JSON.stringify(v)}: every own-order route answers 410, nothing goes to Razorpay, and the status says viaConsole null (not known)`, async () => {
      (W.env as any).PAY_VIA_CONSOLE = v;
      const o = await organizer(`c183o${++n}@acme.com`);
      const outbound: string[] = []; const inner = globalThis.fetch; globalThis.fetch = (async (u: any, i?: any) => { outbound.push(String(u)); return inner(u, i); }) as any;
      try {
        for (const p of ["/api/checkout", "/api/payments/test", "/api/proforma", "/api/paylink/" + "a".repeat(48) + "/checkout"]) {
          const r = await payRoute(new Request("http://x" + p, { method: "POST", headers: { "content-type": "application/json", ...o.h }, body: JSON.stringify({ pack: 100, country: "IN", consent: {} }) }), W.env as any, T, async () => true);
          expect([p, r?.status]).toEqual([p, 410]);
        }
      } finally { globalThis.fetch = inner; }
      expect(outbound.filter((u) => /razorpay|rzp\.test|api\/pay\/order/i.test(u))).toEqual([]);
      expect((await j(await callRaw("GET", "/api/payments/status", undefined, {}, T))).viaConsole).toBeNull();
    });
  }
  test("flag \"1\" still says viaConsole true, unset and \"0\" still say false", async () => {
    for (const [v, want] of [["1", true], ["0", false], [undefined, false]] as const) { (W.env as any).PAY_VIA_CONSOLE = v; expect([v, (await j(await callRaw("GET", "/api/payments/status", undefined, {}, T))).viaConsole]).toEqual([v, want]); }
  });
});

describe("fix 3: no page allows checkout.razorpay.com", () => {
  test("pages/build.mjs (every CSP it writes) and the source _headers never name checkout.razorpay.com; the IT Services frame stays", () => {
    const b = readFileSync(join(ROOT, "pages/build.mjs"), "utf8");
    expect(b).not.toContain("checkout.razorpay.com");
    expect(b).toContain("frame-src https://itservices-rajat-agarwal.pages.dev;");
    expect(readFileSync(join(ROOT, "apps/web/public/_headers"), "utf8")).not.toContain("checkout.razorpay.com");
  });
});

describe("fix round 1: no razorpay host in any served CSP (payment is only via the console)", () => {
  test("pages/build.mjs and apps/web/public/_headers name no razorpay host at all", () => {
    for (const f of ["pages/build.mjs", "apps/web/public/_headers"]) {
      // the served CSP text: build.mjs "const ...CSP = ..." lines (trailing // comment dropped), _headers CSP lines
      const lines = readFileSync(join(ROOT, f), "utf8").split(/\r?\n/)
        .filter((l) => /^const [A-Z]*CSP = |Content-Security-Policy:/.test(l.trim()))
        .map((l) => l.replace(/; \/\/ .*$/, ";"));
      expect(lines.length).toBeGreaterThan(1);
      expect([f, lines.filter((l) => /razorpay/i.test(l))]).toEqual([f, []]);
    }
  });
});

describe("fix 6 (L6): the consent test has no stray tool path", () => {
  test("consent.test.ts names no snip.exe and no local user folder", () => {
    const s = readFileSync(join(import.meta.dir, "consent.test.ts"), "utf8");
    expect(s).not.toMatch(/snip\.exe|snip\\bin|AppData/);
  });
});

describe("fix 7: one version everywhere (read from version.json)", () => {
  test("version.json, both package.json files, releases.json top entry, CHANGELOG and the page footers", () => {
    const rd = (p: string) => readFileSync(join(ROOT, p), "utf8");
    // The single source of the version number is version.json (its own note says so); every other place must match it.
    // Strict pins (plain words): each value is written out here, so a silent drift cannot pass. Change them on purpose when the release changes.
    const vj = JSON.parse(rd("version.json"));
    expect(vj.version).toBe("1.8.11");
    expect(vj.date).toBe("2026-12-13");
    expect(vj.releasedAtIST).toBe("2026-12-13T12:00:00+05:30");
    expect(JSON.parse(rd("package.json")).version).toBe("1.8.11");
    expect(JSON.parse(rd("apps/edge/package.json")).version).toBe("1.8.11");
    expect(JSON.parse(rd("apps/edge/src/releases.json"))[0].version).toBe("1.8.11");
    const V = "1.8.11"; // the same literal as the pins above, used by the checks below
    expect(rd("CHANGELOG.md")).toMatch(new RegExp(`^## ${V.replace(/\./g, "\\.")} `, "m"));
    expect(rd("apps/web/public/index.html")).toContain(`Version ${V}, released`);
    expect(rd("apps/edge/src/site-shell.gen.ts")).toContain(`Version ${V}, released`);
  });
});
