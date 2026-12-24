import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PACKS, price } from "../../../packages/shared/src/pricing";

// Owner ruling (3 Dec 2026): the table in packages/shared/src/pricing.ts is the ONLY price source. The three cups (100, 250, 500 people), the "See all sizes" list,
// the pay screen and the server all show or charge exactly its amounts.
const ROOT = join(import.meta.dir, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const pub = (f: string) => read("apps/web/public/" + f);
const num = (s: string) => Number(s.replace(/,/g, ""));
const FIXED: [number, number, number][] = [[100, 2399, 34], [250, 3499, 51], [500, 4699, 67], [750, 5899, 84], [1000, 7099, 101], [2500, 11799, 169], [5000, 17699, 253], [10000, 29499, 421]];
/** every row "Up to N ... ₹X [... US$ Y]" of every table.price in a page (a row's cells in order) */
const rows = (html: string, id?: string) => {
  const part = id ? html.slice(html.indexOf(`id="${id}"`)) : html;
  const out: { name: string; n: number; inr: number; usd?: number }[] = [];
  for (const tr of part.split("<tr>").slice(1)) {
    const cells = [...tr.split("</tr>")[0]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, "").replace(/&#8377;/g, "₹").trim());
    const up = cells.find((c) => /^Up to [\d,]+$/.test(c)); const inr = cells.find((c) => /^₹[\d,]+$/.test(c)); const usd = cells.find((c) => /^US\$ \d+$/.test(c));
    if (up && inr) out.push({ name: cells[0]!, n: num(up.slice(6)), inr: num(inr.slice(1)), usd: usd ? num(usd.slice(4)) : undefined });
  }
  return out;
};
const cupsOf = (html: string) => rows(html.slice(html.indexOf("<table class=\"price\"")).split("</table>")[0]! + "</table>");
/** true when the text holds the amount as a plain or comma-grouped number */
const holds = (t: string, n: number) => new RegExp("(?<![0-9,.])(" + n + "|" + n.toLocaleString("en-US") + ")(?![0-9,])").test(t);
const tableRow = (n: number) => PACKS.find((p) => p[0] === n)!;

describe("one price table: cups, size list, pay screen and server are identical", () => {
  test("the table itself is the owner's (it must not change)", () => { expect(PACKS.map((p) => [...p])).toEqual(FIXED); });

  test("the three cups on the pricing page and the home page: 100, 250 and 500 people at their table prices; 250 is Most chosen", () => {
    for (const f of ["pricing.html", "index.html"]) {
      const c = cupsOf(pub(f));
      expect([f, c.map((r) => r.n)]).toEqual([f, [100, 250, 500]]);
      for (const r of c) expect([f, r.n, r.inr]).toEqual([f, r.n, tableRow(r.n)[1]]);
      expect([f, c.filter((r) => /Most chosen/.test(r.name)).map((r) => r.n)]).toEqual([f, [250]]);
      expect(pub(f)).toContain("See all sizes");
    }
  });

  test("the size list on the pricing page lists every other size with its table INR price (1.8.4: the US$ figure comes from TB.PACKS through data-cup, see bingo-1-8-4.test.ts), and nothing else", () => {
    const html = pub("pricing.html"), list = rows(html, "all-sizes");
    expect(html).toContain('href="#all-sizes"'); expect(pub("index.html")).toContain('href="/pricing#all-sizes"');
    expect(list.map((r) => r.n)).toEqual(PACKS.map((p) => p[0]).filter((n) => ![100, 250, 500].includes(n)));
    for (const r of list) expect([r.n, r.inr]).toEqual([r.n, tableRow(r.n)[1]]);
    for (const n of list.map((r) => r.n)) expect(html).toContain(`<td data-cup="${n}">`);
    const everyShown = [...cupsOf(html), ...list].map((r) => r.n).sort((a, b) => a - b);
    expect(everyShown).toEqual(PACKS.map((p) => p[0]).sort((a, b) => a - b)); // cups + list = the whole table, each size once
  });

  test("above 10,000 people the page only invites a message, in third person", () => {
    const t = pub("pricing.html");
    expect(t).toMatch(/more than 10,000 people\? Please get in touch/);
    expect(PACKS[PACKS.length - 1]![0]).toBe(10000);
    expect(t).not.toMatch(/bigger than 1,000 participants/);
  });

  test("the structured data, llms.txt, the Trust page and the partner example carry the same cup prices", () => {
    expect(pub("index.html")).toContain(`"priceCurrency":"INR","lowPrice":"${tableRow(100)[1]}","highPrice":"${tableRow(500)[1]}","offerCount":"3"`);
    const line = `Small ₹2,399, Medium ₹3,499, Large ₹4,699`;
    expect(pub("llms.txt")).toContain(line); expect(read("apps/edge/src/trust-page.ts")).toContain(line);
    expect(pub("pricing.html")).toContain(`content="Corporate Bingo prices by game size: ${line}.`);
    // 1.9.5: the amounts sit in spans, so a visitor outside India sees the same example in US$
    expect(pub("partner.html")).toContain('a Small cup is <span id="ex-cup">&#8377;2,399</span>: you earn <span id="ex-first">&#8377;1,199.50</span>');
    expect(tableRow(100)[1] / 2).toBe(1199.5); // the example above is half of the table price
  });

  test("the pay screen shows the table: common.js mirrors PACKS exactly, pay.js and site.js hold no amounts of their own", () => {
    const c = pub("common.js");
    const mirror = JSON.parse(c.match(/TB\.PACKS = (\[\[[\d,\s[\]]+\]\]);/)![1]!);
    expect(mirror).toEqual(PACKS.map((p) => [...p]));
    const TB: any = { PACKS: mirror, GST_ON: false }; new Function("TB", c.match(/TB\.price = .*;/)![0])(TB);
    for (const [n] of PACKS) for (const cur of ["INR", "USD"] as const) expect([n, cur, TB.price(n, cur)]).toEqual([n, cur, price(n, cur)]);
    for (const f of ["pay.js", "site.js"]) { const t = pub(f); expect([f, /TB\.PACKS/.test(t), /TB\.price\(/.test(t)]).toEqual([f, true, true]); for (const [, inr] of PACKS) expect([f, inr, holds(t, inr)]).toEqual([f, inr, false]); }
  });

  test("the page generator (make_site.py) defines the cups once, with the same table amounts, the See all sizes link and the same structured data", () => {
    const py = read("apps/web/tools/make_site.py");
    expect(py.split("CUPS_TABLE = (").length).toBe(2); // defined once
    const block = py.slice(py.indexOf("CUPS_TABLE = ("), py.indexOf("TITLE_HOME"));
    expect(cupsOf(block.split("'\n").join("").split("              '").join("")).map((r) => [r.n, r.inr])).toEqual([[100, 2399], [250, 3499], [500, 4699]]);
    expect(py).toContain('href="/pricing#all-sizes">See all sizes</a>');
    expect(py).toContain(`"lowPrice": "${tableRow(100)[1]}", "highPrice": "${tableRow(500)[1]}", "offerCount": "3"`);
  });

  test("the server charges the table: price() returns exactly each pack's INR and USD amount, and the checkout calls it with no amounts of its own", () => {
    for (const [n, inr, usd] of PACKS) { expect(price(n, "INR").total).toBe(inr); expect(price(n, "USD").total).toBe(usd); }
    expect(() => price(2000, "INR")).toThrow();
    const pay = read("apps/edge/src/pay.ts");
    expect(pay).toMatch(/const list = price\(pack, cur\);/);
    for (const [, inr] of PACKS) expect([inr, holds(pay, inr)]).toEqual([inr, false]);
  });

  test("cups: outside India each cup shows the table US dollars (34, 51, 67) under a US dollars header; India keeps rupees; both pages", () => {
    const c = pub("common.js");
    const mirror = JSON.parse(c.match(/TB\.PACKS = (\[\[[\d,\s[\]]+\]\]);/)![1]!);
    const body = c.slice(c.indexOf("TB.cups = "), c.indexOf("if (document.querySelector(\"[data-cup]\"))"));
    for (const file of ["index.html", "pricing.html"]) {
      const html = pub(file); const t = html.slice(html.indexOf("<table class=\"price\"")).split("</table>")[0]!;
      const ids = [...t.matchAll(/<td data-cup="(\d+)">/g)].map((m) => Number(m[1]));
      expect([file, ids]).toEqual([file, [100, 250, 500]]);
      expect([file, t.includes("data-cup-head")]).toEqual([file, true]);
      if (file === "pricing.html") expect(html).toMatch(/<script src="\/common\.js"><\/script>/);
      for (const cur of ["USD", "INR"]) {
        const tds = ids.map((n) => ({ n, text: "" })); const th = { text: "" };
        const doc = { querySelectorAll: (q: string) => q === "[data-cup]" ? tds.map((x) => ({ getAttribute: () => String(x.n), set textContent(v: string) { x.text = v; } })) : [{ set textContent(v: string) { th.text = v; } }] };
        const TB: any = { PACKS: mirror, currency: () => cur }; new Function("TB", "document", body)(TB, doc); TB.cups();
        if (cur === "USD") { expect(tds.map((x) => x.text)).toEqual(["US$ 34", "US$ 51", "US$ 67"]); expect(th.text).toBe("Price (US dollars)"); for (const x of tds) expect(x.text).toBe("US$ " + tableRow(x.n)[2]); }
        else { expect(tds.map((x) => x.text)).toEqual(["₹2,399", "₹3,499", "₹4,699"]); expect(th.text).toBe("Price in India (₹)"); }
      }
    }
  });

  test("no shown page says INR (only the hidden structured data and PDFs may)", () => {
    const bad: string[] = [];
    for (const f of readdirSync(join(ROOT, "apps/web/public")).filter((n) => n.endsWith(".html"))) {
      const shown = pub(f).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
      if (/\bINR\b/.test(shown)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });

  test("the time-zone picker names zones with UTC offsets, not cities", () => {
    const z = pub("pack/zc-flow.js"); const list = z.slice(z.indexOf("const ZONES = ["), z.indexOf("const OTHER_ZONE"));
    const labels = [...list.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]!);
    expect(labels.length).toBe(7);
    for (const l of labels.slice(1)) expect(l).toMatch(/\(UTC[+-]\d/);
    expect(labels.join("|")).not.toMatch(/Dubai|Singapore\b(?! time)|London|New York|Los Angeles|Sydney|Delhi/);
    expect(z.replace(/id: "[A-Za-z_\/]+"/g, "")).not.toMatch(/Dubai|London|New York|Los Angeles|Sydney/);
  });
});
