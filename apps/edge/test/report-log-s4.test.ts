// Project CORP_TAMBOLA (Corporate Bingo). Change CHG-CORP_TAMBOLA-20261229-S4SWEEP, point REG-S1349: the report has the
// section "3b. At a glance, every claim, and what happened", with only what is on record and no name or mobile number.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { endBoundMs, lifecycleTick } from "../src/lifecycle";
import { lazyTickReset } from "../src/worker";
import { reportLog } from "../src/report-log";
import { layoutReport, type ReportData } from "../src/report-layout";
import { HOUR, MIN, T, W, create, join, one, q, reset, restore, startIn, uid } from "./param-harness";

beforeEach(() => { reset(); lazyTickReset(); });
afterEach(restore);
const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const base = (extra: Partial<ReportData> = {}): ReportData => ({
  engagementId: "LOG-1", organizerEmail: "organizer@example.test", sentAtMs: 1_800_000_000_000, scheduledMs: 1_799_990_000_000, firstNumberMs: 1_799_990_100_000, endMs: 1_799_995_000_000, endReason: "All numbers were called.", wasHeld: false,
  rounds: 1, callSeconds: 9, ticketsPerPerson: 1, cap: 100, inviteOnly: false, numbersCalled: 41, people: [],
  prizes: [{ round: 1, label: "Line", text: "", winners: [{ seat: 2, role: null, verified: true, callNo: 21, atMs: 1_799_990_500_000 }] }],
  lucky: [], timeline: [], breaks: [], personalDeleteAtMs: 1_800_050_000_000, fullDeleteAtMs: 1_830_000_000_000, ...extra,
});

describe("the report's section 3b", () => {
  test("claims kept by the server, their result, the numbers called and the saved log are read as they are", async () => {
    const id = uid("RL");
    expect((await create(undefined, id, { startRound: startIn(-2 * HOUR), callSeconds: 6, cap: 100 })).status).toBe(200);
    for (let i = 1; i <= 3; i++) expect((await join(id, i, {}, T - 3 * HOUR)).status).toBe(200);
    const seats = q("SELECT seq, pid FROM seat WHERE eid=? ORDER BY seq", id);
    for (const s of seats.slice(1)) W.raw.prepare("INSERT INTO claim(eid,pid,pattern,round,idx,at_ms) VALUES(?,?,?,?,?,?)").run(id, s.pid, "line", 1, 20, T - HOUR + s.seq);
    W.raw.prepare("INSERT INTO winner(eid,round,pattern,ordinal,seat,idx,at_ms,src) VALUES(?,?,?,?,?,?,?,?)").run(id, 1, "line", 1, 2, 20, T - HOUR, "phones");
    const end = await endBoundMs(W.env as any, one("SELECT * FROM engagement WHERE id=?", id));
    await lifecycleTick(W.env as any, end + 5 * MIN);
    const log = await reportLog(W.env as any, id, { claimsKept: true, winners: [{ round: 1, pattern: "line", seat: 2 }], prizeName: () => "Line" });
    expect(log.claims.map((c) => [c.seat, c.number, c.won])).toEqual([[2, 21, true], [3, 21, false]]);
    expect(log.claimsMore).toBe(0);
    expect(log.numbersCalled).toBe(75);
    expect(log.events.some((e) => /Line was won by card 2 on call 21/.test(e.text))).toBe(true);
    expect(log.events.some((e) => /^Call \d+/.test(e.text))).toBe(false);
    expect(JSON.stringify(log)).not.toMatch(/Guest|@/);
  });
  test("the PDF prints the section, and says so where no claim is stored", () => {
    const log = { claimsKept: true, claimsMore: 0, numbersCalled: 41, claims: [{ atMs: 1_799_990_500_000, seat: 3, prize: "Line", round: 1, number: 21, won: false }], events: [{ atMs: 1_799_990_600_000, text: "Paused by the Organizer." }] };
    const t = text(layoutReport(base({ log })));
    expect(t).toContain("At a glance, every claim, and what happened");
    expect(t).toContain("not on the winners record");
    expect(t).toContain("Paused by the Organizer.");
    expect(text(layoutReport(base({ log: { ...log, claimsKept: false, claims: [] } })))).toContain("No claim is stored for a game of this size");
    expect(text(layoutReport(base()))).not.toContain("At a glance, every claim");
  });
});
