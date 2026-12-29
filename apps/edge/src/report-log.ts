// Project CORP_TAMBOLA (Corporate Bingo). Change CHG-CORP_TAMBOLA-20261229-S4SWEEP (29 Dec 2026), point REG-S1349.
// Gathers what the game report's section "3b. At a glance, every claim, and what happened" prints. It only reads what is
// really on record: the claims the server kept (card number only), the winners record and the saved game log. Nothing is
// worked out or filled in: where something was not kept, the report says so. No name and no mobile number is read.
import { readGameLog } from "./gamelog";
import type { ReportData } from "./report-layout";
import type { Env } from "./worker";

/** Games for up to this many people store their claims (a press-Claim game stores them at any size). */
export const CLAIM_TRACKING_MAX_CAP = 500;
/** Most claims the report lists; the rest are counted. */
export const CLAIMS_IN_REPORT = 1000;

export interface WinnerRow { round: number; pattern: string; seat: number }

export async function reportLog(env: Env, eid: string, o: { tz?: string; claimsKept: boolean; winners: WinnerRow[]; prizeName: (pattern: string) => string }): Promise<NonNullable<ReportData["log"]>> {
  const rows = (await env.DB.prepare("SELECT s.seq AS seat, c.pattern AS pattern, c.round AS round, c.idx AS idx, c.at_ms AS at_ms FROM claim c LEFT JOIN seat s ON s.eid=c.eid AND s.pid=c.pid WHERE c.eid=? ORDER BY c.at_ms, s.seq, c.pattern LIMIT ?").bind(eid, CLAIMS_IN_REPORT).all<{ seat: number | null; pattern: string; round: number; idx: number; at_ms: number }>()).results ?? [];
  const total = rows.length < CLAIMS_IN_REPORT ? rows.length : Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM claim WHERE eid=?").bind(eid).first<{ n: number }>())?.n ?? rows.length);
  const claims = rows.map((c) => ({
    atMs: c.at_ms, seat: c.seat, prize: o.prizeName(c.pattern), round: c.round, number: c.idx + 1,
    won: o.winners.some((w) => w.round === c.round && w.pattern === c.pattern && w.seat === c.seat),
  }));
  // the saved game log: the number of call lines of the last round is how many numbers were really called
  const lines = await readGameLog(env, eid, o.tz);
  let lastRound = 0, made = 0;
  for (const l of lines) {
    const m = l.kind === "call" ? /^Call (\d+)(?: of round (\d+))?/.exec(l.text) : null;
    if (!m) continue;
    const r = Number(m[2] ?? 1), k = Number(m[1]);
    if (r > lastRound) { lastRound = r; made = k; } else if (r === lastRound && k > made) made = k;
  }
  return {
    claimsKept: o.claimsKept || total > 0, claims, claimsMore: total - claims.length,
    numbersCalled: lines.length ? made : null,
    events: lines.filter((l) => l.kind !== "call").map((l) => ({ atMs: l.at, text: l.text })),
  };
}
