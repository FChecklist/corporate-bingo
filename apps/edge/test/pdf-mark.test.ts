// The Devanagari mark on the first page of every PDF (game report, report parts, invoice): all of them are written by PdfDoc.
// FALSIFIED BY: no mark, a mark on every page or on a later page, a served reportgen.js built without it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PdfDoc } from "../src/pdf";
import { pdfMark } from "../src/pdf-mark";

const streams = (pdf: Uint8Array) => [...new TextDecoder("latin1").decode(pdf).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]!);
const MARK = pdfMark(595.28, 841.89);

describe("the mark on PDFs", () => {
  test("it is drawn once, on page 1 only", () => {
    const d = new PdfDoc();
    d.para("first"); d.newPage(); d.para("second");
    const s = streams(d.build());
    expect(s.length).toBe(2);
    expect(s[0]!.split(MARK).length - 1).toBe(1);
    expect(s[1]).not.toContain(MARK);
  });
  test("it sits at the top centre of the page", () => {
    const [, x, , w] = /([\d.]+) ([\d.]+) ([\d.]+) 9 re f/.exec(MARK)!;
    expect(Number(x) + Number(w) / 2).toBeCloseTo(595.28 / 2, 1);
  });
  test("the report builder served to the browser carries the outlines", () => {
    const outline = /cm\n(\d+ \d+ m \d+ \d+ \d+ \d+ \d+ \d+ c)/.exec(MARK)![1]!;
    expect(readFileSync(new URL("../../web/public/reportgen.js", import.meta.url), "utf8")).toContain(outline);
  });
});
