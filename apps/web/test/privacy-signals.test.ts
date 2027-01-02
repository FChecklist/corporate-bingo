// Project CORP_TAMBOLA, Change CHG-CORP_TAMBOLA-20261229-S4GPC, 29 Dec 2026.
// Purpose: with Global Privacy Control or Do Not Track, the page measurements are neither sent by the browser nor stored by the server.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { onRequest } from "../../../pages/functions/api/telemetry";

const src = readFileSync(join(import.meta.dir, "../public/rum.js"), "utf8");

/** Runs rum.js with a pretend browser, then leaves the page; returns what was sent. */
function run(nav: Record<string, unknown>, win: Record<string, unknown> = {}): string[] {
  const sent: string[] = [], on: Record<string, (() => void)[]> = {};
  const window: any = { PerformanceObserver: class { observe() {} }, ...win };
  const navigator = { sendBeacon: (u: string) => { sent.push(u); return true; }, ...nav };
  const document = { referrer: "", visibilityState: "hidden", readyState: "loading", body: null };
  const add = (n: string, f: () => void) => { (on[n] ||= []).push(f); };
  const localStorage = { getItem: (): string | null => "ok" };
  new Function("localStorage", "window", "navigator", "document", "location", "addEventListener", "PerformanceObserver", "performance", "innerWidth", "setTimeout", "Blob", src)(
    localStorage, window, navigator, document, { pathname: "/", origin: "http://localhost" }, add, window.PerformanceObserver,
    { getEntriesByType: () => [], getEntriesByName: () => [], now: () => 0 }, 400, () => 0, Blob);
  for (const f of on.pagehide ?? []) f();
  return sent;
}

/** A database that only counts what it is asked to do. */
function db() {
  const calls: string[] = [];
  const st = (q: string) => ({ bind: () => st(q), first: async () => ({ c: 0 }), run: async () => ({}), q });
  return { calls, prepare: (q: string) => { calls.push(q); return st(q); }, batch: async () => [] };
}
async function post(headers: Record<string, string>) {
  const DB = db();
  const res = await onRequest({ request: new Request("http://localhost/api/telemetry", { method: "POST", headers, body: JSON.stringify({ e: [{ k: "pv", p: "/", d: "|mobile" }] }) }), env: { DB } });
  return { status: res.status, writes: DB.calls.filter((q) => q.startsWith("INSERT")).length, calls: DB.calls.length };
}

describe("privacy signals and page measurements", () => {
  test("without a signal the page view is sent", () => { expect(run({})).toEqual(["/api/telemetry"]); });
  test("with a signal the browser sends nothing", () => {
    expect(run({ globalPrivacyControl: true })).toEqual([]);
    expect(run({ doNotTrack: "1" })).toEqual([]);
    expect(run({}, { doNotTrack: "1" })).toEqual([]);
  });
  test("the server stores nothing when the request carries a signal", async () => {
    expect((await post({})).writes).toBe(1);
    for (const h of [{ "sec-gpc": "1" }, { dnt: "1" }] as Record<string, string>[]) expect(await post(h)).toEqual({ status: 204, writes: 0, calls: 0 });
  });
});
