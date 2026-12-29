/* Project CORP_TAMBOLA (Corporate Bingo), version 1.10.0, change CHG-CORP_TAMBOLA-20261228-BGCLAIM, 28 Dec 2026.
   Press-Claim rules (REG-S1298, S1434, S1436), for games CREATED from CLAIM_PRESS_FROM_MS on. Older games behave exactly as before.
   - A prize is won only by a card whose holder pressed the gold Claim button.
   - A claim counts only when it reaches the server before the next number is announced (the server's clock decides).
   - The server then works out the winners from the accepted claims, with the same public tie order the phones use.
   Winners are still decided by software: nobody can add, change or choose one here. */
import { hostCallOn } from "./hostcall";
import { HOST_CLAIM_MAX_MS, keysInPlay, linesFor, roundEid } from "../../../packages/beacon/src/config";
import { assignOrdinals } from "../../../packages/beacon/src/game";
import { callTimeMs, claimSchedule, drandRandomnessMany, recordWinners, schedule } from "./lifecycle";
import { makePrizeRows } from "./winners";
import type { Env } from "./worker";
import type { PiiEnv } from "./pii";

/** Set to take effect just after the planned deploy on 28 Dec 2026. If the deploy slips past this time, move it: it must not be earlier than the deploy. A game created before it keeps the automatic win. */
export const CLAIM_PRESS_FROM_MS = Date.UTC(2026, 11, 28, 5, 30); // 28 Dec 2026 11:00 IST
export const claimPressOn = (e: { created_ms?: number | null } | null | undefined): boolean => Number(e?.created_ms) >= CLAIM_PRESS_FROM_MS;

/** A closed claim window is settled a few seconds later, so a claim that arrived just in time has been stored first. */
export const SETTLE_GRACE_MS = 5_000;
export const CLAIM_LATE_MSG = "Too late: a claim must be pressed before the next number is called.";
export const CLAIM_TAKEN_MSG = "This prize has already been won.";

/** How long a claim that arrived in time, but could not be checked yet, keeps its arrival time (the phone sends it again every second). */
export const PENDING_MS = 60_000;
const pendingPrefix = (eid: string) => `press/${eid}/`;
const pendingKey = (eid: string, round: number, pattern: string, pid: string) => `${pendingPrefix(eid)}${round}/${pattern}/${pid}`;

/** The first arrival time of a claim still waiting to be checked, or null. */
export async function pendingSince(env: Env, eid: string, round: number, pattern: string, pid: string, idx: number, now: number): Promise<number | null> {
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(pendingKey(eid, round, pattern, pid)).first<{ v: string }>();
  if (!r) return null;
  const m = JSON.parse(r.v) as { at: number; idx: number };
  return m.idx === idx && now - m.at < PENDING_MS ? m.at : null;
}
/** Remembers that this claim arrived in time. The first arrival stays: a later retry never moves it. */
export async function markPending(env: Env, eid: string, round: number, pattern: string, pid: string, idx: number, at: number): Promise<void> {
  await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(pendingKey(eid, round, pattern, pid), JSON.stringify({ at, idx })).run();
}
export async function clearPending(env: Env, eid: string, round: number, pattern: string, pid: string): Promise<void> {
  await env.DB.prepare("DELETE FROM kv WHERE k=?").bind(pendingKey(eid, round, pattern, pid)).run();
}
/** "round/pattern" -> the earliest call index still waiting to be checked: no line may be given to that call or a later one yet. */
async function waitingFrom(env: Env, eid: string, now: number): Promise<Map<string, number>> {
  const from = pendingPrefix(eid);
  const rows = (await env.DB.prepare("SELECT k, v FROM kv WHERE k >= ? AND k < ?").bind(from, from.slice(0, -1) + "0").all<{ k: string; v: string }>()).results ?? [];
  const out = new Map<string, number>();
  for (const r of rows) {
    const m = JSON.parse(r.v) as { at: number; idx: number };
    if (now - m.at >= PENDING_MS) continue;
    const [round, pattern] = r.k.slice(from.length).split("/"), key = `${round}/${pattern}`;
    out.set(key, Math.min(out.get(key) ?? m.idx, m.idx));
  }
  return out;
}

/** Beacon rounds already known to be stored, per database, so a poll that finds nothing new costs no extra reads. */
const stored = new WeakMap<object, Set<string>>();
/** Keeps the public random values of the calls made so far stored, a few at a time, from the results polls the phones already make.
    A claim then needs to fetch only the newest one or two, so it is checked on its first arrival. */
export async function warmRandomness(env: Env, e: any, nowRound: number): Promise<void> {
  let have = stored.get(env.DB as object);
  if (!have) stored.set(env.DB as object, (have = new Set()));
  const sch = await schedule(env, e), at = await claimSchedule(env, e), want: number[] = [];
  for (let round = 1; round <= sch.cfg.rounds && want.length < 12; round++) {
    for (let k = 0; k < 75 && want.length < 12; k++) {
      const br = at(round, k);
      if (br === null || br > nowRound) break;
      if (!have.has(`${e.id}:${br}`)) want.push(br);
    }
  }
  if (!want.length || !(await drandRandomnessMany(env.DB, want))) return; // a value not out yet is asked for at the next poll
  if (have.size > 20_000) have.clear();
  for (const br of want) have.add(`${e.id}:${br}`);
}

/** The moment the claim window of call `idx` (0-based) closes: when the next number is announced; after the last number, one gap later. Null when that call never happens. */
export async function claimClosesMs(env: Env, e: any, round: number, idx: number, sch: Awaited<ReturnType<typeof schedule>>): Promise<number | null> {
  const next = idx < 74 ? await callTimeMs(env, e, round, idx + 1, sch) : null;
  if (hostCallOn(e) && idx < 74) { // closes at the next press, at the latest HOST_CLAIM_MAX_MS after this number; an ended game closes it one gap later
    const at = await callTimeMs(env, e, round, idx, sch);
    if (at !== null && next !== null) return Math.min(next, at + HOST_CLAIM_MAX_MS);
    if (at !== null && (sch.st?.stopRound ?? null) === null) return at + HOST_CLAIM_MAX_MS;
  }
  if (next !== null) return next;
  const own = await callTimeMs(env, e, round, idx, sch);
  return own === null ? null : own + Number(e.call_seconds) * 1000;
}

/** Fills every prize line that has a claim whose window has closed. Safe to call at any time and more than once: a line once filled never changes. */
export async function settlePressed(env: Env & PiiEnv, e: any, now: number): Promise<number> {
  if (!claimPressOn(e)) return 0;
  const eid = e.id as string;
  const claims = (await env.DB.prepare("SELECT c.pid AS pid, c.pattern AS pattern, c.round AS round, c.idx AS idx FROM claim c LEFT JOIN seat s ON s.eid=c.eid AND s.pid=c.pid WHERE c.eid=? AND COALESCE(s.blocked,0)=0 ORDER BY c.round, c.idx, c.pid").bind(eid).all<{ pid: string; pattern: string; round: number; idx: number }>()).results ?? [];
  if (!claims.length) return 0;
  const done = (await env.DB.prepare("SELECT pattern, ordinal, round, pids FROM settled WHERE eid=?").bind(eid).all<{ pattern: string; ordinal: number; round: number; pids: string }>()).results ?? [];
  const sch = await schedule(env, e), waiting = await waitingFrom(env, eid, now);
  let filled = 0;
  for (let round = 1; round <= sch.cfg.rounds; round++) {
    for (const key of keysInPlay(sch.cfg.rewards)) {
      const mine = done.filter((x) => x.round === round && x.pattern === key);
      const open = linesFor(sch.cfg.rewards, key).map((l) => l.ordinal).filter((o) => !mine.some((x) => x.ordinal === o));
      if (!open.length) continue;
      const winners = new Set(mine.flatMap((x) => JSON.parse(x.pids) as string[])); // a card wins a prize once
      const groups = new Map<number, string[]>();
      for (const c of claims) {
        if (c.round !== round || c.pattern !== key || winners.has(c.pid) || c.idx >= (waiting.get(`${round}/${key}`) ?? Infinity)) continue;
        const closes = await claimClosesMs(env, e, round, c.idx, sch);
        if (closes === null || now < closes + SETTLE_GRACE_MS) continue;
        const g = groups.get(c.idx); if (g) g.push(c.pid); else groups.set(c.idx, [c.pid]);
      }
      for (const w of assignOrdinals(roundEid(eid, round), key, [...groups.entries()], open, round)) {
        // the winners record and the prize rows first, the "settled" mark last: a passing database fault leaves the line open and the next call repairs it
        await recordWinners(env, e, eid, [{ pattern: key, ordinal: w.ordinal, round, idx: w.idx, pids: w.pids }], now, "phones", true);
        await makePrizeRows(env, eid, round, key, w.ordinal, w.pids, true);
        const ins = await env.DB.prepare("INSERT OR IGNORE INTO settled(eid,pattern,ordinal,round,idx,pids) VALUES(?,?,?,?,?,?)").bind(eid, key, w.ordinal, round, w.idx, JSON.stringify(w.pids)).run();
        filled += ins.meta?.changes ?? 0;
      }
    }
  }
  return filled;
}

/** True when every line of this prize in this round is already won. */
export async function prizeTaken(env: Env, eid: string, rewards: Parameters<typeof linesFor>[0], pattern: any, round: number): Promise<boolean> {
  const n = (await env.DB.prepare("SELECT COUNT(*) AS c FROM settled WHERE eid=? AND pattern=? AND round=?").bind(eid, pattern, round).first<{ c: number }>())?.c ?? 0;
  const lines = linesFor(rewards, pattern).length;
  return lines > 0 && n >= lines;
}
