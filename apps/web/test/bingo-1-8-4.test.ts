// 1.8.4 (6 Dec 2026, owner rule): prices in rupees for India and US$ for the rest of the world (IP cookie cb-ipcur), an INR/US$ switch
// remembered in localStorage cb-cur, the one price list (TB.PACKS, all 8 sizes), "US$" never "USD", no tax line with US$, the console
// pay link carries the currency, MANIFEST says 1.8.4.
// FALSIFIED BY: a figure that differs from TB.PACKS; "USD" shown on a page; a GST/tax line beside a US$ price; the switch not remembered;
// a console pay link without currency=; MANIFEST still naming an older Bingo version.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";

const PUB = join(import.meta.dir, "../public");
const rd = (f: string) => readFileSync(join(PUB, f), "utf8");
const OWNER_TABLE = [[100, 2399, 34], [250, 3499, 51], [500, 4699, 67], [750, 5899, 84], [1000, 7099, 101], [2500, 11799, 169], [5000, 17699, 253], [10000, 29499, 421]];

/** Runs common.js on /pricing in a fresh window with the given cookie and stored choice; returns the window. */
function pricing(cookie: string, stored: string | null): any {
  const win: any = new Window({ url: "https://bingo.test/pricing" });
  const html = rd("pricing.html"); win.document.write(html.slice(html.indexOf("<body"), html.lastIndexOf("<script")));
  if (cookie) win.document.cookie = cookie;
  if (stored) win.localStorage.setItem("cb-cur", stored);
  win.TB = undefined;
  new Function("window", "document", "localStorage", "navigator", "location", rd("common.js"))(win, win.document, win.localStorage, win.navigator, win.location);
  return win;
}
const cells = (win: any) => [...win.document.querySelectorAll("[data-cup]")].map((td: any) => [Number(td.getAttribute("data-cup")), td.textContent]);
const shown = (win: any) => win.document.querySelector("main").textContent as string;

describe("the price pages show the IP-picked currency", () => {
  test("cookie USD -> US$ for all 8 sizes, equal to the owner's table; INR -> rupees; no cookie -> rupees", () => {
    const us = pricing("cb-ipcur=USD", null);
    expect(us.TB.PACKS).toEqual(OWNER_TABLE);
    expect(cells(us)).toEqual(OWNER_TABLE.map(([n, , usd]) => [n, "US$ " + usd]));
    const ind = pricing("cb-ipcur=INR", null);
    expect(cells(ind)).toEqual(OWNER_TABLE.map(([n, inr]) => [n, "₹" + inr!.toLocaleString("en-IN")]));
    const none = pricing("", null);
    expect(none.TB.currency()).toBe("INR");
    expect(cells(none)).toEqual(cells(ind));
    for (const w of [us, ind, none]) w.close();
  });
  test("US$ is written US$, never USD, and no GST line is shown with US$", () => {
    const us = pricing("cb-ipcur=USD", null);
    const t = shown(us);
    expect(t).not.toMatch(/\bUSD\b/);
    expect(t).not.toMatch(/\bGST\b/);
    expect(t).toContain("US$ 34"); expect(t).toContain("US$ 421");
    us.close();
  });
  test("the switch is remembered and wins over the IP, also on the next page", () => {
    const a = pricing("cb-ipcur=INR", null);
    const btn = a.document.querySelector('[data-cup-c="USD"]'); expect(btn).not.toBeNull();
    btn.click();
    expect(a.localStorage.getItem("cb-cur")).toBe("USD");
    expect(cells(a)[0]).toEqual([100, "US$ 34"]);
    const kept = a.localStorage.getItem("cb-cur"); a.close();
    const b = pricing("cb-ipcur=INR", kept); // the next page load, same browser
    expect(b.TB.currency()).toBe("USD"); expect(cells(b)[7]).toEqual([10000, "US$ 421"]);
    b.document.querySelector('[data-cup-c="INR"]').click();
    expect(b.localStorage.getItem("cb-cur")).toBe("INR"); expect(cells(b)[0]).toEqual([100, "₹2,399"]);
    b.close();
  });
  test("home uses the same choice: site.js starts from TB.currency() and stores the switch with TB.setCurrency", () => {
    const s = rd("site.js");
    expect(s).toContain("const S = { cur: TB.currency(), pack: 1000 };");
    expect(s).toContain("S.cur = TB.setCurrency(c.dataset.c);");
    expect(s).not.toContain("TB.guessCurrency()");
  });
});

describe("the pay button goes to the console with the chosen currency", () => {
  test("TB.consolePayUrl adds currency=INR or currency=USD", () => {
    const w = pricing("cb-ipcur=USD", null);
    expect(w.TB.consolePayUrl("https://console.corporatetambola.com/?from=bingo", "USD")).toBe("https://console.corporatetambola.com/?from=bingo&currency=USD");
    expect(w.TB.consolePayUrl("https://console.corporatetambola.com/", "INR")).toBe("https://console.corporatetambola.com/?currency=INR");
    expect(w.TB.consolePayUrl("https://console.corporatetambola.com/", undefined)).toBe("https://console.corporatetambola.com/?currency=USD");
    w.close();
  });
  test("home order sheet and /pay build their console link through it", () => {
    expect(rd("site.js")).toContain('href="${TB.consolePayUrl(CONSOLE_PAY, S.cur)}">Open the console</a>');
    expect(rd("pay.js")).toContain('esc(TB.consolePayUrl(CONSOLE_PAY + "?game=bingo&eid=" + encodeURIComponent(eid), TB.currency()))');
  });
  test("the organizer console's Pay link carries the stored choice, else the IP pick, else INR", () => {
    const z = rd("zc.js");
    const body = z.slice(z.indexOf("const CONSOLE_PAY_URL"), z.indexOf("function payLinkBlock"));
    const run = (stored: string | null, cookie: string) => new Function("localStorage", "document", body + "; return payHref('G-1');")({ getItem: () => stored }, { cookie });
    expect(run(null, "cb-ipcur=USD")).toBe("https://console.corporatetambola.com/?game=bingo&eid=G-1&currency=USD");
    expect(run("INR", "cb-ipcur=USD")).toBe("https://console.corporatetambola.com/?game=bingo&eid=G-1&currency=INR");
    expect(run(null, "")).toBe("https://console.corporatetambola.com/?game=bingo&eid=G-1&currency=INR");
  });
  test("the console size list shows US$ figures from the table in US$, rupees otherwise, never USD", () => {
    const z = rd("pack/zc-flow.js");
    const body = z.slice(z.indexOf("const FALLBACK_PACKS"), z.indexOf("/** What the system saves for a card"));
    const run = (cookie: string) => new Function("localStorage", "document", body + "; return packChoices(null).map((k) => k.label);")({ getItem: () => null }, { cookie });
    expect(run("cb-ipcur=USD")).toEqual(["Up to 100 participants · US$34", "Up to 250 participants · US$51", "Up to 500 participants · US$67", "Up to 1000 participants · US$101"]);
    expect(run("")).toEqual(["Up to 100 participants · ₹2,399", "Up to 250 participants · ₹3,499", "Up to 500 participants · ₹4,699", "Up to 1000 participants · ₹7,099"]);
    for (const [n, inr, usd] of OWNER_TABLE) { const m = new RegExp(`upTo: ${n}, inr: (\\d+), usd: (\\d+)`).exec(body); if (m) expect([n, +m[1]!, +m[2]!]).toEqual([n, inr, usd]); }
  });
});

describe("audit 1.8.3 L1: the pack manifest names this version", () => {
  test("MANIFEST.json says Bingo 1.8.4 and no longer names 1.8.2 as the current files", () => {
    const m = JSON.parse(rd("pack/MANIFEST.json"));
    expect(m.localChanges).toContain("These hashes are the files in this folder (Bingo 1.8.4)");
    expect(m.localChanges).not.toContain("(Bingo 1.8.2)");
    expect(JSON.parse(readFileSync(join(import.meta.dir, "../../../version.json"), "utf8")).version).toMatch(/^1\.(8|9)\.\d+$/); // 1.8.5: the manifest still names the 1.8.4 files; 1.9.0 adds zc-flow-quick.js outside the pack, so the pack files are still the 1.8.4 ones
  });
});
