// CORP_TAMBOLA | CHG-CORP_TAMBOLA-20270102-HANDOFF | 2 Jan 2027
// The console's link into the game works once. A phone holding an older saved copy reloaded the page on its first open (autoupdate.js),
// which spent or lost the link. This runs the real signin.js and autoupdate.js with a newer version live and counts the reloads.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const PUB = join(import.meta.dir, "../public");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function open(search: string) {
  const win: any = new Window({ url: "http://localhost/signin.html" + search });
  win.document.body.innerHTML = `<div id="app"></div>`;
  let reloads = 0, asked = 0;
  const fetch = async (u: any) => {
    if (String(u).includes("version.json")) { asked++; return { ok: true, json: async () => ({ commit: "new", builtAt: "now", rev: 2 }) }; }
    return new Promise(() => {}); // the hand-off is still on its way
  };
  const location = { pathname: "/signin.html", search, reload: () => { reloads++; }, replace: () => {} };
  const run = (f: string, code = readFileSync(join(PUB, f), "utf8")) => new Function("window", "document", "location", "history", "fetch", "sessionStorage", "localStorage", "caches", "setInterval", code)(win, win.document, location, win.history, fetch, win.sessionStorage, win.localStorage, undefined, () => 0);
  run("signin.js");
  run("autoupdate.js", readFileSync(join(PUB, "autoupdate.js"), "utf8").replace('"__BUILT__"', '"old|then|"')); // an older saved copy
  await wait(50);
  await win.happyDOM.close();
  return { reloads, asked };
}

describe("the console's one-use link survives the first open", () => {
  test("no self-update reload while the hand-off page is open", async () => {
    const r = await open("?t=" + "a".repeat(48) + "&go=console&e=GAME-1");
    expect(r.asked).toBeGreaterThan(0);
    expect(r.reloads).toBe(0);
  });
  test("any other visit to the page still updates itself", async () => {
    expect((await open("?t=abc")).reloads).toBe(1);
  });
});
