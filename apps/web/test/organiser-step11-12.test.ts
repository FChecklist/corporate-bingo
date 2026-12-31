// New-work plan steps 11 and 12: the organiser page with ALL its own scripts loaded together (the order of zc.html), against the real Worker code.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { newWorld, openPage, roundAt, T, type Page } from "./harness";

setDefaultTimeout(90_000);
const NOT_IN_A_TEST = /^(pwa|guide|blackbox|rum|autoupdate|v2|trynew|keep|lang\/ui|lang\/hi)\.js/;
const SCRIPTS = [...readFileSync(join(import.meta.dir, "../public/zc.html"), "utf8").matchAll(/<script[^>]*src="\/([^"?]+)/g)].map((m) => m[1]!).filter((f) => !NOT_IN_A_TEST.test(f));
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 10000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await wait(40); expect(f()).toBe(true); };

async function game(eid: string) {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
  expect((await w.api("POST", "/api/z", { id: eid, name: "Office party", startRound: roundAt(T) + 1200, callSeconds: 12, cap: 10, verify: "id" }, s.token)).status).toBe(200);
  return { w, token: s.token as string };
}
async function page(x: Awaited<ReturnType<typeof game>>, eid: string, flow: "old" | "new") {
  const sent: { url: string; method: string; body: any }[] = [];
  const p = await openPage(x.w.world as any, {
    url: `http://localhost/zc.html?flow=${flow}&e=${eid}`, html: "zc.html", scripts: SCRIPTS, session: { "cbz-org": x.token },
    afterLoad: (win: any, f: string) => {
      if (f !== "keep.js") return;
      const real = win.fetch;
      win.confirm = () => true;
      win.fetch = async (u: any, i: any) => {
        if (String(u).includes("/cdn-cgi/")) return new Response("", { status: 404 });
        if (i?.body) sent.push({ url: String(u), method: String(i.method || "GET"), body: JSON.parse(String(i.body)) });
        return real(u, i);
      };
    },
  });
  open.push(p);
  const d = p.win.document;
  const type = (id: string, v: string) => { const el = d.getElementById(id) as any; el.value = v; el.dispatchEvent(new p.win.Event("input", { bubbles: true })); };
  return { p, d, sent, type };
}
type C = Awaited<ReturnType<typeof page>>;
const openStep = (c: C, n: number) => c.p.click(`.zc-dot[data-open="${n}"]`);
/** every mobile box on the screen has its country list (a row that fixes a pasted list, and boxes that also take a ticket or card number, are left out on purpose) */
const bare = (c: C) => [...c.d.querySelectorAll('input[type="tel"], input[inputmode="tel"]')].filter((i: any) => !/^(fixin|unb|pdph)/.test(i.id) && !i.previousElementSibling?.hasAttribute?.("data-phonecc")).map((i: any) => i.id);

async function openPublish(c: C) {
  await until(() => !!c.d.querySelector('.zc-dot[data-open="7"]'));
  openStep(c, 7);
  c.p.click("#publishopen");
  if (c.d.getElementById("pubanyway")) c.p.click("#pubanyway");
  await until(() => !!c.d.getElementById("pubPhone"));
}

describe("previous organiser screens", () => {
  test("publish sends the mobile number with its country code, and every mobile box has the list", async () => {
    const x = await game("ES11A");
    const c = await page(x, "ES11A", "old");
    await openPublish(c);
    await wait(100);
    expect(c.d.getElementById("pubPhone").previousElementSibling.value).toBe("IN");
    expect(c.p.text()).toContain("required to publish");
    c.type("pubEmail", "boss@acme.com");
    c.type("pubPhone", "98765 43210");
    await until(() => !(c.d.getElementById("pubgo") as any).disabled);
    c.p.click("#pubgo");
    await until(() => c.sent.some((s) => s.url.endsWith("/publish")));
    expect(c.sent.find((s) => s.url.endsWith("/publish"))!.body.phone).toBe("+91 98765 43210");
    await until(() => /Published/.test(c.p.text()));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const dot = c.d.querySelector(`.zc-dot[data-open="${n}"]`) as any;
      if (!dot) continue;
      dot.click();
      await wait(150);
      expect(bare(c)).toEqual([]);
    }
    expect(c.p.errors).toEqual([]);
  });

  test("a new Co-host's number goes with its country code", async () => {
    const x = await game("ES11B");
    const c = await page(x, "ES11B", "old");
    await until(() => !!c.d.querySelector('.zc-dot[data-open="5"]'));
    openStep(c, 5);
    await until(() => !!c.d.getElementById("cohostphone"));
    await wait(100);
    c.type("cohostlabel", "Asha");
    c.type("cohostphone", "98765 43211");
    c.p.click("#cohostadd");
    await until(() => c.sent.some((s) => /cohost/.test(s.url)));
    expect(c.sent.find((s) => /cohost/.test(s.url))!.body.phone).toBe("+91 98765 43211");
    expect(c.p.errors).toEqual([]);
  });

  test("a number that is too short is still refused", async () => {
    const x = await game("ES11C");
    const c = await page(x, "ES11C", "old");
    await openPublish(c);
    await wait(100);
    c.type("pubEmail", "boss@acme.com");
    c.type("pubPhone", "12345678");
    await until(() => !(c.d.getElementById("pubgo") as any).disabled);
    c.p.click("#pubgo");
    await until(() => c.sent.some((s) => s.url.endsWith("/publish")));
    await wait(500);
    expect(c.p.text()).not.toContain("Published, payment pending");
    expect((x.w.world.raw.query("SELECT COUNT(*) AS n FROM kv WHERE k LIKE 'pub:%ES11C%'").get() as any).n).toBe(0);
  });

  test("a sign-in that ends while the page is open is said plainly, with one button", async () => {
    const x = await game("ES12A");
    const c = await page(x, "ES12A", "old");
    await openPublish(c);
    c.type("pubEmail", "boss@acme.com");
    c.type("pubPhone", "98765 43210");
    await until(() => !(c.d.getElementById("pubgo") as any).disabled);
    expect((await x.w.api("POST", "/api/signout", undefined, x.token)).status).toBe(200);
    c.p.click("#pubgo");
    await until(() => !!c.d.getElementById("org-signin-again"));
    expect(c.d.getElementById("org-signin").textContent).toContain("Your sign-in has run out");
    expect(c.d.body.textContent).not.toContain("Not allowed.");
  });
});

describe("new organiser screens", () => {
  async function atStep5(c: C) {
    await until(() => !!(c.p.win as any).ZFLOW && !!c.d.getElementById("zf-sec1"));
    const F = (c.p.win as any).ZFLOW, s = F.state;
    for (const n of [1, 2, 3, 4]) s.done[n] = true;
    s.open = 5; s.view = "steps"; F.draw();
    await until(() => !!c.d.getElementById("zf-pphone"));
    await wait(100);
  }
  test("publish sends the mobile number with its country code", async () => {
    const x = await game("ES11D");
    const c = await page(x, "ES11D", "new");
    await atStep5(c);
    expect(bare(c)).toEqual([]);
    c.type("zf-pemail", "boss@acme.com");
    c.type("zf-pphone", "98765 43210");
    await until(() => !(c.d.getElementById("zf-publish") as any).disabled);
    c.p.click("#zf-publish");
    await until(() => c.sent.some((s) => s.url.endsWith("/publish")));
    expect(c.sent.find((s) => s.url.endsWith("/publish"))!.body.phone).toBe("+91 98765 43210");
    expect(c.p.errors).toEqual([]);
  });
  test("an ended sign-in is said plainly", async () => {
    const x = await game("ES12B");
    const c = await page(x, "ES12B", "new");
    await atStep5(c);
    c.type("zf-pemail", "boss@acme.com");
    c.type("zf-pphone", "98765 43210");
    await until(() => !(c.d.getElementById("zf-publish") as any).disabled);
    expect((await x.w.api("POST", "/api/signout", undefined, x.token)).status).toBe(200);
    c.p.click("#zf-publish");
    await until(() => !!c.d.getElementById("org-signin-again"));
    expect(c.d.body.textContent).not.toContain("Not allowed.");
  });
});
