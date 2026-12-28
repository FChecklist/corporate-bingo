// Project CORP_TAMBOLA (S4 live fixes, 29 Dec 2026), REG-S0445: the report PDF draws the rupee sign instead of printing "INR".
import { expect, test } from "bun:test";
import { PdfDoc } from "../src/pdf";

test("a rupee amount uses the rupee glyph, not the letters INR", () => {
  const d = new PdfDoc(); d.para("Gift \u20B9500");
  const out = new TextDecoder("latin1").decode(d.build());
  expect(out).toContain("/F5 10 Tf <01> Tj");
  expect(out).toContain("<01> <20B9>");
  expect(out).not.toContain("INR");
});
