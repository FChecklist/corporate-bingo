// Project CORP_TAMBOLA. Date 2026-12-30. Purpose: the optional human check, off and on.
// The keys are Cloudflare's published test keys; the verify service is stubbed, so no network is needed.
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { humanCheckKey, humanCheckPassed } from "../src/human-check";

const on = { TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/** runs web/public/human.js against a stand-in page; `key` is what the server offers */
function page(key: string, box?: (callback: (t: string) => void) => void) {
  const added: unknown[] = [];
  const el = () => ({ style: {}, remove() {}, appendChild() {} });
  const win: any = { turnstile: box ? { render: (_n: unknown, o: any) => { box(o.callback); return "w1"; }, remove() {} } : undefined };
  const doc = { getElementById: () => null, createElement: el, head: { appendChild: (s: unknown) => added.push(s) }, body: { appendChild() {} } };
  const fakeFetch = async () => new Response(JSON.stringify({ turnstileSiteKey: key }));
  new Function("window", "document", "fetch", read("../../web/public/human.js"))(win, doc, fakeFetch);
  return { add: win.CTHuman.add as (m: string, p: string, b: unknown) => Promise<any>, added };
}

describe("off", () => {
  test("no settings, or only one of them: every request carries on", async () => {
    for (const env of [{}, { TURNSTILE_SITE_KEY: on.TURNSTILE_SITE_KEY }, { TURNSTILE_SECRET: on.TURNSTILE_SECRET }]) {
      expect(humanCheckKey(env)).toBe("");
      expect(await humanCheckPassed(env, undefined, null)).toBe(true);
    }
  });
  test("the page sends the request unchanged and loads nothing", async () => {
    const p = page("");
    expect(await p.add("POST", "/api/auth/email", { email: "x" })).toEqual({ email: "x" });
    expect(p.added).toEqual([]);
  });
});

describe("on", () => {
  test("a missing, refused or unverifiable token is a no; a passed one is a yes", async () => {
    expect(await humanCheckPassed(on, undefined, null)).toBe(false);
    globalThis.fetch = (async () => new Response(JSON.stringify({ success: false }))) as unknown as typeof fetch;
    expect(await humanCheckPassed(on, "bad", null)).toBe(false);
    globalThis.fetch = (async () => new Response(JSON.stringify({ success: true }))) as unknown as typeof fetch;
    expect(await humanCheckPassed(on, "good", "1.1.1.1")).toBe(true);
    globalThis.fetch = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await humanCheckPassed(on, "good", null)).toBe(false);
  });
  test("the page adds the token to the guarded requests only, however late the box answers", async () => {
    const p = page(on.TURNSTILE_SITE_KEY, (cb) => setTimeout(() => cb("tok"), 30));
    for (const path of ["/api/start", "/api/auth/email", "/api/partner/enroll", "/api/partner/signin"])
      expect(await p.add("POST", path, { a: 1 })).toEqual({ a: 1, turnstileToken: "tok" });
    expect(await p.add("POST", "/api/z/join", { a: 1 })).toEqual({ a: 1 });
  });
  test("every guarded route asks the server check, and every page that calls one loads the box", () => {
    const worker = read("../src/worker.ts"), partners = read("../src/partners.ts");
    expect(worker.split("humanCheckPassed(env").length - 1).toBe(2);
    expect(partners.split("humanCheckPassed(env").length - 1).toBe(2);
  });
});
