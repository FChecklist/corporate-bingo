// G-07: step 1 shows three occasions and "More occasions"; pressing it shows the rest.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const PUB = join(import.meta.dir, "../public");
const src = ["consent.js", "zc-flow-game.js", "pack/zc-flow.js"].map((f) => readFileSync(join(PUB, f), "utf8")).join("\n");

test("three occasions and a More button, then all of them", () => {
  const win: any = new Window({ url: "http://localhost/zc.html?flow=new" });
  win.document.body.innerHTML = '<main id="app"></main>';
  const fetchNone = async () => new Response("{}", { headers: { "content-type": "application/json" } });
  new Function("window", "document", "location", "fetch", "sessionStorage", "crypto", src)(win, win.document, win.location, fetchNone, win.sessionStorage, (globalThis as any).crypto);
  const shown = () => Array.from(win.document.querySelectorAll("[data-occ]")).filter((c: any) => c.style.display !== "none").length;
  const all = win.document.querySelectorAll("[data-occ]").length;
  expect(shown()).toBe(win.ZFLOW.form.occ && Array.from(win.document.querySelectorAll("[data-occ]")).slice(3).some((c: any) => c.getAttribute("data-occ") === win.ZFLOW.form.occ) ? 4 : 3);
  win.document.getElementById("zf-occ-more").click();
  expect(shown()).toBe(all);
  expect(win.document.getElementById("zf-occ-more")).toBeNull();
});
