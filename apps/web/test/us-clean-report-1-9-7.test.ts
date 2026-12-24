// Project: corporate-bingo (group CORP_TAMBOLA). Version 1.9.7. Work order WO-15 (D-21 A), REG-S0910, REG-S1150. Date: 2026-12-24. Not deployed.
// Purpose: the organizer's report page shows the deletion time in the game's own time zone, so a US game never reads in India time.
// FALSIFIED BY: "IST" on the report page of a US game, or a changed India line.
import { expect, test } from "bun:test";
import { newWorld, openPage } from "./harness";

const AT = Date.parse("2026-10-21T20:30:00Z");
async function reportPage(tz?: string) {
  const answer = { base: { tz, personalDeleteAtMs: AT }, partSize: 100, chunkSize: 100, chunks: 0, totalPeople: 0 };
  const p = await openPage(newWorld(), { url: "http://localhost/report?e=GAME-1&k=abc", html: "report.html", scripts: ["report.js"], afterLoad: (win: any, f: string) => {
    if (f !== "consent.js") return;
    win.RPT = { layoutReport: () => new Uint8Array([1]) };
    win.fetch = async () => new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  } });
  const text = await p.waitFor((t) => /Your report is ready/.test(t));
  await p.close();
  return text;
}

test("a US Eastern game: the deletion time is in US time, with no IST", async () => {
  const t = await reportPage("America/New_York");
  expect(t).toContain("auto-deleted from the system by Oct 21, 4:30 PM EDT, and this report");
  expect(t).not.toMatch(/\bIST\b|₹|Diwali/);
});
test("an India game, and one with no zone saved, read as before", async () => {
  for (const tz of ["Asia/Kolkata", undefined]) expect(await reportPage(tz)).toContain("auto-deleted from the system by 22 Oct, 2:00 am IST, and this report");
});
