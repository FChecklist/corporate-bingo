// Every public page ends with "Version X.Y.Z, released <date IST>" and a link to /changes. Pages that have no such line of their own get it here, at build time.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** True when the page already prints its own version line. */
const has = (html) => html.includes('id="siteVersion"') || html.includes('class="ufv"');

export const footerLine = (version, released, extra = "") =>
  `<p class="ufv" style="margin:10px auto;text-align:center;font:600 12px/1.4 Inter,system-ui,sans-serif;color:#43566B">Version ${version}, released ${released} &middot; <a href="/changes" style="display:inline-block;min-height:44px;line-height:44px;color:inherit">What&rsquo;s new</a>${extra}</p>`;

export function withFooter(html, line) {
  if (has(html)) return html;
  for (const tag of ["</footer>", "</body>"]) { const i = html.lastIndexOf(tag); if (i >= 0) return html.slice(0, i) + line + html.slice(i); }
  return html + line;
}

/** `lineFor(html)` gives the line for that page. */
export function addFooters(out, lineFor) {
  for (const f of readdirSync(out, { recursive: true })) {
    if (!String(f).endsWith(".html")) continue;
    const p = join(out, String(f)), html = readFileSync(p, "utf8");
    writeFileSync(p, withFooter(html, lineFor(html)));
  }
}
