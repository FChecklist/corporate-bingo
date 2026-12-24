// CORP_TAMBOLA / Bingo 1.9.6, WO-14b, 2026-12-24, point REG-S0396.
// The owner rule: the game report has NO row for any individual participant. These tests feed the report layout data that still carries names and
// mobile numbers (as an older stored copy could) and check that none of them is printed: not in a list, not in the invite tree, not with a winner.
// They also check the report says "auto-deleted" where it states a timer, and that the e-mail text no longer promises every participant's name and number.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layoutPeoplePart, layoutReport, treeLines, type ReportData } from "../src/report-layout";

const ROOT = join(import.meta.dir, "../../..");
const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const NAMES = ["Alpha Person", "Beta Person", "Gamma Person"];
const NUMBERS = ["+10000000001", "+10000000002", "+10000000003"];
const people = NAMES.map((name, i) => ({ seat: i + 1, name, phone: NUMBERS[i], joinedMs: 1_799_990_000_000, late: false, role: i === 0 ? "organizer" : null, invitedBy: i === 2 ? 2 : null, onRoster: false, joined: true, via: "Organizer" }));
const winner = (i: number) => ({ seat: i + 1, name: NAMES[i], phone: NUMBERS[i], role: null, callNo: 5, atMs: 1_799_990_500_000, verified: true, given: null, changedFrom: `joined as ${NAMES[i]}, ${NUMBERS[i]}` });
const base = (extra: Partial<ReportData> = {}): ReportData => ({
  engagementId: "ROWS-1", organizerEmail: "organizer@example.test", sentAtMs: 1_800_000_000_000, scheduledMs: 1_799_990_000_000, firstNumberMs: 1_799_990_100_000, endMs: 1_799_995_000_000, endReason: "All numbers were called.", wasHeld: false,
  rounds: 1, callSeconds: 9, ticketsPerPerson: 1, cap: 100, inviteOnly: false, numbersCalled: 75, people: people as any,
  prizes: [{ round: 1, label: "Blackout", text: "Blackout", winners: [winner(1)] }, { round: 1, label: "Line", text: "Line", winners: [winner(2)] }] as any,
  lucky: [{ title: "Lucky", winners: [winner(0)] }] as any, timeline: [], breaks: [], personalDeleteAtMs: 1_800_050_000_000, fullDeleteAtMs: 1_830_000_000_000, ...extra,
});
const noPersonalDetails = (t: string) => { for (const s of [...NAMES, ...NUMBERS, "00000 00001", "joined as"]) expect([s, t.includes(s)]).toEqual([s, false]); };

describe("REG-S0396: the report has no row for any individual participant", () => {
  test("the one-file report prints no participant's name or mobile number, and has no list of everyone", () => {
    const t = text(layoutReport(base()));
    noPersonalDetails(t);
    expect(t).not.toMatch(/Everyone, with name and mobile number/);
    expect(t).not.toContain("(Mobile)");
    expect(t).not.toContain("(Name)");
    expect(t).toContain("Who invited whom");
    expect(t).toContain("Prizes and winners");
    expect(t).toContain("Statistics");
  });
  test("a big game's summary and its people parts print no name or mobile number either", () => {
    noPersonalDetails(text(layoutReport(base({ people: [], omitPeople: true, totalPeople: 3000 }))));
    const part = text(layoutPeoplePart(base(), people as any, 1, 2));
    noPersonalDetails(part);
    expect(part).not.toMatch(/Everyone, with name and mobile number/);
    expect(part).toContain("Who invited whom");
  });
  test("the invite tree keeps its shape by card seat only", () => {
    const lines = treeLines(people as any);
    expect(lines[0]).toBe("[Organizer]");
    expect(lines.some((l) => /^ {4}\+- seat 1 {2}\[organizer\]/.test(l))).toBe(true);
    expect(lines.some((l) => /^ {8}\+- seat 3/.test(l))).toBe(true);
    noPersonalDetails(lines.join("\n"));
  });
  test("where the report states a timer it says auto-deleted, never permanently deleted", () => {
    const t = text(layoutReport(base()));
    expect(t).not.toMatch(/permanently deleted/);
    expect(t).toContain("auto-deleted from the system within 24 hours");
    expect(t).toContain("When your data is auto-deleted");
  });
  test("the report e-mail no longer promises every participant's name and mobile number, and the report page says auto-deleted", () => {
    const lc = readFileSync(join(ROOT, "apps/edge/src/lifecycle.ts"), "utf8");
    expect(lc).not.toMatch(/name and mobile number of every participant/);
    expect(lc).not.toMatch(/whether they changed anything/);
    expect(lc).not.toMatch(/openPii/);
    expect(readFileSync(join(ROOT, "apps/web/public/report.js"), "utf8")).toContain("the participants' details are auto-deleted from the system by");
  });
  test("audit MJ1 and MD1: no shipped text, AI text or doc promises names or numbers in the report, or calls it the only copy", () => {
    const zc = readFileSync(join(ROOT, "apps/web/public/zc.js"), "utf8");
    expect(zc).not.toMatch(/every name and mobile number/);
    expect(zc).not.toMatch(/report is e-mailed to you as a PDF/);
    expect(zc).toContain("When the game ends, a link to the report is e-mailed to you:");
    const files = ["apps/web/public/zc.js", "apps/web/public/report.js", "apps/web/public/guide.js", "apps/edge/src/lifecycle.ts", "apps/edge/src/report-layout.ts", "apps/edge/src/worker.ts", "apps/edge/src/ai-functions.ts", "apps/edge/src/ai-link.ts", "apps/edge/src/ai-facts.ts", "docs/AI_WORK_PROMPT_ORGANIZER.md", "docs/AI_LINK.md"];
    const BAD = /report (holds|has|lists) every|key to every name|every name and (mobile )?number|holds guest data|the only copy|complete record of your game/i;
    for (const f of files) expect([f, BAD.test(readFileSync(join(ROOT, f), "utf8"))]).toEqual([f, false]);
  });
});
