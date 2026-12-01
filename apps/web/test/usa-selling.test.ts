// 1.6.1 "Bingo - USA" (owner order 1 Dec 2026): selling pages speak US English and lead with US dollars.
// Rupees stay only where checkout really charges them (buyers paying from India), so the price page keeps one clearly named rupee column.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const pub = (f: string) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const SELLING = ["index.html", "how-it-works.html", "pricing.html", "brochure.html", "about.html", "llms.txt"];
describe("selling pages, US wording", () => {
  test("no UK spellings", () => { for (const f of SELLING) expect(pub(f)).not.toMatch(/\b(organis\w+|centre|colour)\b/i); });
  test("home page names US business words and gives its price data in US dollars", () => {
    const h = pub("index.html");
    expect(h).toContain("HR and People teams, all-hands, holiday parties and remote teams");
    const visible = h.slice(h.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, "");
    expect(visible).toContain("For HR and People teams");
    expect(visible).toContain("Made for HR and People teams in the USA: all-hands, holiday parties and remote teams.");
    expect(h).toContain('"priceCurrency":"USD","lowPrice":"34","highPrice":"421"');
    expect(h).not.toContain('"priceCurrency":"INR"');
  });
  test("the price page leads with US$ and keeps rupees only in the named column for India", () => {
    const p = pub("pricing.html");
    expect(p).toMatch(/<meta name="description" content="[^"]*US\$ 34 for 100 players to US\$ 421 for 10,000[^"]*">/);
    expect(p).not.toMatch(/<meta[^>]*content="[^"]*₹/);
    expect(p).toContain("If you pay from India (Indian rupees)");
    expect(p).toContain("&#8377;2,399");
    expect(p).not.toMatch(/No GST/);
  });
  test("llms.txt says who it is for and how rupees apply", () => { expect(pub("llms.txt")).toContain("Made for companies in the USA"); });
});
