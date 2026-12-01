// Corporate Bingo through the master console (1.7.0), the browser side: the hand-off page, the tab-only key, the organizer screens a free game stays on, the words, the storage notice.
// FALSIFIED BY: sign-out in a console tab erasing the device's own key, a console tab offering or taking a key over BroadcastChannel, a free draft reopening on the paid new screens,
//   the hand-off landing somewhere that is not the game's own screen, a "cbz-tab" key kept on the device without the storage notice saying so.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { newWorld, openPage, T } from "./harness";
import { makeKeyPair, signAssertion } from "../../edge/src/console-bridge/assertion";

const PUB = join(import.meta.dir, "../public");
const src = (f: string) => readFileSync(join(PUB, f), "utf8");
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** keep.js in a bare page: the device's own key is in localStorage, the tab may hold a console key in sessionStorage */
function keepPage(o: { device?: string; tab?: string } = {}) {
  const win: any = new Window({ url: "http://localhost/zc.html" });
  if (o.device) win.localStorage.setItem("cbz-org", o.device);
  if (o.tab) { win.sessionStorage.setItem("cbz-org", o.tab); win.sessionStorage.setItem("cbz-tab", "1"); }
  new Function("window", `with (window) { ${src("keep.js")}\n}`).call(win, win);
  return win;
}

describe("lesson 5: a console tab holds its key for itself", () => {
  test("a console tab reads its own key, not the device's", () => {
    const w = keepPage({ device: "cbk_DEVICE", tab: "cbk_CONSOLE" });
    expect(w.CTK.get("cbz-org")).toBe("cbk_CONSOLE");
  });

  test("Sign out in a console tab signs the tab out and leaves the device's own saved key alone", () => {
    const w = keepPage({ device: "cbk_DEVICE", tab: "cbk_CONSOLE" });
    w.CTK.signOut();
    expect(w.localStorage.getItem("cbz-org")).toBe("cbk_DEVICE"); // the device's own sign-in survives
    expect(w.CTK.get("cbz-org")).toBe("");                         // this tab is signed out
    const plain = keepPage({ device: "cbk_DEVICE" }); // an ordinary tab: Sign out still ends the device's sign-in (nothing was removed)
    plain.CTK.signOut();
    expect(plain.localStorage.getItem("cbz-org")).toBeNull();
  });

  test("the console key is never copied to the device; a NEW sign-in typed in the tab ends the tab mode", () => {
    const w = keepPage({ device: "cbk_DEVICE", tab: "cbk_CONSOLE" });
    w.CTK.set("cbz-org", "cbk_CONSOLE");               // the key the tab already holds (a page re-saving it)
    expect(w.localStorage.getItem("cbz-org")).toBe("cbk_DEVICE");
    expect(w.sessionStorage.getItem("cbz-tab")).toBe("1");
    w.CTK.set("cbz-org", "cbk_TYPED_IN_THIS_TAB");     // the person signs in by hand: an ordinary sign-in from now on
    expect(w.sessionStorage.getItem("cbz-tab")).toBeNull();
    expect(w.localStorage.getItem("cbz-org")).toBe("cbk_TYPED_IN_THIS_TAB");
  });

  test("zc.js: a console tab neither offers its key nor takes one over BroadcastChannel", () => {
    const z = src("zc.js");
    expect(z).toContain('sessionStorage.getItem("cbz-tab") === "1"');
    expect(z).toMatch(/bc\.onmessage = async \(e\) => \{[^\n]*\n\s*if \(consoleTab\(\)\) return;/); // neither answers an ask nor accepts an offer
    expect(z).toMatch(/if \(!secret && bc && !consoleTab\(\)\) \{ bc\.postMessage\(\{ ask: true \}\)/); // and it does not ask
    expect((z.match(/consoleTab\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2); // the message handler (answers an ask, accepts an offer) and the first ask; those are the only two BroadcastChannel uses
  });

  test("the storage notice names the tab mark (cbz-tab) so nothing is kept that the notice does not say", () => {
    const reg = JSON.parse(readFileSync(join(PUB, "../storage-registry.json"), "utf8"));
    const text = JSON.stringify(reg);
    expect(text).toContain("cbz-tab");
    expect(text).toMatch(/opened from the console/);
  });
});

/** zc-mode.js with a fake address bar and a fake game answer: which screens does a game open on */
function zcMode(o: { info: Record<string, unknown> | null; url: string; tab?: string; device?: string }) {
  const win: any = new Window({ url: "http://localhost" + o.url });
  if (o.device) win.localStorage.setItem("cbz-org", o.device);
  if (o.tab) { win.sessionStorage.setItem("cbz-org", o.tab); win.sessionStorage.setItem("cbz-tab", "1"); }
  const seen: Record<string, string> = {};
  win.XMLHttpRequest = class { status = 0; responseText = ""; open() { /* sync */ } setRequestHeader(k: string, v: string) { seen[k] = v; } send() { if (o.info) { this.status = 200; this.responseText = JSON.stringify(o.info); } else this.status = 404; } };
  new Function("window", "location", "localStorage", "sessionStorage", "XMLHttpRequest", "history", "Date", "URLSearchParams", `${src("zc-mode.js")}`)
    .call(win, win, win.location, win.localStorage, win.sessionStorage, win.XMLHttpRequest, win.history, Date, URLSearchParams);
  return { flow: win.CT_ZCFLOW as string, forced: win.CT_ZCFORCED as boolean, header: seen["x-organizer"] };
}

describe("the free game stays on the screens that know it is free", () => {
  test("a draft for up to 10 people reopens on the previous screens, also on a reload; a bigger draft follows the usual rule", () => {
    const free = zcMode({ url: "/zc.html?e=FREE-A", info: { draft: true, cap: 10 }, tab: "cbk_C" });
    expect([free.forced, free.flow]).toEqual([true, "old"]);
    const reload = zcMode({ url: "/zc.html?e=FREE-A", info: { draft: true, cap: 8 }, tab: "cbk_C" });
    expect(reload.forced).toBe(true);
    const bigger = zcMode({ url: "/zc.html?e=BIG-A", info: { draft: true, cap: 50 }, tab: "cbk_C" });
    expect(bigger.forced).toBe(false);
    const published = zcMode({ url: "/zc.html?e=FREE-B", info: { draft: false, cap: 10 }, tab: "cbk_C" });
    expect(published.forced).toBe(false);
  });

  test("the question to the game carries the tab's console key in a console tab (a game that is not published answers only its organizer), else the device's key", () => {
    expect(zcMode({ url: "/zc.html?e=FREE-A", info: { draft: true, cap: 10 }, tab: "cbk_TABKEY", device: "cbk_DEVKEY" }).header).toBe("cbk_TABKEY");
    expect(zcMode({ url: "/zc.html?e=FREE-A", info: { draft: true, cap: 10 }, device: "cbk_DEVKEY" }).header).toBe("cbk_DEVKEY");
    expect(zcMode({ url: "/zc.html?e=FREE-A", info: { draft: true, cap: 10 } }).header).toBeUndefined();
  });
});

/** the real page and the real worker, with the console's own signed notices */
async function handoffWorld() {
  const kp = await makeKeyPair();
  const { world, api, json } = newWorld({ CONSOLE_PUBKEYS: "k1:" + kp.publicB64u, PAY_VIA_CONSOLE: "0" });
  const email = "web1@acme.com", sub = await sha("email|" + email);
  let n = 0;
  const asr = (act: string, extra: Record<string, unknown> = {}) => signAssertion({ v: 1, kid: "k1", aud: "http://localhost", sub, em: email, act: act as any, jti: "wj" + ++n + "x".repeat(20), iat: Math.floor(T / 1000), exp: Math.floor(T / 1000) + 60, ...extra } as any, kp.privateKey);
  const s = await json(await api("POST", "/api/console/session", { create: true, assertion: await asr("session") }));
  return { world, api, json, key: s.organizer.key as string, asr };
}

describe("the hand-off page (signin.js)", () => {
  test("Try a free game: the link opens, the key stays in THIS tab with the tab mark, and the page goes to the free first step", async () => {
    const h = await handoffWorld();
    const ho = await h.json(await h.api("POST", "/api/console/handoff", { target: "new", free: true }, h.key));
    const qs = ho.url.slice(ho.url.indexOf("/signin.html") + "/signin.html".length);
    const page = await openPage(h.world, { url: "http://localhost/signin.html" + qs, html: "signin.html", scripts: ["signin.js"] });
    try {
      await page.waitFor(() => page.win.sessionStorage.getItem("cbz-tab") === "1", 4000).catch(() => {});
      expect(page.win.sessionStorage.getItem("cbz-tab")).toBe("1");
      expect(page.win.sessionStorage.getItem("cbz-org")).toMatch(/^cbk_/);
      expect(page.win.localStorage.getItem("cbz-org")).toBeNull(); // nothing kept on the device
      expect(src("signin.js")).toContain("/zc.html?new=1&demo=1"); // the free landing
    } finally { await page.close(); }
  });

  test("an existing game opens its own screen (e=<game>), never the account's; a draft of up to 10 people adds demo=1", () => {
    const s = src("signin.js");
    expect(s).toContain('"/zc.html?e=" + consoleEid');
    expect(s).toMatch(/i\.draft && Number\(i\.cap\) <= 10\) return page \+ "&demo=1"/);
    expect(s).toContain('sessionStorage.setItem("cbz-tab", "1")');
    expect(s).not.toMatch(/localStorage\.setItem\("cbz-org", j\.key\)/); // the console key never goes to the device
  });
});

describe("words", () => {
  test("the guide explains the two refusals a console key can meet, in plain words", () => {
    const g = src("guide.js");
    expect(g).toContain("This sign-in is for one game only");
    expect(g).toContain("This game is over: this sign-in only shows its results");
    expect(g).not.toMatch(/pause the game|resume the game/i);
  });
});
