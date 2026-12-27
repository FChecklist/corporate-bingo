// Every footer that shows the version also links to the list of changes, and the link is big enough to tap.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";

const pub = new URL("../public/", import.meta.url), read = (f: string) => readFileSync(new URL(f, pub), "utf8");

describe("What's new link", () => {
  test("every page with a version footer has it", () => {
    const pages = readdirSync(pub).filter((f) => f.endsWith(".html") && read(f).includes('id="siteVersion"'));
    expect(pages.length).toBeGreaterThan(15);
    for (const f of pages) expect([f, read(f).includes('href="/changes"')]).toEqual([f, true]);
  });
  test("the link and the top menu buttons are at least 44 px high", () => {
    const css = read("bingo-site.css");
    expect(css).toContain(".ck-changes a{display:inline-flex;align-items:center;min-height:44px}");
    expect(css).toContain("@media (min-width:1024px){.ck .ck-nav>a{min-height:var(--tap)}}");
  });
});

describe("the test payment link", () => {
  test("every page with a version footer links to the \u20b91 test payment (a plain link; no US$ link yet)", () => {
    const pages = readdirSync(pub).filter((f) => f.endsWith(".html") && read(f).includes('id="siteVersion"'));
    for (const f of pages) expect([f, read(f).includes('href="https://itservices-rajat-agarwal.pages.dev/paytest/"')]).toEqual([f, true]);
  });
});
