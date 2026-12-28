// Search visibility of the BUILT folder (the sources stay as they are). Owner, 28 Dec 2026 ("Let them be found"), replaces the private-site order of 1 Nov 2026.
// Project CORP_TAMBOLA | v1.10.2 | REG-S1389. The list of public pages is in apps/edge/src/search-visibility.ts; everything else is hidden by default.
//   1. every shipped HTML page gets one robots meta: "index, follow" for a public page, "noindex, nofollow" for all others (any older robots meta is replaced);
//   2. robots.txt allows only the public pages;
//   3. sitemap.xml lists only the public pages that were built;
//   4. the _headers "/*" rule adds X-Robots-Tag to everything; the middleware takes it off a public page (withSearchHeaders).
// Links, join pages, payment return, e-mail links and API routes are not touched: noindex stops listing, not visiting.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PUBLIC_PAGES, robotsTxt, sitemapXml } from "../apps/edge/src/search-visibility";
import { BRAND } from "../apps/edge/src/brand";

export const PRIVATE_ROBOTS_HEADER = "\n  X-Robots-Tag: noindex, nofollow, noai, noimageai";
const HIDDEN = '<meta name="robots" content="noindex, nofollow">';
const SHOWN = '<meta name="robots" content="index, follow, max-image-preview:large">';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const addressOf = (file) => { const n = file.replace(/\\/g, "/").replace(/\.html$/, ""); return n === "index" ? "/" : "/" + n; };

export function applySearchVisibility(outDir, origin = BRAND.defaultOrigin) {
  const listed = new Map();
  for (const f of walk(outDir).filter((x) => x.endsWith(".html"))) {
    const path = addressOf(relative(outDir, f)), open = PUBLIC_PAGES.includes(path);
    let t = readFileSync(f, "utf8").replace(/<meta\s+name=["']robots["'][^>]*>\s*/gi, "");
    if (!/<head\b[^>]*>/i.test(t)) continue;
    t = t.replace(/<head\b[^>]*>/i, (m) => m + (open ? SHOWN : HIDDEN));
    if (open) {
      let canon = t.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1];
      if (!canon) { canon = origin + path; t = t.replace(/<\/head>/i, `<link rel="canonical" href="${canon}"></head>`); }
      listed.set(path, canon);
    }
    writeFileSync(f, t);
  }
  writeFileSync(join(outDir, "robots.txt"), robotsTxt(origin));
  writeFileSync(join(outDir, "sitemap.xml"), sitemapXml(PUBLIC_PAGES.filter((p) => listed.has(p)).map((p) => listed.get(p))));
  return listed.size;
}
