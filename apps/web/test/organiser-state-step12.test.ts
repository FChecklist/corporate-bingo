// New-work plan step 12: sign-in that has run out is said plainly; a working button says so.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const code = readFileSync(join(import.meta.dir, "../public/organiser-state.js"), "utf8");
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function page(serve: (url: string) => Promise<Response>) {
  const win: any = new Window({ url: "http://localhost/zc.html?e=X" });
  win.document.body.innerHTML = '<button id="b">Save</button>';
  win.Response = Response;
  win.fetch = serve;
  new Function("window", code)(win);
  return win;
}
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const call = (w: any, method = "POST") => w.fetch("/api/z/X/settings", { method, headers: { "x-organizer": "k" } });

test("a refused save with an ended sign-in says so, with one button", async () => {
  const w = page(async () => json(403, { error: "Not allowed." }));
  const r = await call(w);
  expect((await r.json()).error).toBe("Your sign-in has run out. Please sign in again.");
  expect(w.document.getElementById("org-signin-again").textContent).toBe("Sign in again");
});

test("a refusal while still signed in keeps its own answer", async () => {
  const w = page(async (url) => (url.endsWith("/api/whoami") ? json(200, { kind: "master" }) : json(403, { error: "Not allowed." })));
  const r = await call(w);
  expect((await r.json()).error).toBe("Not allowed.");
  expect(w.document.getElementById("org-signin")).toBeNull();
});

test("a working button says Working and gets its label back", async () => {
  let answer: (r: Response) => void = () => {};
  const w = page(() => new Promise<Response>((r) => { answer = r; }));
  const b = w.document.getElementById("b");
  b.onclick = () => { call(w); };
  b.click();
  expect(b.textContent).toBe("Working\u2026");
  expect(b.getAttribute("aria-busy")).toBe("true");
  expect(w.OrgState.holdRedraw()).toBe(true);
  answer(json(200, {}));
  await wait(400);
  expect(b.textContent).toBe("Save");
  expect(w.OrgState.holdRedraw()).toBe(false);
});
