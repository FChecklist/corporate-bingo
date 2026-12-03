// The brochure PDF is a customer download (brochure.html -> "Download the brochure (PDF)"). No other test can see inside it, so this one reads its text with the pdf.js copy
// that the site already ships (apps/web/public/vendor/pdfjs) and holds it to the same owner rules as the pages. The source is apps/web/tools/brochure-print.html; make the PDF with: node tools/make-brochure.mjs
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PACKS } from "../../../packages/shared/src/pricing";
import { ADDRESS_RE } from "./address-words";

const ROOT = join(import.meta.dir, "../../..");
const PDF = join(ROOT, "apps/web/public/brochure.pdf");
const SRC = join(ROOT, "apps/web/tools/brochure-print.html");
const LIB = join(ROOT, "apps/web/public/vendor/pdfjs");

async function pdfItems(): Promise<{ text: string; items: { str: string; y: number }[]; pages: number; height: number }> {
  const lib: any = await import(pathToFileURL(join(LIB, "pdf.min.mjs")).href);
  lib.GlobalWorkerOptions.workerSrc = pathToFileURL(join(LIB, "pdf.worker.min.mjs")).href;
  const doc = await lib.getDocument({ data: new Uint8Array(readFileSync(PDF)), useSystemFonts: true }).promise;
  const page = await doc.getPage(1); const content = await page.getTextContent();
  const items = content.items.filter((x: any) => x.str.trim()).map((x: any) => ({ str: x.str as string, y: x.transform[5] as number }));
  return { text: items.map((x: { str: string }) => x.str).join(" ").replace(/\s+/g, " "), items, pages: doc.numPages, height: page.getViewport({ scale: 1 }).height };
}
/** the rules a customer-facing text must keep (same words as customer-words.test.ts) */
const BAD: [string, RegExp][] = [["we/our/us", /\b(We|we|Our|our|Us|us|ours)\b/], ["erase", /\b[Ee]ras(e|ed|es|ing|ure)\b/], ["engagement", /\b[Ee]ngag(e|ed|es|ing|ement|ements)\b/], ["players", /\b[Pp]layers?\b/], ["Rs", /\bRs\.?\s?\d/], ["100,000", /100,000/], ["free", /\b[Ff]ree\b/], ["Latin 139", /(?<![0-9,.])139(?![0-9,])/]];
const words = (t: string) => BAD.filter(([, re]) => re.test(t.replace(/Free\s+up\s+to\s+10\s+people/g, " "))).map(([id]) => id);

describe("brochure.pdf and its source follow the owner rules", () => {
  test("the PDF is one page, and its text has the Devanagari mark at the very top, once, and no Latin 139", async () => {
    const p = await pdfItems();
    expect(p.pages).toBe(1);
    const top = [...p.items].sort((a, b) => b.y - a.y)[0]!;
    expect(top.str).toBe("१३९"); expect(top.y).toBeGreaterThan(p.height - 12); // the first line of the page
    expect(p.text.split("१३९").length).toBe(2);
  });
  test("the PDF text has none of the banned words and no address, city or state word", async () => {
    const p = await pdfItems();
    expect(words(p.text)).toEqual([]); expect(ADDRESS_RE.test(p.text)).toBe(false);
    expect(p.text).toContain("Participants"); expect(p.text).toContain("Free up to 10 people");
  });
  test("the PDF shows every size at the table price, in rupees and dollars, and invites a message above 10,000", async () => {
    const t = (await pdfItems()).text.replace(/\s*,\s*/g, ",").replace(/₹\s+/g, "₹").replace(/US\$\s+/g, "US$").replace(/Up\s+to\s+/g, "Up to ");
    for (const [n, inr, usd] of PACKS) {
      const grouped = (v: number) => v.toLocaleString("en-US");
      expect([n, t.includes(`Up to ${grouped(n)} US$${usd} ₹${grouped(inr)}`)]).toEqual([n, true]);
    }
    expect(t).toMatch(/more than 10,000\s+people\s*\?\s*Please get in touch/);
  });
  test("the print page the PDF is made from follows the same rules, with the same mark as the first thing in the page", () => {
    const h = readFileSync(SRC, "utf8");
    const text = h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&#8377;/g, "₹").replace(/\s+/g, " ");
    expect(words(text)).toEqual([]); expect(ADDRESS_RE.test(h)).toBe(false);
    expect(h).toContain('<div class="page">\n  <div class="mark139 notranslate" lang="hi" translate="no" aria-hidden="true"><span>१३९</span></div>');
  });
  test("the checker catches each banned word", () => {
    for (const [id, s] of [["we/our/us", "We provide the software"], ["players", "Players pay nothing"], ["free", "A free AI helper"], ["Latin 139", "mark 139 here"], ["Rs", "Rs 500"]] as const) expect([s, words(s)]).toEqual([s, [id]]);
    expect(words("Free up to 10 people")).toEqual([]);
  });
});
