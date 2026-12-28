// Owner, 28 Dec 2026 ("Let them be found", REG-S1389; replaces the private-site order of 1 Nov 2026): public pages may be listed; game links, join, organizer, payment
// and test pages never, and join links, organizer links, payment return, e-mail links and report links keep working. Builds the site, then reads what would be uploaded.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { PUBLIC_PAGES, PUBLIC_PATHS } from "../../edge/src/search-visibility";

const ROOT = join(import.meta.dir, "../../..");
const OUT = join(ROOT, "pages/public");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

describe("only the named public pages are listed by search engines; every other page stays hidden and reachable by link", () => {
  test("build, then: noindex on every page not on the list, robots.txt and sitemap.xml name public pages only, X-Robots-Tag on every address before the middleware", () => {
    const b = Bun.spawnSync(["bun", "run", join(ROOT, "pages/build.mjs")], { cwd: ROOT, stdout: "pipe", stderr: "pipe" });
    expect(b.exitCode, new TextDecoder().decode(b.stderr)).toBe(0);
    const pages = walk(OUT).filter((f) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(10);
    const listed = (f: string) => { const n = relative(OUT, f).replace(/\\/g, "/").replace(/\.html$/, ""); return PUBLIC_PAGES.includes(n === "index" ? "/" : "/" + n); };
    const bad = pages.filter((f) => { const h = readFileSync(f, "utf8"); const m = [...h.matchAll(/<meta\s+name=["']robots["'][^>]*>/gi)].map((x) => x[0]); return !(m.length === 1 && /noindex/.test(m[0]!) === !listed(f)); }).map((f) => relative(OUT, f));
    expect(bad).toEqual([]);
    const robots = readFileSync(join(OUT, "robots.txt"), "utf8").replace(/\r/g, "");
    expect(robots).toMatch(/^Disallow: \/$/m);
    for (const m of robots.matchAll(/^Allow: (\/[a-z-]*(?:\.html)?)\$$/gm)) expect([m[1], PUBLIC_PATHS.has(m[1]!)]).toEqual([m[1], true]);
    const locs = [...readFileSync(join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!));
    expect(locs.length).toBeGreaterThan(5);
    for (const l of locs) expect([l.pathname, PUBLIC_PATHS.has(l.pathname)]).toEqual([l.pathname, true]);
    const headers = readFileSync(join(OUT, "_headers"), "utf8").replace(/\r/g, "");
    expect(headers).toMatch(/\n\/\*\n[^\n/]*\n?\s+X-Robots-Tag: noindex, nofollow/);
    // a more specific rule that sets its own X-Robots-Tag replaces the "/*" one on Cloudflare Pages, so every X-Robots-Tag line must itself say noindex
    const xrt = headers.split("\n").filter((l) => /X-Robots-Tag:/.test(l)); expect(xrt.length).toBeGreaterThan(20); expect(xrt.filter((l) => !/noindex/.test(l))).toEqual([]);
    expect(headers.split("\n").filter((l) => l.startsWith("/")).length).toBeLessThanOrEqual(100);
  });

  test("hiding changes nothing a person uses: the join, organizer, payment, report and sign-in pages and the version stamp are still shipped", () => {
    for (const f of ["index.html", "zc.html", "signin.html", "version.json"]) expect(existsSync(join(OUT, f)), f).toBe(true);
  });
  test("one legal document: the separate legal pages answer a permanent redirect to their section on the home site, both spellings (nothing is deleted without a redirect)", () => {
    const r = readFileSync(join(OUT, "_redirects"), "utf8").split(/\r?\n/).filter(Boolean);
    for (const [p, sec] of [["/terms", "terms"], ["/privacy", "privacy"], ["/refund-policy", "payments"], ["/legal", "terms"], ["/dpa", "processors"], ["/legal-position", "acceptable-use"]]) {
      expect(r).toContain(`${p} https://home.corporatetambola.com/terms#${sec} 301`); expect(r).toContain(`${p}.html https://home.corporatetambola.com/terms#${sec} 301`);
    }
  });
});
