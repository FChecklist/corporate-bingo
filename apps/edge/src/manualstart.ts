/* Project CORP_TAMBOLA (Corporate Bingo), version 1.11.0, change CHG-CORP_TAMBOLA-20261228-BGSTART, 28 Dec 2026.
   Manual Start (REG-S0427): the Organizer or a Host presses Start; the game then calls the numbers by itself.
   Only for games CREATED from MANUAL_START_FROM_MS on, and only when the Organizer chooses it. Every other game behaves exactly as before.

   How it works, in plain words:
   - The choice is one small record in the kv table ("mstart/<game>"). No new table and no new column.
   - While the game waits for the press, its start time is kept a few minutes ahead ("slid"), so no part of the service ever treats it as started,
     and no number can be worked out before the press.
   - Phones and the big screen are told to hold, with the same "locked" signal they already understand. Nothing in the phone program itself changes.
   - Pressing Start sets the real start: the first number comes about two minutes later.
   - If nobody presses Start within 24 hours of the planned time, the game starts by itself, so it can never wait for ever. The console says so.
   Only a paid (or waived, or demo) game slides: an unpaid game keeps the existing "pay before the start" rule. */
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { PAUSE_MAX_PARTICIPANTS } from "../../../packages/beacon/src/control";
import type { D1 } from "./worker";

export const MANUAL_START_FROM_MS = Date.UTC(2026, 11, 28, 18, 30); // 29 Dec 2026 00:00 IST, the release time of 1.11.0. If the deploy slips past it, move it.
export const manualStartAllowed = (e: { created_ms?: number | null; rehearsal_of?: string | null }): boolean => Number(e.created_ms) >= MANUAL_START_FROM_MS && !e.rehearsal_of;

export const START_MAX_PARTICIPANTS = PAUSE_MAX_PARTICIPANTS; // 2,000
export const CHOOSE_BEFORE_MS = 10 * 60_000; // phones that are already open ask at least once a minute, so they learn of the choice in time
export const PRESS_WINDOW_MS = 24 * 3_600_000;
const SLIDE_WHEN_MS = 10 * 60_000, SLIDE_TO_MS = 20 * 60_000; // the every-minute tick (or any request, at the latest 5 minutes later) keeps a waiting game ahead

export const START_LIMIT_MSG = `"You press Start" is for games of up to ${PAUSE_MAX_PARTICIPANTS.toLocaleString("en-US")} people. For a larger game choose "By itself at the time".`;
export const NOT_BEFORE_MSG = "The game cannot be started before its start time. To start earlier, change the start time first.";
export const CHOOSE_LATE_MSG = "This can be changed until 10 minutes before the start time.";
export const NOT_FOR_THIS_MSG = "This game starts by itself at its time.";

const GENESIS = 1692803367;
const roundMs = (r: number) => (GENESIS + (r - 1) * 3) * 1000;
const roundOfMs = (ms: number) => Math.floor((ms / 1000 - GENESIS) / 3) + 1;

/** planned: the start time the Organizer gave. at: the start round this file last wrote (so a change made elsewhere is noticed). go: when Start was pressed. */
export interface Mstart { planned: number; at: number; go?: number; by?: string }
export interface StartRow { id: string; start_round: number; cap: number; pack: number | null; created_ms?: number | null; rehearsal_of?: string | null; cancelled_ms?: number | null; unplayed_ms?: number | null }

export const mstartKey = (eid: string) => `mstart/${eid}`;
async function read(db: D1, eid: string): Promise<Mstart | null> {
  const r = await db.prepare("SELECT v FROM kv WHERE k=?").bind(mstartKey(eid)).first<{ v: string }>();
  if (!r) return null;
  try { const m = JSON.parse(r.v) as Mstart; return Number.isInteger(m.planned) && Number.isInteger(m.at) ? m : null; } catch { return null; }
}
const write = (db: D1, eid: string, m: Mstart) => db.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(mstartKey(eid), JSON.stringify(m));
const setRound = (db: D1, eid: string, r: number) => db.prepare("UPDATE engagement SET start_round=? WHERE id=?").bind(r, eid);
const forget = (db: D1, eid: string) => db.prepare("DELETE FROM kv WHERE k=?").bind(mstartKey(eid)).run();

/**
 * The state of a manual-start game, brought up to date: null when the game starts by itself. `waiting` = Start not pressed yet.
 * Changes `e.start_round` in place when it moves it, so the caller goes on with the true row. Games made before the release time cost no read at all.
 */
export async function startState(db: D1, e: StartRow, now: number): Promise<(Mstart & { waiting: boolean }) | null> {
  if (!manualStartAllowed(e)) return null;
  const m = await read(db, e.id);
  if (!m) return null;
  if (m.go !== undefined) return { ...m, waiting: false };
  if (e.cancelled_ms || e.unplayed_ms) return { ...m, waiting: true }; // a cancelled or closed game is left as it is
  if (e.start_round !== m.at) { m.planned = e.start_round; m.at = e.start_round; await write(db, e.id, m).run(); } // the time was changed (settings, a payment, a new date): that is the new plan
  if (e.cap > PAUSE_MAX_PARTICIPANTS) { await forget(db, e.id); return null; } // grown past the limit: it starts by itself
  if (now >= roundMs(m.planned) + PRESS_WINDOW_MS) { // nobody pressed for 24 hours: it starts by itself, a moment from now
    if (roundMs(e.start_round) <= now) { e.start_round = roundOfMs(now); await setRound(db, e.id, e.start_round).run(); }
    await forget(db, e.id);
    return null;
  }
  if (e.pack !== 0 && roundMs(e.start_round) - now <= SLIDE_WHEN_MS) {
    e.start_round = m.at = roundOfMs(now + SLIDE_TO_MS);
    await db.batch([setRound(db, e.id, e.start_round), write(db, e.id, m)]);
  }
  return { ...m, waiting: true };
}

/** The scheduled tick: every waiting game is kept ahead of the clock. Bounded and safe to repeat. */
export async function keepWaitingGames(db: D1, now: number): Promise<void> {
  const rows = (await db.prepare("SELECT e.* FROM kv k JOIN engagement e ON e.id=substr(k.k,8) WHERE k.k >= 'mstart/' AND k.k < 'mstart0' AND instr(k.v,'\"go\"')=0 AND e.cancelled_ms IS NULL AND e.unplayed_ms IS NULL ORDER BY e.start_round LIMIT 200").all<StartRow>()).results ?? [];
  for (const e of rows) { try { await startState(db, e, now); } catch { /* the next tick tries again */ } }
}

type Out = { status: number; body: Record<string, unknown> };

/** The Organizer's (or a Host's) choice: "manual" = I press Start, "auto" = by itself at the time. */
export async function chooseStart(db: D1, e: StartRow, mode: unknown, now: number, draft: boolean): Promise<Out> {
  if (mode !== "manual" && mode !== "auto") return { status: 400, body: { error: "Choose how the game starts." } };
  if (!manualStartAllowed(e)) return { status: 409, body: { error: NOT_FOR_THIS_MSG } };
  const m = await startState(db, e, now);
  if (m && !m.waiting) return { status: 409, body: { error: "The game has already started, so it can no longer be changed." } };
  if ((mode === "manual") === !!m) return { status: 200, body: { ok: true, startMode: mode } };
  const planned = m ? m.planned : e.start_round;
  // a published game: only while there is still time for open phones to learn of it
  if (!draft && roundMs(planned) - now < CHOOSE_BEFORE_MS) return { status: 409, body: { error: CHOOSE_LATE_MSG } };
  if (mode === "manual") {
    if (e.cap > PAUSE_MAX_PARTICIPANTS) return { status: 400, body: { error: START_LIMIT_MSG } };
    await write(db, e.id, { planned: e.start_round, at: e.start_round }).run();
  } else {
    await db.batch([setRound(db, e.id, planned), db.prepare("DELETE FROM kv WHERE k=?").bind(mstartKey(e.id))]);
  }
  return { status: 200, body: { ok: true, startMode: mode } };
}

/** Start. The first number is called GRACE_ROUNDS (about two minutes) after the press, the same lead a late payment gets. */
export async function pressStart(db: D1, e: StartRow, by: string, now: number): Promise<Out> {
  const m = await startState(db, e, now);
  if (!m) return { status: 409, body: { error: NOT_FOR_THIS_MSG } };
  const firstMs = () => roundMs(e.start_round + GRACE_ROUNDS);
  if (!m.waiting) return { status: 200, body: { ok: true, already: true, firstNumberMs: firstMs() } };
  if (e.pack === 0) return { status: 402, body: { error: "Pay for the game before starting it." } };
  if (now < roundMs(m.planned)) return { status: 409, body: { error: NOT_BEFORE_MSG, plannedStartMs: roundMs(m.planned) } };
  e.start_round = roundOfMs(now) + 1;
  await db.batch([setRound(db, e.id, e.start_round), write(db, e.id, { planned: m.planned, at: e.start_round, go: now, by })]);
  return { status: 200, body: { ok: true, firstNumberMs: firstMs() } };
}

/** What the game's "info" answer adds: the public hold signal, and (for the Organizer and Host) what they can do about it. */
export function startInfo(e: StartRow, m: (Mstart & { waiting: boolean }) | null, manager: boolean): Record<string, unknown> {
  if (!manualStartAllowed(e)) return {};
  return {
    ...(m?.waiting ? { locked: true, waitingStart: true, waitingFor: "organizer", controlUrl: null } : {}),
    ...(manager ? { manualStart: { on: !!m, waiting: !!m?.waiting, plannedStartMs: roundMs(m ? m.planned : e.start_round), windowHours: PRESS_WINDOW_MS / 3_600_000, maxPeople: PAUSE_MAX_PARTICIPANTS } } : {}),
  };
}
