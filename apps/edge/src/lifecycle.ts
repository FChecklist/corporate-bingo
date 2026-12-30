// The life of an engagement's personal data. When a game ends (as seen from the public schedule, or sooner when enough phones say so):
//   1. the organizer's report is built from the sealed records in small steps (a free Worker has ~10 ms of CPU per call) and the organizer is e-mailed a LINK to it, REPORT_AFTER_MS (3 minutes) after the end;
//      no PDF is attached: the PDF is laid out in the organizer's own browser (D-09 answer A, WO-14, 1.9.4);
//   2. the report link stops working REPORT_LINK_MS (19 hours) after the end; PURGE_AFTER_MS (20 hours) after the end (we promise 24) every participant's name, number, seat, invite record and card link is deleted, the report's working copies too,
//      and the participants' personal part of the audit log is crypto-shredded (audit.ts `shredParticipantAudit`: its per-engagement key is destroyed, the hash chain still verifies);
//      Retention is the D-15 table: participants 24 hours; winners and who-played record (the game log, card numbers only, gamelog.ts) 365 days.
//   3. only the organizer / host / co-host details and the winners record (seat, prize, round, time) remain, until 00:00 IST at the end of the 365th day, then everything goes.
// Called by the scheduled job (and, as a fallback, by any outside timer with the platform key). Every call does a bounded amount of work and can be repeated safely.
import { NEVER_STARTED_MS, isWaiting } from "./manualstart";
import { BRIDGE_SCHEMA } from "./console-bridge/schema";
import { tzOfRow } from "./tz";
import { checkinRequired, deviceMatches, keepWinnerEvidence, prefixEnd } from "./checkin";
import { restoreCreditUses, teamEmails } from "./credit";
import { transientDb } from "./transient";
import { keepLegalParty } from "./legal";
import { ensureGameRecordTable, keepGameRecord } from "./gamerecord";
import { ensureGameLog, writeGameLog } from "./gamelog";
import { sweepVisits } from "./visits";
import { claimPressOn, settlePressed } from "./claimpress";
import { closeAuditFor, isHeld, shredParticipantAudit } from "./audit";
import { GRACE_ROUNDS, INVITE_CATEGORIES, PRIZE_HOUSES, validateCfg, keysInPlay, linesFor, type EngagementCfg, type PatternKey } from "../../../packages/beacon/src/config";
import { HOST_IDLE_MS, hostCallOn, hostEndWords } from "./hostcall";
import { emptyHostState, type ControlState } from "../../../packages/beacon/src/control";
import { callRoundR, luckyRound } from "../../../packages/beacon/src/game";
import { fetchRound } from "../../../packages/beacon/src/index";
import { storedHolds } from "./claimhold";
import { cfgOf as controlCfg, readPublished, resolveControl, type KV } from "../../../packages/beacon/src/control";
import { seatOfPid } from "../../../packages/beacon/src/unique-ticket";
import { emailKey } from "./emailkey";
import { openText, sealText, type PiiEnv } from "./pii";
import { CLAIM_TRACKING_MAX_CAP, reportLog } from "./report-log";
import { layoutReport, layoutPeoplePart, istDate, istFull, emptyAgg, type Agg, type ReportData, type ReportPerson, type ReportPrize, type ReportWinner } from "./report-layout";
import { purgeOutbox, retryOutbox, sendReportMail, type PayEnv } from "./pay";
import { eraseCohostsSql, mailDataDeleted, mailErasureHeadsUp, noticePass } from "./cancel";
import { noticeStatement, recordErasure } from "./deletion";
import { certStatements } from "./delcert";
import { creditTick } from "./credit";
import { recordFun } from "./funnel";
import type { D1, Env } from "./worker";

export const GENESIS = 1692803367;
export const roundMs = (r: number) => (GENESIS + (r - 1) * 3) * 1000;
export const PURGE_AFTER_MS = 20 * 3_600_000;      // participants' personal data (and the personal part of their audit rows) goes this long after the game ended (the promise is 24 hours)
export const REPORT_LINK_MS = 19 * 3_600_000;      // the organizer's report link stops working this long after the game ended, an hour before the deletion
export const REPORT_AFTER_MS = 3 * 60_000;         // the report starts a few minutes after the end, so late wins have been recorded
export const UNPLAYED_WARN_MS = 6 * 3_600_000;       // the heads-up e-mail for a game that did not start goes out this long before its guests' data is erased
export const SETTINGS_KEEP_MS = 30 * 86_400_000;      // the settings of a game that did not start (occasion, prizes, brand...) stay this long after it closed, so the Organizer can reuse them
export const MAX_AHEAD_MS = 30 * 86_400_000;          // a game time can be set at most this far ahead
const IST = 5.5 * 3_600_000, DAY = 86_400_000;
const CHUNK = 250;                                  // people opened per call while preparing a report (keeps a call within a free Worker's CPU)
const PART = 1500;                                  // people per PDF; a bigger game is e-mailed as several parts
const NAMES: Record<string, string> = Object.fromEntries(PRIZE_HOUSES.map((h) => [h.id, h.label]));
const ord = (n: number) => ["", "1st", "2nd", "3rd"][n] ?? `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`; // E3 (audit 23 Dec 2026): 11th, 12th, 13th, but 21st, 22nd, 23rd, 101st

type LifeEnv = Env & PiiEnv & PayEnv;
const d1kv = (env: Env): KV => ({
  get: async (k) => (await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(k).first<{ v: string }>())?.v ?? null,
  put: async (k, v) => { await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v).run(); },
});
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** 00:00 IST at the end of the 365th day after the game ended: when everything about the engagement is deleted. */
export const fullDeleteAt = (endMs: number): number => { const t = endMs + 365 * DAY; const istDay = Math.floor((t + IST) / DAY); return (istDay + 1) * DAY - IST; };
export const personalDeleteAt = (endMs: number) => endMs + PURGE_AFTER_MS;
export const reportLinkUntil = (endMs: number) => endMs + REPORT_LINK_MS;

export function cfgOfRow(e: { tickets?: number; config?: string | null }): EngagementCfg {
  try { const j = e.config ? JSON.parse(e.config) : {}; const v = validateCfg({ tickets: e.tickets ?? 1, rewards: j.rewards, breaks: j.breaks, rounds: j.rounds, invites: j.invites, mark: j.mark, join: j.join, tz: j.tz, verify: j.verify, employeesOnly: j.employeesOnly, idKind: j.idKind, winnerCap: j.winnerCap, callMode: j.callMode }, undefined, { stored: true }); if (v.ok) return v.cfg; } catch { /* plain defaults */ }
  return (validateCfg({}) as { ok: true; cfg: EngagementCfg }).cfg;
}

/** The engagement's calls on the clock: the organizer's pauses and stop applied, the brand breaks and rounds included. */
export async function schedule(env: Env, e: any) {
  const f = await readPublished(d1kv(env), e.id);
  const st = f ? resolveControl(controlCfg(f), f.messages, await storedHolds(env, e.id)) : hostCallOn(e) ? emptyHostState() : null; // host-called with no key yet: nothing is called
  const own = f ? resolveControl(controlCfg(f), f.messages).intervals : []; // the organizer's pauses alone (the game log must not call a claim check a pause by the organizer)
  const waiting = await isWaiting(env.DB, e); // manual start, not pressed: the schedule holds no call at all, so nothing can be claimed, settled or reported as called
  return { waiting, signedStop: st?.stopRound ?? null, cfg: cfgOfRow(e), st: (waiting ? { intervals: [], stopRound: e.start_round, ignored: [], applied: 0 } : st) as ControlState | null, own, signed: f?.messages ?? [], start: e.start_round + GRACE_ROUNDS, stride: e.call_seconds / 3 };
}
/** 1.8.7: the claim check's schedule: beacon round of call k of round R (pauses and holds included), the same clock the phones use. */
export async function claimSchedule(env: Env, e: any): Promise<(round: number, k: number) => number | null> {
  const s = await schedule(env, e);
  return (round: number, k: number) => callRoundR(s.st, s.start, s.stride, s.cfg.breaks, round, k);
}
/**
 * 1.8.7: the drand randomness for the claim check, for a set of beacon rounds. Reads the kv cache in one query, then fetches (signature-verified,
 * in parallel, at most `maxFetch` per request) the rounds that are missing and caches them: a drand round never changes once published.
 * Each request makes bounded work; a retry makes progress from what is already cached. Returns null if any round is still missing (the claim is refused, the phone resends).
 */
let drandFetch: typeof fetchRound = fetchRound;
/** Test seam only: real drand signatures cannot be made in a test. Never set in production. */
export function setDrandFetchForTests(f: typeof fetchRound | null): void { drandFetch = f ?? fetchRound; }
export async function drandRandomnessMany(db: any, rounds: number[], maxFetch = 12): Promise<Map<number, string> | null> {
  const out = new Map<number, string>();
  if (!rounds.length) return out;
  const keys = rounds.map((r) => "drand/" + r);
  // D1 limits bound parameters per statement, so the cache is read in chunks of 90 keys (a late-game claim can need over 100 rounds)
  for (let i = 0; i < keys.length; i += 90) {
    const part = keys.slice(i, i + 90);
    try {
      const q = await db.prepare(`SELECT k, v FROM kv WHERE k IN (${part.map(() => "?").join(",")})`).bind(...part).all();
      for (const row of q?.results ?? []) if (row?.v) out.set(Number(String(row.k).slice(6)), String(row.v));
    } catch { /* this chunk failed: those rounds are fetched below */ }
  }
  const missing = rounds.filter((r) => !out.has(r)).slice(0, maxFetch);
  const got = await Promise.all(missing.map((r) => drandFetch(r, { timeoutMs: 3000 }).catch(() => null)));
  for (let i = 0; i < missing.length; i++) {
    const round = got[i];
    if (!round) continue;
    out.set(missing[i]!, round.randomness);
    try { await db.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind("drand/" + missing[i], round.randomness).run(); } catch { /* cache write is best effort */ }
  }
  return rounds.every((r) => out.has(r)) ? out : null;
}

export async function callTimeMs(env: Env, e: any, round: number, idx: number, sch?: Awaited<ReturnType<typeof schedule>>): Promise<number | null> {
  const s = sch ?? (await schedule(env, e));
  const r = callRoundR(s.st, s.start, s.stride, s.cfg.breaks, round, idx);
  return r === null || r === Infinity ? null : roundMs(r);
}
/** B26: the finished game's log (gamelog.ts), written once. Best effort: it never stops the lifecycle. */
async function keepGameLog(env: Env, e: any, life: any, now: number): Promise<void> {
  try {
    const sch = await schedule(env, e);
    if (sch.waiting) return; // a game that never started has no game log
    const w = (await env.DB.prepare("SELECT round, pattern, ordinal, seat, idx FROM winner WHERE eid=? AND pattern<>'lucky' ORDER BY round, idx, ordinal, seat").bind(e.id).all<any>()).results ?? [];
    const lines: Record<string, number> = {}; for (const r of sch.cfg.rewards) lines[r.pattern] = (lines[r.pattern] ?? 0) + 1;
    await writeGameLog(env, { id: e.id, tz: sch.cfg.tz, startRound: e.start_round, callSeconds: e.call_seconds, rounds: sch.cfg.rounds, st: sch.st, pauses: sch.own, signed: sch.signed, breaks: sch.cfg.breaks, endMs: life.end_ms, endSrc: life.end_src, winners: w, lines, hostCalled: !!sch.st?.host }, now);
  } catch { /* the log is a help, never a reason to stop the lifecycle */ }
}
/** When the game will have ended if nobody ends it sooner: the last call of the last round, or the organizer's stop. */
export async function endBoundMs(env: Env, e: any): Promise<number> {
  const s = await schedule(env, e);
  if (s.waiting) return s.signedStop != null ? roundMs(s.signedStop) + 60_000 : roundMs(e.start_round) + NEVER_STARTED_MS; // nobody pressed Start: never started by the system; it closes a day after its time (as Corporate Housie does)
  const last = callRoundR(s.st, s.start, s.stride, s.cfg.breaks, s.cfg.rounds, 74);
  if (last === Infinity) return roundMs(Math.max(s.start, s.st?.nextRounds?.at(-1) ?? 0)) + HOST_IDLE_MS; // host-called, not all called and not ended
  if (last !== null) return roundMs(last) + 60_000;
  return roundMs(s.st?.stopRound ?? s.start) + 60_000;
}

/** When this game's guest data will be (or was) erased: 23 hours after it ended, after it was cancelled, or, for a game nobody paid for, after it was meant to end. Follows the newest schedule. */
export async function erasureOf(env: Env, e: any): Promise<number> {
  if (e.cancelled_ms) return personalDeleteAt(e.cancelled_ms);
  if (e.pack !== 0) { const l = await env.DB.prepare("SELECT end_ms, end_src FROM life WHERE eid=?").bind(e.id).first<{ end_ms: number; end_src: string }>(); if (l && l.end_src === "phones") return personalDeleteAt(l.end_ms); }
  return personalDeleteAt(await endBoundMs(env, e));
}

// ------------------------------------------------------------------------------------------------ winners record
const lineLabel = (cfg: EngagementCfg, key: PatternKey, ordinal: number) => (linesFor(cfg.rewards, key).length > 1 ? ord(ordinal) + " " : "") + (NAMES[key] ?? key);

/** Called when the organizer's console publishes results: the winners record gets one row per winning seat (never a name or a number). */
export async function recordWinners(env: Env, e: any, eid: string, results: { pattern: string; ordinal?: number; round?: number; idx: number; pids: string[] }[], now: number, src = "console", strict = false): Promise<void> {
  try {
    const sch = await schedule(env, e);
    for (const x of results) {
      const round = x.round ?? 1, ordinal = x.ordinal ?? 1;
      let at: number | null;
      if (x.pattern === "lucky") { const b = sch.cfg.breaks.filter((k) => k.kind === "lucky")[ordinal - 1]; const r = b ? luckyRound(sch.st, sch.start, sch.stride, sch.cfg.breaks, b) : null; at = r === null ? null : roundMs(r); }
      else at = await callTimeMs(env, e, round, x.idx, sch);
      const seats = x.pids.slice(0, 100).map(seatOfPid).filter((s): s is number => s !== null);
      for (const seat of seats) await env.DB.prepare("INSERT INTO winner(eid,round,pattern,ordinal,seat,idx,at_ms,src) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(eid,round,pattern,ordinal,seat) DO UPDATE SET idx=excluded.idx, at_ms=excluded.at_ms, src=excluded.src").bind(eid, round, x.pattern, ordinal, seat, x.idx, at, src).run();
      // a later result for the same prize replaces an earlier one: seats that no longer win it are removed
      const keep = seats.length ? seats.map(() => "?").join(",") : "-1";
      await env.DB.prepare(`DELETE FROM winner WHERE eid=? AND round=? AND pattern=? AND ordinal=? AND src=? AND seat NOT IN (${keep})`).bind(eid, round, x.pattern, ordinal, src, ...seats).run();
    }
    // a person who no longer wins any prize keeps no check-in evidence: it goes with everyone else's within 24 hours
    const still = new Set(((await env.DB.prepare("SELECT DISTINCT seat FROM winner WHERE eid=?").bind(eid).all<{ seat: number }>()).results ?? []).map((r) => Number(r.seat)));
    const evid = (await env.DB.prepare("SELECT k FROM kv WHERE k >= ? AND k < ?").bind(`wev/${eid}/`, prefixEnd(`wev/${eid}/`)).all<{ k: string }>()).results ?? [];
    for (const r of evid) if (!still.has(Number(r.k.split("/")[2]))) await env.DB.prepare("DELETE FROM kv WHERE k=?").bind(r.k).run();
  } catch (err) { if (strict && transientDb(err)) throw err; /* the winners record is best effort here: phones report their own wins too; strict (the phones' vote) lets a passing database hiccup out so the vote is not marked settled over a missing record */ }
}

/** A phone reporting a win of its own (so a game without an open console still has a winners record). Console-checked results always win over these. */
export async function acceptWon(_env: Env, _e: any, _eid: string, _b: any, _now: number, jsonFn: (o: unknown, s?: number) => Response, _spend: (env: Env, now: number, n?: number) => Promise<boolean>): Promise<Response> {
  return jsonFn({ ok: true, stored: 0 }); // kept so phones that still have the older page open get a clean answer; a phone's own word about a win is no longer recorded: results come only from several phones agreeing (see winners.ts)
}

/** A phone saying "the game is over for me". Several different phones must say so, and not before the game could plausibly be over, so one person cannot trigger the report and the deletion. */
export async function acceptOver(env: Env, e: any, eid: string, b: any, now: number, jsonFn: (o: unknown, s?: number) => Response, spend: (env: Env, now: number, n?: number) => Promise<boolean>): Promise<Response> {
  const seat = typeof b?.pid === "string" ? seatOfPid(b.pid) : null;
  if (!b || seat === null) return jsonFn({ error: "Bad report." }, 400);
  const who = await env.DB.prepare("SELECT 1 AS x FROM participant WHERE eid=? AND pid=?").bind(eid, b.pid).first();
  if (!who) return jsonFn({ error: "Not a participant of this game." }, 403);
  if (!(await deviceMatches(env, eid, b.pid, b.device))) return jsonFn({ error: "This card belongs to another phone.", code: "other-phone" }, 403); // the participant id is public: only the phone that holds the card can say the game is over
  const earliest = roundMs(e.start_round + GRACE_ROUNDS) + 20 * (hostCallOn(e) ? 6 : e.call_seconds) * 1000; // host-called presses can be 6 s apart // no game ends before 20 numbers
  if (now < earliest) return jsonFn({ ok: true, counted: false });
  if (!(await spend(env, now, 1))) return jsonFn({ error: "Busy day. Please try again after midnight UTC." }, 503);
  await env.DB.prepare("INSERT OR IGNORE INTO overvote(eid,seat,at_ms) VALUES(?,?,?)").bind(eid, seat, now).run();
  const votes = (await env.DB.prepare("SELECT COUNT(*) AS c FROM overvote WHERE eid=?").bind(eid).first<{ c: number }>())?.c ?? 0;
  const people = (await env.DB.prepare("SELECT COUNT(*) AS c FROM participant WHERE eid=?").bind(eid).first<{ c: number }>())?.c ?? 1;
  if (votes >= Math.min(3, Math.max(1, Math.ceil(people / 2)))) {
    const bound = await endBoundMs(env, e);
    const end = Math.min(now, bound);
    await env.DB.prepare("INSERT INTO life(eid,end_ms,end_src) VALUES(?,?,'phones') ON CONFLICT(eid) DO UPDATE SET end_ms=excluded.end_ms, end_src='phones' WHERE life.end_src<>'phones' AND life.purged_ms IS NULL").bind(eid, end).run();
  }
  return jsonFn({ ok: true, counted: true });
}

// ------------------------------------------------------------------------------------------------ deletion
/** The master console's Host / Co-host rows of a game (sealed e-mail addresses) and their keys. A failure must not stop the erasure it belongs to, so it leaves a retry mark (the game id and the time, no address) that every tick works through. */
async function eraseRoles(env: Env, eid: string, now: number): Promise<void> {
  try {
    const m = await import("./console-pay"); await m.eraseConsoleRoles(env, eid, now);
    await env.DB.prepare("DELETE FROM kv WHERE k=?").bind(ROLE_ERASE + eid).run();
  } catch {
    try { await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(ROLE_ERASE + eid, String(now)).run(); } catch { /* the database is not answering: the deletion at the end of the retention time tries again */ }
  }
}
const ROLE_ERASE = "roleerase/";
/** Retries every marked role erasure, oldest try first. The bridge tables are made again first, because the bridge only makes them once per connection. */
async function roleErasePass(env: Env, now: number): Promise<void> {
  const marked = (await env.DB.prepare("SELECT k FROM kv WHERE k >= ? AND k < ? ORDER BY v LIMIT 25").bind(ROLE_ERASE, prefixEnd(ROLE_ERASE)).all<{ k: string }>()).results ?? [];
  if (!marked.length) return;
  for (const s of BRIDGE_SCHEMA) await env.DB.prepare(s).run();
  for (const x of marked) await eraseRoles(env, x.k.slice(ROLE_ERASE.length), now);
}
/** True when the game is over (or cancelled), so nobody new is expected. A delete made by hand before that leaves the game unmarked,
 *  so the automatic deletion still runs for whoever registers afterwards. */
async function gameIsOver(env: Env, eid: string, now: number): Promise<boolean> {
  const e = await env.DB.prepare("SELECT * FROM engagement WHERE id=?").bind(eid).first<any>();
  if (!e || e.cancelled_ms) return true;
  return (now >= (await endBoundMs(env, e)));
}
/** Deletes every participant's name, number, seat, invite record, card link and working copy of the report, and crypto-shreds the participants' personal part of the audit log (unless the owner set a legal hold). The winners record, the prize hand-over record, the organizer's details and the engagement itself stay. */
export async function erasePersonal(env: Env, eid: string, now: number, by: string, notice?: { didNotStart: boolean }): Promise<void> {
  await eraseRoles(env, eid, now); // Host / Co-host invitations: their sealed e-mail rows and keys go with the game
  const over = (by !== "organizer" && by !== "email") || (await gameIsOver(env, eid, now)); // the job's own routes run only when the game is over
  const cert = by === "retention" || by === "test-purge" ? [] : await certStatements(env, eid, now, by); // G-01: counted before, written with the deletion
  await env.DB.batch([
    ...cert,
    env.DB.prepare("DELETE FROM claim WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM settled WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM rvote WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM rcand WHERE eid=?").bind(eid),
    env.DB.prepare("DELETE FROM participant WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM consent_log WHERE kind='K4' AND ref=?").bind(eid), env.DB.prepare("DELETE FROM seat WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM person WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM waiting WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM overvote WHERE eid=?").bind(eid), env.DB.prepare("DELETE FROM data_request WHERE eid=?").bind(eid), // players' data requests (rights.ts) go with the people they are about
    env.DB.prepare("DELETE FROM kv WHERE k=? OR k=? OR k=? OR k=? OR (k >= ? AND k < ?) OR k=?").bind(`seats-base/${eid}`, `rpt/${eid}`, `rptopen/${eid}`, `rptremind/${eid}`, `rptc/${eid}/`, prefixEnd(`rptc/${eid}/`), `seats-blk/${eid}`),
    env.DB.prepare("DELETE FROM kv WHERE (k >= ? AND k < ?) OR (k >= ? AND k < ?) OR (k >= ? AND k < ?) OR (k >= ? AND k < ?)").bind(`present/${eid}/`, prefixEnd(`present/${eid}/`), `ckfail/${eid}/`, prefixEnd(`ckfail/${eid}/`), `idx/${eid}/`, prefixEnd(`idx/${eid}/`), `idmiss/${eid}/`, prefixEnd(`idmiss/${eid}/`)), // idx = the ID look-ups of the people on the list; idmiss = the waiting-room counters per network (hashed network address, 30-minute window) // the check-in records of every participant go with their data (the winners' evidence, wev/, stays with the winners record for 365 days)
    env.DB.prepare("DELETE FROM kv WHERE k >= ? AND k < ?").bind(`press/${eid}/`, prefixEnd(`press/${eid}/`)), // press-Claim arrival marks (they carry card ids)
    env.DB.prepare(eraseCohostsSql).bind(eid), // the game's Co-hosts: name, mobile number and key go with the participants' data
    ...(over ? [env.DB.prepare("INSERT INTO life(eid,end_ms,end_src,purged_ms,report_state) VALUES(?,?, 'organizer', ?, ?) ON CONFLICT(eid) DO UPDATE SET purged_ms=?, report_state=COALESCE(life.report_state, ?)").bind(eid, now, now, by, now, by)] : []),
    ...(notice ? [noticeStatement(env.DB, eid, now, notice.didNotStart)] : []), // "the deletion e-mail is owed" (deletion.ts)
  ]);
  await shredParticipantAudit(env as any, eid, now); // best effort inside: a held engagement keeps its log until the hold is lifted, then the tick shreds it
  if (by !== "retention" && by !== "test-purge") await recordErasure(env, eid, now, by); // the log says when and how; the 365-day removal closes the log itself
}
/** Everything about an engagement, at the end of its 365 days (or for a draft nobody published). */
export async function eraseEverything(env: Env, id: string, now = Date.now()): Promise<void> {
  if (!(await closeAuditFor(env as any, id, now))) return; // a legal hold: nothing of this engagement is deleted until it is lifted
  try { if ((await env.DB.prepare("SELECT pack FROM engagement WHERE id=?").bind(id).first<{ pack: number }>())?.pack === 0) await restoreCreditUses(env.DB, id, now); } catch { /* credit stays where it is; the next try repeats */ } // credit applied to a game that is forgotten goes back to the account
  await erasePersonal(env, id, now, "retention");
  await deleteEngagementRows(env, id);
}
/** TEST-mode clean-up (test-data.ts): everything about an engagement, EXCEPT the append-only internal audit log and its certificates, and without a legal-hold check (test data is never held). */
export async function purgeTestEngagement(env: Env, id: string, now = Date.now()): Promise<void> {
  await erasePersonal(env, id, now, "test-purge");
  await deleteEngagementRows(env, id);
  try { await env.DB.prepare("DELETE FROM game_record WHERE eid=?").bind(id).run(); } catch { /* no record table yet */ } // a purged TEST game leaves no settings record (real games keep theirs for ever)
}
async function deleteEngagementRows(env: Env, id: string): Promise<void> {
  try { await ensureGameLog(env.DB); } catch { /* the table is made on first use; a failure here only means there is nothing to delete */ }
  { const eg = await env.DB.prepare("SELECT * FROM engagement WHERE id=?").bind(id).first<any>(); if (eg) await keepGameRecord(env.DB, eg, Date.now()); } // the settings of the game are kept for ever (no personal data in them): written one last time before the game's own rows go
  await keepLegalParty(env.DB, id, Date.now()); // the law keeps payments, invoices, the organizer's invoice details and who paid, for ever: copy them out before the game's own rows go
  await env.DB.batch([
    env.DB.prepare("DELETE FROM winner WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM kv WHERE k >= ? AND k < ?").bind(`wev/${id}/`, prefixEnd(`wev/${id}/`)), env.DB.prepare("DELETE FROM prize WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM life WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM data_request WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM cbl_request WHERE eid=?").bind(id),
    env.DB.prepare("DELETE FROM kv WHERE k=?").bind(`control/${id}.json`), env.DB.prepare("DELETE FROM kv WHERE k=?").bind(`mstart/${id}`), env.DB.prepare("DELETE FROM kv WHERE k=?").bind(`rptsalt/${id}`), env.DB.prepare("DELETE FROM kv WHERE k=?").bind(`contact/${id}`), env.DB.prepare("DELETE FROM kv WHERE k=?").bind(`mailowed/${id}`), env.DB.prepare("DELETE FROM kv WHERE k IN (?,?,?,?,?)").bind(`pub/${id}`, `lockmail/${id}`, `remind/${id}`, `ann/${id}`, `paidby/${id}`),
    env.DB.prepare("DELETE FROM organizer_key WHERE eid=? AND kind='cohost'").bind(id), env.DB.prepare("DELETE FROM shred WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM eng_key WHERE eid=?").bind(id), env.DB.prepare("DELETE FROM audit_pii WHERE eid=?").bind(id), // erasePersonal above wrote a fresh shred marker
    env.DB.prepare("DELETE FROM game_log WHERE eid=?").bind(id), // B26: the game log goes with the game, at the end of the 365th day
    env.DB.prepare("DELETE FROM engagement WHERE id=?").bind(id),
  ]);
}

// ------------------------------------------------------------------------------------------------ the report
interface RptState { agg: Agg; inv: Record<number, number>; stage: "prep" | "send" | "done"; next: number; total: number; chunks: number; sentParts: number; tl: { callNo: number; atMs: number; present: number; late: number }[]; started: number }

const attach = (name: string, bytes: Uint8Array) => ({ filename: name, content: bytes });

/** One bounded step of the report. Returns true when the whole report has been sent. */
async function reportStep(env: LifeEnv, e: any, life: { end_ms: number }, now: number): Promise<boolean> {
  const eid = e.id as string, stKey = `rpt/${eid}`;
  const contact = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eid}`).first<{ v: string }>();
  const email = contact ? (JSON.parse(contact.v).email as string) : null;
  if (!email) { await env.DB.prepare("UPDATE life SET report_state='no-email' WHERE eid=?").bind(eid).run(); return true; }
  const sch = await schedule(env, e);
  let st: RptState = JSON.parse((await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(stKey).first<{ v: string }>())?.v ?? "null") ?? { stage: "prep", next: 0, total: (await env.DB.prepare("SELECT COUNT(*) AS c FROM participant WHERE eid=?").bind(eid).first<{ c: number }>())!.c, chunks: 0, sentParts: 0, started: now, tl: [], agg: emptyAgg(), inv: {} };
  const save = () => env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(stKey, JSON.stringify(st)).run();
  const ckey = (i: number) => `rptc/${eid}/${i}`;

  if (st.stage === "prep") {
    if (!st.tl.length) { // the call numbers at which we count people present
      const nums = [0, 8, 16, 24, 32, 40, 48, 56, 64, 74];
      for (const callNo of nums) st.tl.push({ callNo, atMs: (await callTimeMs(env, e, 1, callNo, sch)) ?? 0, present: 0, late: 0 });
    }
    if (st.next < st.total) {
      // WO-14b (1.9.6, REG-S0396): the report has no row for any individual participant, so the sealed name and mobile number are not even read here:
      // the working copy below holds only seat, times, role and invite links (for the statistics and the invite tree by seat)
      const rows = (await env.DB.prepare("SELECT p.pid AS pid, p.joined_ms AS joined_ms, s.seq AS seq, COALESCE(s.jr,0) AS jr, s.role AS role, s.inv AS inv, s.dev AS dev, s.src AS src, pe.inviter AS via, pe.approved_by AS appr, pe.removed_ms AS rmv FROM participant p LEFT JOIN seat s ON s.eid=p.eid AND s.pid=p.pid LEFT JOIN person pe ON pe.eid=p.eid AND pe.ph=p.phone_hash WHERE p.eid=? ORDER BY COALESCE(s.seq, 1000000), p.pid LIMIT ? OFFSET ?").bind(eid, CHUNK, st.next).all<any>()).results ?? [];
      const people: ReportPerson[] = [];
      const keyLabels = new Map<string, string>(); // who is "Host Asha" / "Co-host Ravi" in the who-invited-whom tree
      for (const k of (await env.DB.prepare("SELECT substr(hash,1,7) AS h, kind, label FROM organizer_key WHERE org=? AND kind IN ('host','cohost')").bind(e.org).all<any>()).results ?? []) keyLabels.set((k.kind === "host" ? "h:" : "c:") + k.h, `${k.kind === "host" ? "Host" : "Co-host"}${k.label ? " " + k.label : ""}`);
      const labelOf = (id: string | null | undefined): string | null => (!id ? null : id === "o" ? "Organizer" : id.startsWith("s:") ? null : keyLabels.get(id) ?? (id.startsWith("h:") ? "Host" : "Co-host"));
      for (const r of rows) {
        const joined = r.seq === null || r.dev !== null;
        people.push({ seat: r.seq ?? null, joinedMs: r.joined_ms ?? null, late: r.jr > 0, role: r.role ?? null, invitedBy: r.inv ?? null, onRoster: r.src === "roster" || r.src === "reuse" || r.src === "list", joined, via: labelOf(r.via), admittedBy: r.appr ? labelOf(r.appr) : null, removed: !!r.rmv });
        if (joined) for (const t of st.tl) if ((r.joined_ms ?? 0) <= t.atMs) { t.present++; if (r.jr > 0) t.late++; }
        const g = st.agg; // totals for the summary, kept as we go so a big game's summary needs no second look at the people
        if (joined) { g.joined++; if (r.jr > 0) g.late++; else { g.joinedInTime++; if (r.joined_ms && (g.firstJoinMs === null || r.joined_ms < g.firstJoinMs)) g.firstJoinMs = r.joined_ms; } }
        if (r.src === "roster" || r.src === "reuse") { g.onRoster++; if (!joined) g.notJoined++; }
        if (r.inv) { g.viaInvite++; st.inv[r.inv] = (st.inv[r.inv] ?? 0) + 1; }
        if (r.role) g.roles++;
      }
      await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(ckey(st.chunks), await sealText(env, JSON.stringify(people))).run();
      st.chunks++; st.next += rows.length;
      { const ks = Object.entries(st.inv); st.agg.inviters = ks.length; const top = ks.sort((x, y) => y[1] - x[1])[0]; st.agg.topInviter = top ? [Number(top[0]), top[1]] : null; }
      if (!rows.length) st.next = st.total; // the list shrank: nothing more to read
      await save();
      return false;
    }
    st.stage = "send"; await save();
  }

  if (st.stage === "send") {
    // The PDF is not made here: the e-mail carries a link, the organizer's own browser fetches the data in small pieces and lays the PDF out on their device.
    const cfg = sch.cfg, endMs = life.end_ms, first = roundMs(sch.start);
    if (now >= reportLinkUntil(endMs)) { // the link has closed: a mail now would carry a dead link, so no more tries
      await env.DB.prepare("UPDATE life SET report_state='link-closed' WHERE eid=?").bind(eid).run();
      st.stage = "done"; await save(); return true;
    }
    const base = await baseData(env, e, cfg, sch, st, email, now, endMs, first);
    const link = await reportLink(env, eid);
    const ok = await sendReportMail(env, email, `Your Corporate Bingo game report ${eid}: open it before ${istFull(reportLinkUntil(endMs), cfg.tz)}`, bodyFor(eid, base, link), []);
    if (!ok) return false; // try again at the next call
    // the Hosts get the same link (never Co-hosts); one address is mailed once
    for (const to of new Set(await teamEmails(env as any, e.org, eid).then((t) => t.hosts, () => [] as string[]))) if (to && emailKey(to) !== emailKey(email)) await sendReportMail(env, to, `Your Corporate Bingo game report ${eid}: open it before ${istFull(reportLinkUntil(endMs), cfg.tz)}`, bodyFor(eid, { ...base, organizerEmail: to }, link), []);
    st.stage = "done"; await save(); return true;
  }
  return st.stage === "done";
}

const bodyFor = (eid: string, d: ReportData, link: string) => [
  `Hello,`, ``,
  `Your game ${eid} has ended. Your complete report is ready: when the game started, how many people took part at each stage, every prize and the card that won it, the invite tree and all statistics.`, ``,
  `Open it here (the PDF is built on your own computer or phone, so this link is all that is sent):`,
  link, ``,
  `The link works until ${istFull(reportLinkUntil(d.endMs))}; the participants' details are auto-deleted at ${istFull(d.personalDeleteAtMs)}, as promised. Details of winners are the exception: they are kept 365 days. Please open it and save the PDF before then: the report cannot be made after that. You can share the link with your co-host; anyone who has it can read the report, so share it carefully. Winners confirm the name and mobile number their prize goes to on their own phone; the report shows whether you have handed the prize over, so open it again after you have ticked "Prize given" in your console.`, ``,
  `What happens to the data:`,
  `- By ${istFull(d.personalDeleteAtMs)} (within 24 hours of the game ending) every participant's name, mobile number, card, join record and invite record is auto-deleted from the system. Details of winners are the exception: they are kept 365 days.`,
  `- For 365 days only these are kept: the organizer, host and co-host details, the log of what your AI assistant did, and the winners record (which prize, which round, what time, which card, and the name and mobile number each winner confirmed so the prize can be handed over, with whether it was given).`,
  `- Everything about this game is auto-deleted at 00:00 hours IST on ${istDate(d.fullDeleteAtMs)} (the end of the 365th day). Billing data is kept for audit and tax reasons.`,
  ``,
  `The software, not any person, decides the winners. Numbers are drawn using public random numbers. When a player presses Claim, the server checks the claim against the numbers called and settles ties by a fixed public rule. The Organizer, a Host, a Co-host, the AI assistant and the service cannot choose, change or remove a winner, a number or a card. The system makes cheating very hard, not impossible.`, ``,
  `You can ask for everything to be deleted sooner: press Delete in your console, ask your AI assistant to request it (you confirm in your console), or reply to this e-mail from your registered address.`, ``,
  `Corporate Bingo is built to follow India's DPDP Act, the EU and UK GDPR and US privacy laws (including CCPA / CPRA): only what is needed to run your game is collected, it is protected with encryption, kept for the shortest time possible and never sold, and every request to see, correct or delete data is honoured.`, ``,
  `Sent on ${istFull(d.sentAtMs)} to ${d.organizerEmail}.`,
].join("\n");

/** The report's link carries a key that only this engagement can have (derived from a server secret): whoever holds the link can open the report until the personal data is deleted. */
async function reportKey(env: LifeEnv, eid: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(`report|${env.DATA_KEY ?? env.ORGANIZER_SECRET ?? "unset"}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const salt = (await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`rptsalt/${eid}`).first<{ v: string }>())?.v ?? ""; // the organizer can replace the link: a new salt makes every older link useless
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(salt ? `${eid}|${salt}` : eid))), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
export async function reportLink(env: LifeEnv, eid: string): Promise<string> {
  return `${((env as any).PUBLIC_ORIGIN ?? "https://bingo.corporatetambola.com").replace(/\/$/, "")}/report.html?e=${encodeURIComponent(eid)}&k=${await reportKey(env, eid)}`;
}
/** What the report page asks for: `base` (everything except the people) and `people` (250 at a time). Valid only with the engagement's key, and only while the personal data still exists. */
export async function reportApi(env: LifeEnv, eid: string, url: URL, now = Date.now()): Promise<Response> {
  if ((url.searchParams.get("k") ?? "") !== (await reportKey(env, eid))) return json({ error: "This report link is not valid." }, 403);
  const e = await env.DB.prepare("SELECT * FROM engagement WHERE id=?").bind(eid).first<any>();
  const life = await env.DB.prepare("SELECT * FROM life WHERE eid=?").bind(eid).first<any>();
  const st: RptState | null = JSON.parse((await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`rpt/${eid}`).first<{ v: string }>())?.v ?? "null");
  if (!e || !life || !st || (st.stage !== "send" && st.stage !== "done") || now >= reportLinkUntil(life.end_ms)) return json({ error: "This report is not ready, or the link has closed and the participants' details are being or have been auto-deleted (that happens within 24 hours of the game ending, as promised). Details of winners are the exception: they are kept 365 days.", code: "gone" }, 404);
  await env.DB.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`rptopen/${eid}`, String(now)).run();
  const part = url.searchParams.get("part");
  if (part === "people") {
    const i = Number(url.searchParams.get("i"));
    if (!Number.isInteger(i) || i < 0 || i >= st.chunks) return json({ people: [] });
    const t = await openText(env, (await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`rptc/${eid}/${i}`).first<{ v: string }>())?.v);
    // a working copy made before 1.9.6 may still hold a name and a mobile number: they are dropped here, so the report page never receives them
    return json({ people: t ? (JSON.parse(t) as any[]).map(({ name: _n, phone: _p, ...keep }) => keep as ReportPerson) : [] });
  }
  const sch = await schedule(env, e);
  const contact = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eid}`).first<{ v: string }>();
  const email = contact ? (JSON.parse(contact.v).email as string) : "";
  const base = await baseData(env, e, sch.cfg, sch, st, email, now, life.end_ms, roundMs(sch.start));
  return json({ base, totalPeople: st.total, chunks: st.chunks, chunkSize: CHUNK, partSize: PART });
}

async function baseData(env: LifeEnv, e: any, cfg: EngagementCfg, sch: Awaited<ReturnType<typeof schedule>>, st: RptState, email: string, sentAt: number, endMs: number, first: number): Promise<ReportData> {
  const eid = e.id as string;
  const wrows = (await env.DB.prepare("SELECT round, pattern, ordinal, seat, idx, at_ms, src FROM winner WHERE eid=? ORDER BY round, pattern, ordinal, seat").bind(eid).all<any>()).results ?? [];
  // WO-14b (1.9.6, REG-S0396): a winner is reported as the winners record holds it, by card seat; no name or mobile number is opened for the report
  // (the hand-over details the winner confirmed stay in the prize record and the console, not in the report)
  const seatInfo = new Map<number, { role: string | null }>();
  for (const sNo of new Set(wrows.map((w: any) => w.seat as number))) {
    const r = await env.DB.prepare("SELECT s.role AS role FROM seat s WHERE s.eid=? AND s.seq=?").bind(eid, sNo).first<{ role: string | null }>();
    seatInfo.set(sNo, { role: r?.role ?? null });
  }
  const pinfo = new Map<string, { confirmed: boolean; given: string | null }>();
  for (const r of (await env.DB.prepare("SELECT round, pattern, ordinal, seat, confirmed_ms, given_ms FROM prize WHERE eid=?").bind(eid).all<any>()).results ?? []) pinfo.set(`${r.round}|${r.pattern}|${r.ordinal}|${r.seat}`, { confirmed: !!r.confirmed_ms, given: r.given_ms ? istDate(r.given_ms) : null });
  const winnerOf = (w: any): ReportWinner => { const i = seatInfo.get(w.seat), pz = pinfo.get(`${w.round}|${w.pattern}|${w.ordinal}|${w.seat}`); return { seat: w.seat, role: i?.role ?? null, verified: w.src === "console" || w.src === "phones", callNo: w.idx === null ? null : w.idx + 1, atMs: w.at_ms, confirmed: pz?.confirmed ?? false, given: pz?.given ?? null }; };
  const prizes: ReportPrize[] = [];
  for (let round = 1; round <= cfg.rounds; round++) for (const key of keysInPlay(cfg.rewards)) for (const line of linesFor(cfg.rewards, key)) prizes.push({ round, label: lineLabel(cfg, key, line.ordinal), text: line.text, winners: wrows.filter((w: any) => w.round === round && w.pattern === key && w.ordinal === line.ordinal).map(winnerOf) });
  const lucky = cfg.breaks.filter((b) => b.kind === "lucky").map((b, i) => ({ title: b.title, winners: wrows.filter((w: any) => w.pattern === "lucky" && w.ordinal === i + 1).map(winnerOf) }));
  const held = e.pack === 0;
  const early = !held && endMs < (await endBoundMs(env, e)) - 5 * 60_000;
  // host-called: the report counts the presses that were really made before the end, never the schedule
  const host = hostCallOn(e);
  const pressed = host ? (sch.st?.nextRounds ?? []).filter((r) => roundMs(r) <= endMs && (sch.signedStop === null || r < sch.signedStop)) : [];
  const stoppedByOrganizer = sch.signedStop !== null && roundMs(sch.signedStop) <= endMs + 60_000;
  const lastRoundNo = Math.max(1, Math.ceil(pressed.length / 75));
  const everyPrize = prizes.filter((p) => p.round === cfg.rounds).every((p) => p.winners.length > 0);
  const hostFacts = host && !held ? {
    hostCalled: true, endReason: hostEndWords(pressed.length, cfg.rounds, stoppedByOrganizer, everyPrize), numbersCalled: pressed.length - (lastRoundNo - 1) * 75,
    firstNumberMs: pressed.length ? roundMs(pressed[0]!) : first, ...(pressed.length ? {} : { noNumberCalled: true }), timeline: st.tl.filter((t) => t.atMs > 0),
  } : {};
  // section 3b: only what is on record. A read that fails leaves the section out; the report is still sent.
  let log: ReportData["log"];
  if (!held) try { log = await reportLog(env, eid, { tz: cfg.tz, claimsKept: claimPressOn(e) || e.cap <= CLAIM_TRACKING_MAX_CAP, winners: wrows, prizeName: (p) => NAMES[p] ?? p }); } catch { /* no log section */ }
  // section 1 and section 3b give one figure: a game ended early keeps the winning call, otherwise the saved log's count of calls
  const numbersCalled = early ? Math.max(1, ...wrows.map((w: any) => (w.idx ?? 0) + 1)) : log?.numbersCalled ?? 75;
  if (log && early) log = { ...log, numbersCalled };
  const hostNumbers = (hostFacts as { numbersCalled?: number }).numbersCalled;
  if (log && hostNumbers !== undefined) log = { ...log, numbersCalled: hostNumbers };
  return {
    engagementId: eid, organizerEmail: email, sentAtMs: sentAt, scheduledMs: roundMs(e.start_round), firstNumberMs: first, endMs, wasHeld: held,
    endReason: held ? "The game did not start." : early ? "Every prize was awarded, so the game ended early." : "All numbers were called (or the organizer ended the game).",
    rounds: cfg.rounds, callSeconds: e.call_seconds, ticketsPerPerson: cfg.tickets, cap: e.cap, inviteOnly: !!e.closed, numbersCalled, ...(log ? { log } : {}),
    agg: st.agg, people: [], prizes, lucky, timeline: st.tl, breaks: cfg.breaks.map((b) => ({ after: b.after, kind: b.kind, title: b.title })),
    personalDeleteAtMs: personalDeleteAt(endMs), fullDeleteAtMs: fullDeleteAt(endMs), tz: cfg.tz,
    ...(cfg.brand ? { brand: { name: cfg.brand.name, ...(cfg.brand.logo ? { logo: cfg.brand.logo } : {}) } } : {}),
    ...hostFacts,
  };
}

/** Six hours before the report link closes: if it has not been opened yet, one reminder. */
async function remindReport(env: LifeEnv, e: any, life: any, now: number) {
  const eid = e.id as string;
  if (await env.DB.prepare("SELECT 1 AS x FROM kv WHERE k IN (?,?)").bind(`rptopen/${eid}`, `rptremind/${eid}`).first()) return;
  const contact = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eid}`).first<{ v: string }>();
  const email = contact ? (JSON.parse(contact.v).email as string) : null;
  await env.DB.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`rptremind/${eid}`, String(now)).run();
  if (!email) return;
  await sendReportMail(env, email, `Reminder: open your Corporate Bingo report ${eid} before ${istFull(reportLinkUntil(life.end_ms), tzOfRow(e))}`, `Hello,\n\nYour game ${eid} report has not been opened yet. The link closes at ${istFull(reportLinkUntil(life.end_ms), tzOfRow(e))} and the participants' details are auto-deleted at ${istFull(personalDeleteAt(life.end_ms), tzOfRow(e))}, and the report cannot be made after that. Details of winners are the exception: they are kept 365 days.\n\nOpen it here and save the PDF:\n${await reportLink(env, eid)}\n\nCorporate Bingo`, []);
}

// ------------------------------------------------------------------------------------------------ games that did not start
/**
 * A game that was never paid for (so its first number was never called). Its guests' names and numbers, people lists, waiting requests, personal links and Co-host details are erased
 * 23 hours after its scheduled END (the same end estimate a played game uses), following the NEWEST schedule: a reschedule moves the clock. Organizer and Host data, payments and invoices stay.
 * A published game is then CLOSED (`unplayed_ms`): nobody can join or pay. Six hours before, the Organizer and Hosts get a heads-up (once per erasure time); right after, an "it did not start" mail.
 * A draft nobody published is erased the same way but is not "closed" (it is forgotten after 30 days as before). Safe to repeat.
 */
export async function unplayedPass(env: LifeEnv, now: number): Promise<number> {
  let purged = 0;
  const roundAtMs = (ms: number) => Math.floor((ms / 1000 - GENESIS) / 3) + 1;
  const rows = (await env.DB.prepare("SELECT e.* FROM engagement e LEFT JOIN life l ON l.eid=e.id WHERE e.pack IS 0 AND e.cancelled_ms IS NULL AND e.unplayed_ms IS NULL AND l.purged_ms IS NULL AND e.start_round <= ? ORDER BY e.start_round LIMIT 25").bind(roundAtMs(now - PURGE_AFTER_MS + UNPLAYED_WARN_MS)).all<any>()).results ?? [];
  for (const e of rows) {
    try {
      const erase = personalDeleteAt(await endBoundMs(env, e));
      const published = !!(await env.DB.prepare("SELECT 1 AS x FROM kv WHERE k=?").bind(`pub/${e.id}`).first());
      if (published && now >= erase - UNPLAYED_WARN_MS && now < erase) { // one heads-up per erasure time (a reschedule is a new time, so it is a new heads-up)
        const flag = `unplayed-warn/${e.id}`, seen = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(flag).first<{ v: string }>();
        if (seen?.v !== String(erase)) { await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(flag, String(erase)).run(); await mailErasureHeadsUp(env as any, e, erase, now); }
      }
      if (now >= erase && !(await isHeld(env.DB, e.id))) {
        await erasePersonal(env, e.id, now, "unplayed", published ? { didNotStart: true } : undefined);
        if (published) {
          await env.DB.prepare("UPDATE engagement SET unplayed_ms=? WHERE id=? AND unplayed_ms IS NULL AND pack=0").bind(now, e.id).run();
          if ((await env.DB.prepare("SELECT pack FROM engagement WHERE id=?").bind(e.id).first<{ pack: number }>())?.pack === 0) await restoreCreditUses(env.DB, e.id, now); // a game that never started and closed: credit applied to it comes back
          await env.DB.prepare("DELETE FROM kv WHERE k=? OR k=?").bind(`ann/${e.id}`, `unplayed-warn/${e.id}`).run();
          await mailDataDeleted(env as any, e, now, { didNotStart: true });
        }
        purged++;
      }
    } catch { /* this game is tried again at the next tick */ }
  }
  return purged;
}

// ------------------------------------------------------------------------------------------------ the scheduled tick
/** Runs the lifecycle for engagements that still hold personal data. Bounded: at most 25 engagements, one report step each. */
export async function lifecycleTick(env: LifeEnv, now: number): Promise<{ checked: number; reportSteps: number; reportsDone: number; purged: number }> {
  const out = { checked: 0, reportSteps: 0, reportsDone: 0, purged: 0 };
  // paid (or cancelled) games that still hold personal data: guests, people on a list, waiting requests. A game nobody paid for is the "did not start" pass below.
  // 25 games per call, taken round and round by start time (a cursor in kv): when more than 25 games hold personal data at once, no game waits behind the same 25 for ever
  const SEL = "SELECT e.*, (SELECT COUNT(*) FROM participant p WHERE p.eid=e.id) AS npart FROM engagement e LEFT JOIN life l ON l.eid=e.id WHERE l.purged_ms IS NULL AND (e.pack IS NOT 0 OR e.cancelled_ms IS NOT NULL) AND (EXISTS (SELECT 1 FROM participant p WHERE p.eid=e.id) OR EXISTS (SELECT 1 FROM person q WHERE q.eid=e.id) OR EXISTS (SELECT 1 FROM waiting w WHERE w.eid=e.id))";
  const cv = String((await env.DB.prepare("SELECT v FROM kv WHERE k='life_cursor'").first<{ v: string }>())?.v ?? ""), cut = cv.indexOf("|"), cursorRound = cut > 0 ? Number(cv.slice(0, cut)) || 0 : Number(cv) || 0, cursorId = cut > 0 ? cv.slice(cut + 1) : ""; // where the last call stopped: (start round, game id), so games that start in the same round are all reached
  let rows: any[] = (await env.DB.prepare(SEL + " AND (e.start_round > ? OR (e.start_round = ? AND e.id > ?)) ORDER BY e.start_round, e.id LIMIT 25").bind(cursorRound, cursorRound, cursorId).all<any>()).results ?? [];
  if (rows.length < 25) rows = rows.concat((await env.DB.prepare(SEL + " AND (e.start_round < ? OR (e.start_round = ? AND e.id <= ?)) ORDER BY e.start_round, e.id LIMIT ?").bind(cursorRound, cursorRound, cursorId, 25 - rows.length).all<any>()).results ?? []);
  if (rows.length) await env.DB.prepare("INSERT INTO kv(k,v) VALUES('life_cursor',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(rows.length >= 25 ? `${rows[rows.length - 1].start_round}|${rows[rows.length - 1].id}` : "0").run();
  for (const e of rows) {
    out.checked++;
    await keepGameRecord(env.DB, e, now); // the game's settings, kept for ever without any personal data; refreshed at each pass so a later change of a rule is kept too
    try {
      if (e.cancelled_ms) { // a cancelled game: no report; the 23-hour clock runs from the cancel time
        await env.DB.prepare("INSERT INTO life(eid,end_ms,end_src) VALUES(?,?,'cancel') ON CONFLICT(eid) DO UPDATE SET end_ms=excluded.end_ms, end_src='cancel' WHERE life.purged_ms IS NULL").bind(e.id, e.cancelled_ms).run();
        if (now >= personalDeleteAt(e.cancelled_ms) && !(await isHeld(env.DB, e.id))) { await erasePersonal(env, e.id, now, "cancel", { didNotStart: false }); out.purged++; await mailDataDeleted(env as any, e, now); }
        continue;
      }
      let life = await env.DB.prepare("SELECT * FROM life WHERE eid=?").bind(e.id).first<any>();
      if (!life || life.end_src !== "phones") { // until phones confirm the end, the scheduled end (with the organizer's pauses) is the end, and is re-read each time
        const end = await endBoundMs(env, e);
        await env.DB.prepare("INSERT INTO life(eid,end_ms,end_src) VALUES(?,?,'schedule') ON CONFLICT(eid) DO UPDATE SET end_ms=excluded.end_ms WHERE life.end_src='schedule' AND life.purged_ms IS NULL").bind(e.id, end).run();
        life = await env.DB.prepare("SELECT * FROM life WHERE eid=?").bind(e.id).first<any>();
      }
      if (life && e.npart && now - roundMs(e.start_round) < 14 * 86_400_000) { // sales funnel (funnel.ts): a game with people in it has started once its time has come, and is completed once it has ended; each counted once
        if (roundMs(e.start_round) <= now && !(await isWaiting(env.DB, e))) await recordFun(env as any, e.org, "game_started", e.id, now, { size: e.cap });
        if (now >= life.end_ms) await recordFun(env as any, e.org, "game_completed", e.id, now, { size: e.cap });
      }
      if (!life || now < life.end_ms + REPORT_AFTER_MS) continue; // still being played
      if (claimPressOn(e)) await settlePressed(env as any, e, now); // a last claim nobody looked at again is settled before the log and the report
      await keepGameLog(env, e, life, now); // B26: the game log is saved the moment the game is over, before and apart from the report e-mail
      if (!e.npart) { // a game that was played with nobody joined (only a people list): no report to make; the list goes 23 hours after the end like everyone's data
        if (now >= personalDeleteAt(life.end_ms) && !(await isHeld(env.DB, e.id))) { await erasePersonal(env, e.id, now, "auto", { didNotStart: false }); out.purged++; await mailDataDeleted(env as any, e, now); }
        continue;
      }
      if (!life.report_ms && life.report_state !== "no-email") {
        out.reportSteps++;
        if (await reportStep(env, e, life, now)) { await env.DB.prepare("UPDATE life SET report_ms=?, report_state=COALESCE(report_state,'sent') WHERE eid=?").bind(now, e.id).run(); out.reportsDone++; }
        else await env.DB.prepare("UPDATE life SET tries=tries+1 WHERE eid=?").bind(e.id).run();
      }
      if (life.report_ms && now >= reportLinkUntil(life.end_ms) - 6 * 3_600_000 && now < reportLinkUntil(life.end_ms)) await remindReport(env, e, life, now);
      if (now >= personalDeleteAt(life.end_ms) && !(await isHeld(env.DB, e.id))) { await erasePersonal(env, e.id, now, "auto", { didNotStart: false }); out.purged++; await mailDataDeleted(env as any, e, now); } // an owner-set legal hold suspends this too
    } catch { /* this engagement is tried again at the next tick; the others still run */ }
  }
  // the permanent settings record (gamerecord.ts) also for the games the pass above does not look at (free and demo games), and for any game that has no record yet or whose ending is not in its record yet
  try {
    await ensureGameRecordTable(env.DB);
    const more = (await env.DB.prepare("SELECT e.*, (SELECT COUNT(*) FROM participant p WHERE p.eid=e.id) AS npart FROM engagement e LEFT JOIN game_record g ON g.eid=e.id LEFT JOIN life l ON l.eid=e.id WHERE e.pack IS NOT NULL AND (g.eid IS NULL OR (g.outcome IS NULL AND l.eid IS NOT NULL)) ORDER BY e.start_round DESC LIMIT 25").all<any>()).results ?? [];
    for (const e of more) await keepGameRecord(env.DB, e, now);
  } catch { /* tried again at the next tick */ }
  // games that did not start (nobody paid, or still a draft): guest data goes 23 hours after the game was MEANT to end; a published one is then closed ("This game did not start")
  try { out.purged += await unplayedPass(env, now); } catch { /* tried again at the next tick */ }
  // 1.8.4 (audit 1.8.3 L2): the credit-expiry timer runs whatever PAY_VIA_CONSOLE says (also "1" or an odd value): a credit already given must still lapse and be mailed on time.
  try { const c = await creditTick(env as any, now); (out as any).creditLapsed = c.lapsed; (out as any).creditMails = c.mailed; } catch { /* tried again at the next tick */ }
  // a game's Co-hosts (name + mobile) go 23 hours after it ends even when nobody ever joined, so no participant erasure ever ran for it
  try {
    const open = (await env.DB.prepare("SELECT DISTINCT eid FROM organizer_key WHERE kind='cohost' AND revoked=0 AND eid IS NOT NULL LIMIT 25").all<{ eid: string }>()).results ?? [];
    for (const k of open) {
      const g = await env.DB.prepare("SELECT * FROM engagement WHERE id=?").bind(k.eid).first<any>();
      const l = await env.DB.prepare("SELECT end_ms, purged_ms FROM life WHERE eid=?").bind(k.eid).first<any>();
      const endMs = !g ? 0 : g.cancelled_ms ? g.cancelled_ms : l?.end_ms ?? (await endBoundMs(env, g));
      if ((!g || l?.purged_ms || now >= personalDeleteAt(endMs)) && !(await isHeld(env.DB, k.eid))) await env.DB.prepare(eraseCohostsSql).bind(k.eid).run();
    }
  } catch { /* tried again at the next tick */ }
  // engagements whose participant rows are already gone (organizer erased early, or a hold was lifted since) but whose participants' audit part is still sealed: shred it once the 23 hours are over
  try {
    const late = (await env.DB.prepare("SELECT DISTINCT p.eid AS eid FROM audit_pii p JOIN life l ON l.eid=p.eid WHERE l.end_ms + ? <= ? AND NOT EXISTS (SELECT 1 FROM legal_hold h WHERE h.eid=p.eid) LIMIT 25").bind(PURGE_AFTER_MS, now).all<{ eid: string }>()).results ?? [];
    for (const x of late) await shredParticipantAudit(env as any, x.eid, now);
  } catch { /* tried again at the next tick */ }
  // a paid game that was played with nobody in it (no guests, no people list, nobody waiting) has no personal data to erase, but it still gets its end record, so the 365-day clock has a start
  try {
    const bare = (await env.DB.prepare("SELECT e.* FROM engagement e LEFT JOIN life l ON l.eid=e.id WHERE l.eid IS NULL AND e.pack IS NOT 0 AND e.cancelled_ms IS NULL AND NOT EXISTS (SELECT 1 FROM participant p WHERE p.eid=e.id) AND NOT EXISTS (SELECT 1 FROM person q WHERE q.eid=e.id) AND NOT EXISTS (SELECT 1 FROM waiting w WHERE w.eid=e.id) ORDER BY e.start_round LIMIT 25").all<any>()).results ?? [];
    for (const e of bare) { const end = await endBoundMs(env, e); if (now >= end) { await env.DB.prepare("INSERT OR IGNORE INTO life(eid,end_ms,end_src,purged_ms,report_state) VALUES(?,?,'schedule',?,'no-guests')").bind(e.id, end, now).run(); await eraseRoles(env, e.id, now); } } // this path marks the game erased without erasePersonal: its Host / Co-host rows go here
  } catch { /* tried again at the next tick */ }
  // Host / Co-host rows whose erasure failed earlier
  try { await roleErasePass(env, now); } catch { /* tried again at the next tick */ }
  // the mail log (recipient address and subject of mail sent) keeps nothing older than 3 days: forgotten every hour from THIS clock, not only when an organizer happens to visit; unsent mail gets one more try a day
  try {
    const h = new Date(now).toISOString().slice(0, 13), lastH = await env.DB.prepare("SELECT v FROM kv WHERE k='outbox_sweep_hour'").first<{ v: string }>();
    if (lastH?.v !== h) { await env.DB.prepare("INSERT INTO kv(k,v) VALUES('outbox_sweep_hour',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(h).run(); (out as any).outboxDropped = await purgeOutbox(env.DB, now); }
    const d = h.slice(0, 10), lastD = await env.DB.prepare("SELECT v FROM kv WHERE k='outbox_retry_day'").first<{ v: string }>();
    if (lastD?.v !== d) { await env.DB.prepare("INSERT INTO kv(k,v) VALUES('outbox_retry_day',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(d).run(); (out as any).outboxRetried = (await retryOutbox(env, now)).retried; }
  } catch { /* tried again at the next tick */ }
  // public-page visit records older than 365 days: rolled into anonymous per-day totals, then deleted (once a day, a few days of catch-up at a time)
  try {
    const d = new Date(now).toISOString().slice(0, 10), last = await env.DB.prepare("SELECT v FROM kv WHERE k='visit_sweep_day'").first<{ v: string }>();
    if (last?.v !== d) { await env.DB.prepare("INSERT INTO kv(k,v) VALUES('visit_sweep_day',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(d).run(); await sweepVisits(env, now); }
  } catch { /* tried again at the next tick */ }
  // a game already marked as deleted can receive new rows (someone opens the link later): each goes once it is as old as the deletion wait
  try {
    const late = (await env.DB.prepare("SELECT l.eid AS eid FROM life l WHERE l.purged_ms IS NOT NULL AND (EXISTS (SELECT 1 FROM participant p WHERE p.eid=l.eid AND p.joined_ms > l.purged_ms AND p.joined_ms <= ?1) OR EXISTS (SELECT 1 FROM waiting w WHERE w.eid=l.eid AND w.at_ms > l.purged_ms AND w.at_ms <= ?1) OR EXISTS (SELECT 1 FROM person q WHERE q.eid=l.eid AND q.added_ms > l.purged_ms AND q.added_ms <= ?1)) LIMIT 25").bind(now - PURGE_AFTER_MS).all<{ eid: string }>()).results ?? [];
    for (const x of late) if (!(await isHeld(env.DB, x.eid))) { await erasePersonal(env, x.eid, now, "auto"); out.purged++; }
  } catch { /* tried again at the next tick */ }
  // last: a deletion e-mail the mail service did not take is tried again (deletion.ts)
  try { await noticePass(env as any, now); } catch { /* tried again at the next tick */ }
  return out;
}

export { INVITE_CATEGORIES };
