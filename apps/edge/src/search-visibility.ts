/**
 * Project CORP_TAMBOLA | v1.10.2 | REG-S1389 | 28 Dec 2026
 * Which pages search engines and AI crawlers may list (owner, 28 Dec 2026: "Let them be found").
 * The rule is an allow-list: everything is "noindex" unless its address is named below. A game link, a participant,
 * organizer, console, payment or test page, and any address with a "?" part or a game id, is never named, so it stays hidden.
 */
export const PUBLIC_PAGES: readonly string[] = ["/", "/about", "/contact", "/pricing", "/trust", "/brochure", "/changes", "/helpdesk", "/partner-terms", "/guide", "/how-it-works", "/fair"];

/** The two spellings of a public page: "/about" and "/about.html" ("/" is also "/index.html"). */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set(PUBLIC_PAGES.flatMap((p) => (p === "/" ? ["/", "/index.html"] : [p, `${p}.html`])));

/** True only on the real site address (never a preview copy), on a named page, with nothing after a "?". */
export function isSearchable(url: URL, publicOrigin: string): boolean {
  return url.hostname === new URL(publicOrigin).hostname && url.search === "" && !url.href.includes("?") && PUBLIC_PATHS.has(url.pathname);
}

/** The last step of the Pages middleware: take "noindex" off a public page that was found, put it on everything else. */
export function withSearchHeaders(request: Request, res: Response, publicOrigin: string): Response {
  if (res.status === 101) return res; // a socket upgrade cannot be copied
  const open = (res.status === 200 || res.status === 304) && isSearchable(new URL(request.url), publicOrigin);
  const now = res.headers.get("x-robots-tag") || "";
  if (!open && /noindex/i.test(now)) return res;
  const out = new Response(res.body, res);
  if (open) out.headers.delete("x-robots-tag");
  else out.headers.set("x-robots-tag", "noindex, nofollow");
  return out;
}

const RENDER_AGENTS = ["Googlebot", "Bingbot", "Applebot"];

/** robots.txt: only the public pages (exact addresses), the pictures and fonts they show, llms.txt and the sitemap. Search engines that draw the page also get its style and script files. */
export function robotsTxt(publicOrigin: string): string {
  const pages = [...PUBLIC_PATHS].map((p) => `Allow: ${p}$`);
  const files = ["Allow: /llms.txt$", "Allow: /sitemap.xml$", "Allow: /img/", "Allow: /fonts/", "Allow: /favicon", "Allow: /icon-", "Allow: /logo", "Allow: /og-", "Allow: /apple-touch-icon.png$"];
  const group = (agents: string[], extra: string[]) => [...agents.map((a) => `User-agent: ${a}`), ...pages, ...files, ...extra, "Disallow: /"].join("\n");
  return `# Only the public pages may be read. Game links, participant, organizer and payment pages are not for crawlers.\n${group(RENDER_AGENTS, ["Allow: /*.css", "Allow: /*.js"])}\n\n${group(["*"], [])}\n\nSitemap: ${publicOrigin}/sitemap.xml\n`;
}

export function sitemapXml(locs: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `<url><loc>${l}</loc></url>`).join("\n")}\n</urlset>\n`;
}
