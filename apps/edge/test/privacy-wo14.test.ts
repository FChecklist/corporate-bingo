// CORP_TAMBOLA Bingo 1.9.4, work order WO-14 (2026-12-24): privacy and retention after the owner's answers A on D-02, D-09, D-15 and D-25.
// Each test fails on 1.9.3 (master 7128c2d560) and passes on 1.9.4:
//   AUD-BNG-03 (D-02)            the per-network write allowances (kv wlim/) are deleted after 2 days like the other network-address hashes, and docs/RETENTION.md says so;
//   REG-S0424 (D-25)             a new game made without saying how people get in is an ID game; with ID-only joining no name is asked for or kept;
//   REG-S0466 (D-15)             the Terms retention table follows the owner's table: participants 24 hours, winners 365 days, no who-played record, payer and invoices as the law requires;
//   REG-S0434 / REG-S0442 (D-15) the retention promise says "auto-deleted" for a timer, and no page or text says erase;
//   REG-S0426 (D-09)             the report mail carries a link (no attachment), 3 minutes after the end, and the code no longer says the report is e-mailed as a PDF.
// No fixture here holds a real name, e-mail address or mobile number.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join as pjoin } from "node:path";
import { PLAT, T, W, call, callRaw, create, eng, j, one, organizer, publish, q, reset, restore, uid } from "./param-harness";
import { retentionSweep } from "../src/worker";
import { NEW_GAME_VERIFY } from "../src/idonly";
import { REPORT_AFTER_MS, REPORT_LINK_MS } from "../src/lifecycle";

beforeEach(() => reset());
afterEach(restore);
const ROOT = pjoin(import.meta.dir, "..", "..", "..");
const src = (rel: string) => readFileSync(pjoin(ROOT, rel), "utf8");
const DAY = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const textOf = (html: string) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("AUD-BNG-03 (D-02): the write allowances per network are not kept for ever", () => {
  test("the daily sweep deletes wlim/ keys older than 2 days and keeps today's and yesterday's", async () => {
    const put = (k: string) => W.raw.prepare("INSERT INTO kv(k,v) VALUES(?,?)").run(k, "5");
    const old = `wlim/claims/${day(T - 3 * DAY)}/0123456789abcdef`, older = `wlim/funnel/${day(T - 40 * DAY)}/fedcba9876543210`;
    const today = `wlim/vote/${day(T)}/0123456789abcdef`, yesterday = `wlim/over/${day(T - DAY)}/0123456789abcdef`;
    for (const k of [old, older, today, yesterday]) put(k);
    put("unrelated/key");
    await retentionSweep(W.env as any, T);
    expect(q("SELECT k FROM kv WHERE k LIKE 'wlim/%' ORDER BY k").map((r) => r.k)).toEqual([yesterday, today].sort());
    expect(one("SELECT v FROM kv WHERE k='unrelated/key'").v).toBe("5");
  });
  test("docs/RETENTION.md lists wlim/ with the other network-address hashes (2 days)", () => {
    const row = src("docs/RETENTION.md").split("\n").find((l) => l.startsWith("| Network-address hashes")) ?? "";
    for (const k of ["start/", "linkfail/", "plim/", "dlim/", "jlim/", "jbm/", "wlim/"]) expect([k, row.includes(k)]).toEqual([k, true]);
    expect(row).toContain("| 2 days |");
  });
});

describe("REG-S0424 (D-25): joining by the ID only", () => {
  test("a game created through the API without `verify` is an ID game (stored and shown)", async () => {
    expect(NEW_GAME_VERIFY).toBe("id");
    const id = uid("WOV");
    expect((await callRaw("POST", "/api/z", eng(id), PLAT)).status).toBe(200); // the real handler, no test wrapper
    expect(JSON.parse(one("SELECT config FROM engagement WHERE id=?", id).config || "{}").verify).toBe("id");
    expect((await j(await call("GET", `/api/z/${id}/summary`, undefined, PLAT))).verify).toBe("id");
  });
  test("an organizer can still choose the mobile number, and a game stored without `verify` keeps its old meaning", async () => {
    const id = uid("WOM");
    expect((await callRaw("POST", "/api/z", eng(id, { verify: "mobile" }), PLAT)).status).toBe(200);
    expect(JSON.parse(one("SELECT config FROM engagement WHERE id=?", id).config || "{}").verify).toBeUndefined();
    expect((await j(await call("GET", `/api/z/${id}/summary`, undefined, PLAT))).verify ?? "mobile").toBe("mobile");
  });
  test("with ID-only joining an unlisted ID asks to join without a name, and a name sent anyway is not kept", async () => {
    reset({ ID_ONLY: "1" } as any);
    const o = await organizer();
    const id = uid("WOI");
    expect((await create(o.key, id)).status).toBe(200);
    expect((await publish(o.key, id)).status).toBe(200);
    const devA = "1".repeat(32), devB = "2".repeat(32);
    const r = await call("POST", `/api/z/${id}/join`, { empId: "E7001", location: "Office", device: devA });
    expect(r.status).toBe(403); expect((await j(r)).waiting).toBe(true); // it waits for the organizer; before 1.9.4 it was 400 "Please type your name."
    expect((await call("POST", `/api/z/${id}/join`, { empId: "E7002", location: "Office", name: "Sent Anyway", device: devB })).status).toBe(403);
    const list = await j(await call("GET", `/api/z/${id}/waiting`, undefined, o.h));
    expect(list.waiting.map((w: any) => w.empId).sort()).toEqual(["E7001", "E7002"]);
    for (const w of list.waiting) expect([w.empId, w.name || ""]).toEqual([w.empId, ""]);
  });
  // 2 Jan 2027: since the 28 Dec rule (owner28.ts) a new game asks an UNLISTED ID for a name and a location; the box appears only after the server asks.
  test("the ID-only join screen shows a name box only when the server asks for one, and says no name is needed otherwise", () => {
    const z = src("apps/web/public/z.js");
    const a = z.indexOf("if (INFO.idOnly && !personal) return"), b = z.indexOf("const needPhone", a);
    expect(a > 0 && b > a).toBe(true);
    const form = z.slice(a, b);
    expect(form.split('id="nm"').length).toBe(2);
    expect(form).toContain('J.askName ? `<label for="nm">');
    expect(form).toContain("No name, mobile number or e-mail address is needed.");
  });
});

describe("REG-S0466 (D-15): the retention table is the owner's table", () => {
  const t = src("apps/web/public/terms.html");
  const table = t.slice(t.indexOf('<table class="retention">'), t.indexOf("</table>", t.indexOf('<table class="retention">')));
  const rows = [...table.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1], m[2], m[3]]);
  test("participants 24 hours; winners 365 days, no who-played record; payer and invoices as the law requires; all by timer are auto-deleted", () => {
    expect(rows).toContainEqual(["Participant data, codes, invitation records and requests", "Within 24 hours after the game ends", "Auto-deleted"]);
    expect(rows).toContainEqual(["The winners' record: who won which prize place", "365 days", "Auto-deleted"]);
    expect(rows.some((r) => /who-played/i.test(r[0]!))).toBe(false); // Bingo keeps no who-played record (lifecycle.ts)
    expect(rows).toContainEqual(["Payer details and invoices", "As the law requires", "Billing records are kept as the law requires."]);
    expect(rows.some((r) => r[0] === "Billing records")).toBe(false); // the old "Kept / For audit and tax" row is gone
  });
  test("a report held after a bounce is held at most 96 hours (the table says 72)", () => {
    const r = rows.find((x) => x[0] === "A game report held after a bounce");
    expect(r?.[1]).toBe("Until delivered, or after the last try at 72 hours");
  });
});

describe("REG-S0434 / REG-S0442 (D-15): a timer's deletion says auto-deleted, and nothing says erase", () => {
  test("the retention promises a person reads say auto-deleted", () => {
    expect(textOf(src("apps/web/public/terms.html"))).toContain("Information about participants is auto-deleted within 24 hours after the game, except the details of winners, which are kept 365 days.");
    expect(textOf(src("apps/web/public/guide.html"))).toContain("Names and numbers are auto-deleted within 24 hours after the game.");
    const z = src("apps/web/public/z.js");
    expect(z).not.toContain("What is typed here is deleted within 24 hours"); expect(z).toContain("What is typed here is auto-deleted within 24 hours after the game, except that a winner's details are kept 365 days");
    expect(src("apps/web/public/zc.js")).not.toContain("The list and all IDs are deleted within 24 hours");
    expect(src("apps/web/public/guide.js")).not.toMatch(/numbers are deleted within 24 hours/);
    expect(src("apps/edge/src/worker.ts")).toContain("personal data is auto-deleted within 24 hours of a game ending");
    for (const f of ["apps/edge/src/lifecycle.ts", "apps/edge/src/cancel.ts"]) expect([f, /permanently deleted|names and mobile numbers are deleted within/.test(src(f))]).toEqual([f, false]);
  });
  test("no static page and no llms.txt says erase, erased, erasing or erasure", () => {
    const PUB = pjoin(ROOT, "apps/web/public");
    const files = readdirSync(PUB).filter((f) => f.endsWith(".html")).concat(["llms.txt"]);
    expect(files.length).toBeGreaterThan(35);
    const bad = files.filter((f) => /\b[Ee]ras(e|ed|es|ing|ure)\b/.test(textOf(readFileSync(pjoin(PUB, f), "utf8"))));
    expect(bad).toEqual([]);
  });
});

describe("REG-S0426 (D-09): the report mail keeps the link", () => {
  test("the mail goes 3 minutes after the end with a link and no attachment; the link works 19 hours after the end", () => {
    expect(REPORT_AFTER_MS).toBe(3 * 60_000);
    expect(REPORT_LINK_MS).toBe(19 * 3_600_000);
    const l = src("apps/edge/src/lifecycle.ts");
    expect(l).not.toMatch(/e-mailed as PDF/);
    expect(l).toMatch(/sendReportMail\(env, email, `Your Corporate Bingo game report \$\{eid\}[^\n]*bodyFor\(eid, base, link\), \[\]\)/); // [] = no attachment
  });
});
