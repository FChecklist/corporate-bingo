// WO-23 (audit of PR 48): this game has no route that spends the credit it holds and no checkout of its own, so no mail, page, AI text or generator may offer either.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { W, T, reset, restore } from "./param-harness";
import { legacyPayGate, oldPayLinkRedirect } from "../src/console-pay";

const ROOT = join(import.meta.dir, "../../..");
const walk = (d: string): string[] => readdirSync(join(ROOT, d)).flatMap((n) => {
  const p = `${d}/${n}`;
  if (["node_modules", "vendor", "test", "sim2", "fonts", "img", "public-build"].includes(n)) return [];
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.(ts|js|mjs|py|html|txt|json)$/.test(n) && n !== "releases.json" ? [p] : [];
});
const FILES = [...walk("apps/edge/src"), ...walk("apps/web/public"), ...walk("apps/web/tools"), ...walk("tools"), ...walk("pages/functions")];
/** whole-line comments are notes for developers, never shown to anyone */
const shown = (f: string) => readFileSync(join(ROOT, f), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*|#)/.test(l)).join("\n");

const SPEND = /use it for your next game|for (the organizer's|your|the buyer(&rsquo;|')s) next game|stays as credit for a new game|yours for a new game|use (your|my) credit|covered by your credit|credit is offered first|credit from [^.]{0,40}(pays first|can pay|is counted)|pays for the next game|use the credit for another game/i;
const CHECKOUT = /copy payment link|payment link works|works for 7 days or until|pay link arrive|give the pay link|you give the pay link|they pay on the payment page|pays on the payment page|`\/api\/z\/\$\{[^}]+\}\/paylink`|paylink\.html\?t=/i;

describe("no promise to spend held credit, no offer of the removed checkout", () => {
  test("the scan sees the sources", () => { expect(FILES.length).toBeGreaterThan(80); });
  test("every mail, page, AI text and generator", () => {
    const bad = FILES.flatMap((f) => { const s = shown(f); return [SPEND.exec(s)?.[0], CHECKOUT.exec(s)?.[0]].filter(Boolean).map((hit) => `${relative(ROOT, join(ROOT, f))}: ${hit}`); });
    expect(bad).toEqual([]);
  });
  test("the approved sentence is the same on the server and on the console page", () => {
    const HELD = "This credit cannot be used to pay for another game here. To ask about an unused credit, write to hello@corporatetambola.com.";
    for (const f of ["apps/edge/src/console-words.ts", "apps/web/public/zc.js"]) expect([f, shown(f).includes(HELD)]).toEqual([f, true]);
  });
});

describe("an e-mailed /paylink.html?t= link", () => {
  const TOKEN = "b".repeat(48);
  const req = (p: string) => new Request("https://bingo.test" + p);
  test("reaches its own game in the console; an unknown one is left to the ordinary gate", async () => {
    reset();
    try {
      const env = W.env as any; env.CONSOLE_ORIGIN = "https://console.test";
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS paylink (hash TEXT PRIMARY KEY, eid TEXT NOT NULL, org TEXT NOT NULL, created_ms INTEGER NOT NULL, exp_ms INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, created_by TEXT)").run();
      const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("paylink|" + TOKEN));
      const hash = Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, "0")).join("");
      await env.DB.prepare("INSERT INTO paylink(hash,eid,org,created_ms,exp_ms) VALUES(?,?,?,?,?)").bind(hash, "GAME-9", "o1", T, T).run();
      for (const p of ["/paylink.html?t=", "/paylink?t="]) {
        const r = await oldPayLinkRedirect(req(p + TOKEN), env);
        expect([r?.status, r?.headers.get("location")]).toEqual([302, "https://console.test/?game=bingo&eid=GAME-9"]);
      }
      expect(await oldPayLinkRedirect(req("/paylink.html?t=" + "c".repeat(48)), env)).toBeNull();
      expect(await oldPayLinkRedirect(req("/pay.html?t=" + TOKEN), env)).toBeNull();
    } finally { restore(); }
  });
});
