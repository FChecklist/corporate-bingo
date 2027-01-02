// G-06: every new set-up step has Back and Next; Next stays shut until the step is saved; typed answers survive going back.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const PUB = join(import.meta.dir, "../public");
const src = ["consent.js", "zc-flow-game.js", "pack/zc-flow.js"].map((f) => readFileSync(join(PUB, f), "utf8")).join("\n");

function open() {
  const win: any = new Window({ url: "http://localhost/zc.html?flow=new" });
  win.document.body.innerHTML = '<main id="app"></main>';
  const fetchNone = async () => new Response("{}", { headers: { "content-type": "application/json" } });
  new Function("window", "document", "location", "fetch", "sessionStorage", "crypto", src)(win, win.document, win.location, fetchNone, win.sessionStorage, (globalThis as any).crypto);
  return win;
}
const $ = (win: any, id: string) => win.document.getElementById(id);

test("step 1: no Back, and Next is shut until the step is saved", () => {
  const win = open();
  expect($(win, "zf-back")).toBeNull();
  expect($(win, "zf-nextstep").hasAttribute("disabled")).toBe(true);
});

test("Back returns to the step before, and a typed answer is still there after Next", () => {
  const win = open(), api = win.ZFLOW;
  $(win, "zf-date").value = "2099-01-05";
  $(win, "zf-date").dispatchEvent(new win.Event("change", { bubbles: true }));
  api.state.done[1] = true; api.state.open = 1; api.draw();
  $(win, "zf-nextstep").click();
  expect(api.state.open).toBe(2);
  $(win, "zf-back").click();
  expect(api.state.open).toBe(1);
  expect($(win, "zf-date").value).toBe("2099-01-05");
});
