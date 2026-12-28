// REG-S1389 (owner, 28 Dec 2026: "Let them be found"): only the named public pages may be listed by a search engine or AI crawler; everything else stays hidden.
import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PUBLIC_PAGES, PUBLIC_PATHS, isSearchable, withSearchHeaders } from "../src/search-visibility";
// @ts-ignore -- plain build script without type declarations
import { applySearchVisibility } from "../../../pages/private-site.mjs";
import { onRequest } from "../../../pages/functions/_middleware";
import { BRAND } from "../src/brand";

const SRC = join(import.meta.dir, "../../web/public"), OUT = mkdtempSync(join(tmpdir(), "seo-"));
cpSync(SRC, OUT, { recursive: true, filter: (f) => !/[\\/]vendor([\\/]|$)/.test(f) });
applySearchVisibility(OUT);
afterAll(() => rmSync(OUT, { recursive: true, force: true }));
const O = BRAND.defaultOrigin;
const pages = (d: string, at = ""): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(d, e.name), at + e.name + "/") : e.name.endsWith(".html") ? [at + e.name] : []));
const addr = (f: string) => (f === "index.html" ? "/" : "/" + f.replace(/\.html$/, ""));
const PRIVATE = ["/z", "/zc", "/j/abc123", "/p/abc123", "/signin", "/report", "/owner-visits", "/owner-versions", "/partner", "/helpdesk-accept", "/helpdesk-approve", "/ai-link", "/demo", "/preview", "/verify", "/big", "/board", "/gamelog", "/console", "/pay", "/paytest", "/api/z/abc123", "/pack/gamelog", "/nothing"];

describe("search visibility: an allow-list, with noindex as the default", () => {
  test("every built page that is not on the list says noindex; every listed page says index and has a canonical address", () => {
    let shown = 0;
    for (const f of pages(OUT)) {
      const html = readFileSync(join(OUT, f), "utf8");
      if (!/<head\b/i.test(html)) continue;
      const robots = [...html.matchAll(/<meta name="robots" content="([^"]*)">/g)].map((m) => m[1]);
      if (PUBLIC_PAGES.includes(addr(f))) { shown++; expect([f, robots]).toEqual([f, ["index, follow, max-image-preview:large"]]); expect([f, /rel="canonical" href="https:/.test(html)]).toEqual([f, true]); }
      else expect([f, robots]).toEqual([f, ["noindex, nofollow"]]);
    }
    expect(shown).toBeGreaterThan(5);
  });
  test("no private address is on the list", () => {
    for (const p of PRIVATE) expect([p, PUBLIC_PATHS.has(p), PUBLIC_PATHS.has(p + ".html")]).toEqual([p, false, false]);
  });
  test("robots.txt blocks everything except exact public addresses, and the sitemap lists only public pages", () => {
    const robots = readFileSync(join(OUT, "robots.txt"), "utf8"), map = readFileSync(join(OUT, "sitemap.xml"), "utf8");
    expect(robots).toContain("User-agent: *\nAllow: /$");
    expect(robots.match(/^Disallow: \/$/gm)?.length).toBe(2);
    for (const p of PRIVATE) expect([p, robots.includes(`Allow: ${p}$`) || robots.includes(`Allow: ${p}.html$`)]).toEqual([p, false]);
    const locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!));
    expect(locs.length).toBeGreaterThan(5);
    for (const l of locs) expect([l.href, isSearchable(l, O)]).toEqual([l.href, true]);
  });
  test("the header: taken off a found public page only; kept on private pages, game ids, query addresses, errors and preview copies", () => {
    const tag = (url: string, status = 200) => withSearchHeaders(new Request(url), new Response("x", { status, headers: { "x-robots-tag": "noindex, nofollow, noai, noimageai" } }), O).headers.get("x-robots-tag");
    expect(tag(O + "/")).toBeNull();
    expect(tag(O + "/about")).toBeNull();
    for (const p of PRIVATE) expect([p, tag(O + p)]).toEqual([p, "noindex, nofollow, noai, noimageai"]);
    for (const u of [O + "/?g=abc123", O + "/about?e=abc123", O + "/?", "https://preview.example.pages.dev/about"]) expect([u, /noindex/.test(tag(u) || "")]).toEqual([u, true]);
    expect(tag(O + "/about", 404)).toContain("noindex");
    expect(withSearchHeaders(new Request(O + "/j/abc123"), new Response("x"), O).headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
  test("the live middleware applies it", async () => {
    const run = (path: string) => onRequest({ request: new Request(O + path), env: { PUBLIC_ORIGIN: O }, next: async () => new Response("<html><head></head></html>", { headers: { "content-type": "text/html", "x-robots-tag": "noindex, nofollow" } }) });
    expect((await run("/about")).headers.get("x-robots-tag")).toBeNull();
    expect((await run("/z")).headers.get("x-robots-tag")).toContain("noindex");
    expect((await run("/?g=abc123")).headers.get("x-robots-tag")).toContain("noindex");
  });
});
