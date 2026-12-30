// Copies the files the live product needs into public/ (the older server-driven pages are deliberately left out: they need a server).
import { cpSync, mkdirSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { versionStamp } from "./version.mjs";
import { versionRefs } from "./cache-bust.mjs";
import { writeChanges } from "./changes.mjs";
import { addFooters, footerLine } from "./version-footer.mjs";
import { applySearchVisibility, PRIVATE_ROBOTS_HEADER } from "./private-site.mjs";
const SRC = join(import.meta.dir, "../apps/web/public"), OUT = join(import.meta.dir, "public");
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); const STAMP = { ...versionStamp({ root: join(import.meta.dir, ".."), game: JSON.parse(readFileSync(join(import.meta.dir, "../package.json"), "utf8")).name }), version: JSON.parse(readFileSync(join(import.meta.dir, "../version.json"), "utf8")).version, releasedAtIST: JSON.parse(readFileSync(join(import.meta.dir, "../version.json"), "utf8")).releasedAtIST ?? null /* release time in India (UTC+5:30), written by hand in version.json */ }, BUILT_SIG = [STAMP.commit, STAMP.builtAt, ""].join("|"); /* what this build calls itself: written to version.json and baked into autoupdate.js (the same text autoupdate.js builds from /version.json) */
const FILES = ["human.js", "fair.html", "reactions.css", "autoupdate.js", "keep.js", "index.html", "report.html", "report.js", "reportgen.js", "manifest.webmanifest", "zsw.js", "offline.html", "offline.js", "pwa.js", "rights.js", "icon-192.png", "icon-512.png", "logo.svg", "logo-mark.svg", "logo-512.png", "logo-1024.png", "favicon-32.png", "icon-maskable-512.png", "icon-maskable-192.png", "apple-touch-icon.png", "site.js", "gamesbar.js", "gamesbar.css", "rum.js", "blackbox.js", "guide.js", "v.js", "owner-visits.html", "owner-visits.js", "owner-funnel.html", "owner-funnel.js", "funnel.js", "owner-desk.js", "owner-versions.html", "owner-versions.js", "robots.txt", "sitemap.xml", "site.css", "common.js", "app.css", "fonts.css", "fonts-extra.css", "tokens.css", "components.css", "console.css", "bingo-site.css", "bingo-console.css", "brandkit.js", "theme-init.js", "favicon.svg", "favicon.ico", "og-card.png", "how-it-works.html", "guide.html", "legal.html", "terms.html", "document.css", "legal-position.html", "privacy.html", "consent.js", "about.html", "contact.html", "pricing.html", "refund-policy.html", "dpa.html", "subprocessors.html", "partner-terms.html", "organizer-guide.html", "brochure.html", "brochure.pdf", "partner.html", "partner.js", "partner.css", "helpdesk.html", "helpdesk.js", "helpdesk-accept.html", "helpdesk-accept.js", "helpdesk-approve.html", "helpdesk-approve.js", "404.html", "ai-link.html", "ai-link.js", "signin.html", "signin.js", "google.js", "z.html", "z.js", "z.css", "preview.html", "preview.js", "demo.html", "demo.js", "demo-config.js", "trust.html", "llms.txt", "zc.html", "idlist.js", "zc.js", "zc-flow-game.js", "zc-flow-bridge.js", "zc-flow-quick.js", "zc-mode.js", "zc-flow-roles.js", "pack/zc-flow.js", "pack/zc-flow.css", "pack/pack.css", "pack/confirm.js", "pack/employee-id.js", "pack/gamelog.html", "pack/gamelog.js", "pack/polish.js", "pack/runbar.js", "pack/MANIFEST.json", "zc.css", "zgame.js", "control.js", "audio.js", "big.html", "big.js", "big.css"];
// Protection (2026-10-22, owner's ask): what the browser receives is the minimum it needs. Every shipped .js loses its comments and whitespace (the design notes stay in the repo, never on the site), no source map is published, and a notice names the owner on top of each file. Names are kept (whitespace-only), so behaviour and the Chrome suite are unchanged.
const NOTICE = "/*! Corporate Bingo - (c) 2026 IT Services by Rajat Agarwal. All rights reserved. This file is part of a product; copying, reverse engineering or re-creating the product from it (by hand or with an AI) is not permitted. */\n";
const transpiler = new Bun.Transpiler({ loader: "js", minifyWhitespace: true, target: "browser" });
import { mkdirSync as _mk } from "node:fs"; _mk(join(OUT, "pack"), { recursive: true });
for (const f of FILES) {
  if (!existsSync(join(SRC, f))) throw new Error("missing " + f);
  if (f.endsWith(".js")) { const src = readFileSync(join(SRC, f), "utf8"); let out = src; try { out = transpiler.transformSync(src); } catch (e) { throw new Error("minify " + f + ": " + e.message); } if (f === "autoupdate.js") { const re = /(["'`])__BUILT__\1/; if (!re.test(out)) throw new Error("autoupdate.js lost its __BUILT__ placeholder"); out = out.replace(re, JSON.stringify(BUILT_SIG)); } writeFileSync(join(OUT, f), NOTICE + out); }
  else cpSync(join(SRC, f), join(OUT, f));
}
for (const d of ["fonts", "img", "vendor"]) cpSync(join(SRC, d), join(OUT, d), { recursive: true });
// security headers; styles allow inline because the pages set a few style attributes, scripts stay locked to our own files
const CSP = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' blob:; connect-src 'self' https://cloudflareinsights.com https://api.drand.sh https://api2.drand.sh https://api3.drand.sh https://drand.cloudflare.com; frame-src https://itservices-rajat-agarwal.pages.dev; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const GAMECSP = CSP.replace(/ frame-src[^;]*;/, " frame-src https://www.youtube-nocookie.com;").replace("media-src 'self' blob:;", "media-src 'self' blob: https:;"); // the phone page may play a break video
const PLAINCSP = CSP.replace(/ frame-src[^;]*;/, "");
// "Continue with Google" (Google Identity Services): its script, frame, connection and style are allowed ONLY on the pages that show the button (signin, index, zc; the Host setup lives in zc)
const GOOGLECSP = PLAINCSP.replace("script-src 'self' https://static.cloudflareinsights.com;", "script-src 'self' https://static.cloudflareinsights.com https://accounts.google.com/gsi/client;").replace("style-src 'self' 'unsafe-inline';", "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;").replace("connect-src 'self'", "connect-src 'self' https://accounts.google.com/gsi/").replace("frame-ancestors", "frame-src https://accounts.google.com/gsi/; frame-ancestors");
// Cloudflare Pages serves "/z.html" as "/z" (a 308), so every page needs a rule for BOTH spellings or the header silently never applies (found in the 2026-10-05 audit, G-07).
const hdr = (csp, extra = "") => `\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()${extra || PRIVATE_ROBOTS_HEADER}\n`;
const NOINDEX = "\n  X-Robots-Tag: noindex, noai, noimageai";
const PAGES = [ // [clean path, csp, noindex]
  ["/z", GAMECSP, true], ["/preview", GAMECSP, true], ["/demo", GAMECSP, true], ["/trust", PLAINCSP, false], ["/fair", PLAINCSP, false], /* 1.8.5 UAT: /fair had no CSP header */ ["/zc", GOOGLECSP, true], ["/big", PLAINCSP, true], ["/report", PLAINCSP, true], ["/signin", GOOGLECSP, true], ["/owner-visits", PLAINCSP, true], ["/owner-funnel", PLAINCSP, true], ["/owner-versions", PLAINCSP, true], ["/ai-link", PLAINCSP, true],
  ["/changes", PLAINCSP, false], ["/partner", PLAINCSP, true], ["/helpdesk", PLAINCSP, false], ["/helpdesk-accept", PLAINCSP, true], ["/helpdesk-approve", PLAINCSP, true], ["/legal", PLAINCSP, false], ["/terms", PLAINCSP, false], ["/privacy", PLAINCSP, false], ["/legal-position", PLAINCSP, false], ["/about", PLAINCSP, false], ["/contact", PLAINCSP, false], ["/pricing", PLAINCSP, false], ["/refund-policy", PLAINCSP, false], ["/dpa", PLAINCSP, false], ["/subprocessors", PLAINCSP, false], ["/partner-terms", PLAINCSP, false], ["/organizer-guide", PLAINCSP, true], ["/guide", PLAINCSP, false], ["/how-it-works", PLAINCSP, false], ["/brochure", PLAINCSP, false], ["/404", PLAINCSP, true], ["/index", GOOGLECSP, false],
];
writeChanges(OUT, "Corporate Bingo", import.meta.dir); // /changes: what is new, in plain words
// the optional human check (30 Dec 2026): only the pages with a form that can ask for it name Cloudflare's address
const CHECK_HOST = "https://challenges.cloudflare.com";
const CHECK_PAGES = ["/index", "/partner", "/helpdesk-accept", "/ai-link"];
const withCheck = (csp) => { const c = csp.replace(/script-src [^;]*/, (m) => `${m} ${CHECK_HOST}`); return /frame-src /.test(c) ? c.replace(/frame-src [^;]*/, (m) => `${m.replace(" 'none'", "")} ${CHECK_HOST}`) : c.replace("frame-ancestors", `frame-src ${CHECK_HOST}; frame-ancestors`); };
let rules = "";
for (const [path, csp, noindex] of PAGES) { const h = hdr(csp, noindex ? NOINDEX : ""); rules += `${path}.html${h}${path}${h}`; }
rules += "/" + hdr(GOOGLECSP);
for (const p of ["/", ...CHECK_PAGES.flatMap((c) => [`${c}.html`, c])]) { // the finished rule of each of those pages gets the address added
  rules = rules.replace(new RegExp(`(^|\\n)(${p.replace(".", "\\.")}\\n  Content-Security-Policy: )([^\\n]*)`), (_m, a, head, csp) => a + head + withCheck(csp));
}
rules += "/*\n  Strict-Transport-Security: max-age=31536000" + PRIVATE_ROBOTS_HEADER + "\n"; // private site: never listed by a search engine (pages/private-site.mjs)
 // HTTPS only: a browser that has seen the site over HTTPS never tries plain HTTP again
rules += "/version.json\n  Cache-Control: no-store\n";
rules += "/*.js\n  Cache-Control: no-cache\n  X-Robots-Tag: noindex, noai, noimageai\n/img/*\n  Cache-Control: public, max-age=604800\n/*.css\n  Cache-Control: no-cache\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n";
versionRefs(OUT, STAMP.commit); // every local script and stylesheet address in the pages carries ?v=<commit> (pages/cache-bust.mjs): a returning visitor never runs an old script on a new page, whatever cache time the zone adds (the zone setting Browser Cache TTL replaces a no-cache header on the custom domain, so the address itself must change)
applySearchVisibility(OUT); // 1 Nov 2026: noindex meta on every page, robots.txt Disallow all, no sitemap
// One legal document (owner, 1 Nov 2026): the separate legal pages answer a permanent redirect to their section of the document on home.corporatetambola.com (nothing is deleted without a redirect). Both spellings, as for the headers.
const DOC = "https://home.corporatetambola.com/terms", MOVED = { "/terms": "terms", "/legal": "terms", "/legal-position": "acceptable-use", "/privacy": "privacy", "/refund-policy": "payments", "/dpa": "processors", "/subprocessors": "processors" }; // /trust and /partner-terms stay on this site: the one document does not carry them
let redirects = ""; for (const [p, sec] of Object.entries(MOVED)) redirects += `${p}.html ${DOC}#${sec} 301
${p} ${DOC}#${sec} 301
`;
writeFileSync(join(OUT, "_redirects"), redirects);
writeFileSync(join(OUT, "_headers"), rules);
writeFileSync(join(OUT, "version.json"), JSON.stringify(STAMP) + "\n"); // what is live (P12): served at /version.json
const REL = JSON.parse(readFileSync(join(import.meta.dir, "../version.json"), "utf8")); // the hand-written release date in India
const RELEASED = new Date(REL.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) + ", " + REL.releasedAtIST.slice(11, 16) + " IST"; // the real release time, as written in version.json
addFooters(OUT, () => footerLine(REL.version, RELEASED));
writeFileSync(join(OUT, "_routes.json"), JSON.stringify({ version: 1, include: ["/*"], exclude: ["/img/*", "/fonts/*", "/*.js", "/*.css", "/*.png", "/*.svg", "/*.webmanifest", "/*.txt", "/*.xml", "/*.pdf", "/*.mp4", "/*.ico", "/*.woff2"] }));
console.log("pages/public ready");
