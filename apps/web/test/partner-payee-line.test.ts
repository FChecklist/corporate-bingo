// The partner page names who receives online payments (worklist point P1-PAYEE).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const html = readFileSync(join(import.meta.dir, "../public/partner.html"), "utf8");

test("the partner page carries the payee sentence once", () => {
  expect(html.split("Paid online through Razorpay to IT Services by Rajat Agarwal.").length).toBe(2);
});
