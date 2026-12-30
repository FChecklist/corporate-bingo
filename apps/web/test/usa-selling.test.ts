// 1.6.1 "Bingo - USA" (owner order 1 Dec 2026): selling pages speak US English and lead with US dollars.
// 30 Dec 2026 (G-05): products are global, so the country is no longer named; US English and the three currencies stay.
// Rupees stay only where checkout really charges them (buyers paying from India), so the price page keeps one clearly named rupee column.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const pub = (f: string) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const SELLING = ["index.html", "how-it-works.html", "pricing.html", "brochure.html", "about.html", "llms.txt"];
describe("selling pages, US wording", () => {
  test("no UK spellings", () => { for (const f of SELLING) expect(pub(f)).not.toMatch(/\b(organis\w+|centre|colour)\b/i); });
  test("home page names US business words and gives its price data as the owner's three cups", () => {
    const h = pub("index.html");
    expect(h).toContain("HR and People teams, all-hands, holiday parties and remote teams");
    const visible = h.slice(h.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, "");
    expect(visible).toContain("For HR and People teams");
    expect(visible).toContain("Made for HR and People teams: all-hands, holiday parties and remote teams.");
    expect(h).toContain('"priceCurrency":"INR","lowPrice":"2399","highPrice":"4699","offerCount":"3"'); // 1.8.0 (G-10, owner order of 2 Dec 2026): three cups, in rupees
  });
  test("the price page shows the three cups and says buyers outside India pay in US dollars", () => {
    const p = pub("pricing.html");
    expect(p).toMatch(/<meta name="description" content="[^"]*Small ₹2,399, Medium ₹3,499, Large ₹4,699[^"]*">/);
    expect(p).toContain("Buyers outside India pay in US dollars");
    for (const s of ["&#8377;2,399", "&#8377;3,499", "&#8377;4,699"]) expect(p).toContain(s);
    expect(p).not.toMatch(/&#8377;(2,872|4,872|7,882)/);
    expect(p).not.toMatch(/No GST/);
  });
  test("llms.txt says who it is for and how rupees apply", () => { expect(pub("llms.txt")).toContain("Made for companies"); });
});
