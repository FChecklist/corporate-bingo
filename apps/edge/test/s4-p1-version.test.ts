// REG-S0486: the /changes page of this game lists the current release, the one the footers print.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
// @ts-ignore: a plain JS build helper without type declarations
import { changesHtml } from "../../../pages/changes.mjs";
// @ts-ignore: a plain JS build helper without type declarations
import { footerLine, withFooter } from "../../../pages/version-footer.mjs";

const root = (f: string) => readFileSync(new URL("../../../" + f, import.meta.url), "utf8");

describe("What's new page", () => {
  test("its newest entry is version.json and the page prints it", () => {
    const v = JSON.parse(root("version.json")).version as string, list = JSON.parse(root("pages/changes.json"));
    expect(list[0].version).toBe(v);
    expect(changesHtml("x", list)).toContain("Version " + v + ", released ");
    expect(root("apps/web/public/index.html")).toContain("Version " + v + ", released ");
  });
});

describe("every public page", () => {
  test("gets the version line and /changes link once; /changes carries the mark", () => {
    const line = footerLine("9.9.9", "1 Jan 2027"), page = withFooter("<body><p>x</p></body>", line);
    expect(page).toContain("Version 9.9.9, released 1 Jan 2027");
    expect(page).toContain('href="/changes"');
    expect(withFooter(page, line)).toBe(page);
    expect(changesHtml("x", [])).toContain("\u0967\u0969\u096f");
    expect(root("pages/build.mjs")).toContain("addFooters(OUT");
  });
});
