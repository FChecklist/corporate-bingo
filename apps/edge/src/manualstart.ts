/* Project CORP_TAMBOLA (Corporate Bingo), version 1.11.0, change CHG-CORP_TAMBOLA-20261228-BGSTART, 28 Dec 2026.
   Manual Start (REG-S0427): the Organizer or a Host presses Start; the game then calls the numbers by itself.
   Only for games CREATED from MANUAL_START_FROM_MS on, and only when the Organizer chooses it. Every other game behaves exactly as before.

   How it works, in plain words:
   - The choice is one small record in the kv table ("mstart/<game>"). No new table and no new column.
   - The game's start time stays the time the Organizer gave. Nothing moves it until Start is pressed, so every screen shows and saves that time.
   - While the game waits, the service's own schedule holds no calls at all, and phones and the big screen are told to hold with the "locked" signal
     they already understand. Nothing in the phone program itself changes.
   - Pressing Start sets the real start: the first number comes about two minutes later.
   - A game nobody starts is closed as never started 24 hours after its time, the same way Corporate Housie does it: nothing is started by the system,
     the payment is left as it is, and guests' data is auto-deleted on the usual clock.
   An unpaid game keeps the existing "pay before the start" screens and messages. */
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { PAUSE_MAX_PARTICIPANTS } from "../../../packages/beacon/src/control";
import type { D1 } from "./worker";

export const MANUAL_START_FROM_MS = Date.UTC(2026, 11, 28, 18, 30); // 29 Dec 2026 00:00 IST, the release time of 1.11.0. If the deploy slips past it, move it.
export const manualStartAllowed = (e: { created_ms?: number | null; rehearsal_of?: string | null }): boolean => Number(e.created_ms) >= MANUAL_START_FROM_MS && !e.rehearsal_of;

export const START_MAX_PARTICIPANTS = PAUSE_MAX_PARTICIPANTS; // 2,000
export const CHOOSE_BEFORE_MS = 10 * 60_000; // phones that are already open ask at least once a minute, so they learn of the choice in time
export const NEVER_STARTED_MS = 24 * 3_600_000; // the same as Corporate Housie

export const START_LIMIT_MSG = `"You press Start" is for games of up to ${PAUSE_MAX_PARTICIPANTS.toLocaleString("en-US")} people. For a larger game choose "By itself at the time".`;
export const NOT_BEFORE_MSG = "The game cannot be started before its start time. To start earlier, change the start time first.";
export const CHOOSE_LATE_MSG = "This can be changed until 10 minutes before the start time.";
export const NOT_FOR_THIS_MSG = "This game starts by itself at its time.";
export const STARTED_MSG = "The game has already started, so it can no longer be changed.";
export const NOT_STARTED_MSG = "The game has not started yet.";
export const CLOSED_MSG = "Nobody pressed Start within 24 hours, so this game is closed as never started.";
export const CHANGED_MSG = "The game was just changed. Please try again.";

const GENESIS = 1692803367;
const roundMs = (r: number) => (GENESIS + (r - 1) * 3) * 1000;
const roundOfMs = (ms: number) => Math.floor((ms / 1000 - GENESIS) / 3) + 1;

export interface StartRow { id: string; start_round: number; cap: number; pack: number | null; created_ms?: number | null; rehearsal_of?: string | null; cancelled_ms?: number | null; unplayed_ms?: number | null }
/** waiting: Start not pressed. open: it can still be pressed (not yet closed as never started). */
export interface StartState { waiting: boolean; open: boolean }

export const mstartKey = (eid: string) => `mstart/${eid}`;
const WAITING = "{}"; // the stored record until Start is pressed; after it: {"go": time, "by": role}

/** True while a game that was to be started by a press has not been. Games made before the release time cost no read at all. */
export async function isWaiting(db: D1, e: { id: string; created_ms?: number | null; rehearsal_of?: string | null }): Promise<boolean> {
  if (!manualStartAllowed(e)) return false;
  return (await db.prepare("SELECT v FROM kv WHERE k=?").bind(mstartKey(e.id)).first<{ v: string }>())?.v === WAITING;
}

/**
 * The state of a manual-start game, or null when the game starts by itself. The game's row and its record are read in ONE query, so they belong together,
 * and the fresh values are put on `e` (a press may have moved the start between two reads). Reads only: nothing is ever written here.
 */
export async function startState(db: D1, e: StartRow, now: number): Promise<StartState | null> {
  if (!manualStartAllowed(e)) return null;
  const r = await db.prepare("SELECT k.v AS v, g.start_round AS start_round, g.cap AS cap, g.pack AS pack, g.cancelled_ms AS cancelled_ms, g.unplayed_ms AS unplayed_ms FROM kv k JOIN engagement g ON g.id=? WHERE k.k=?")
    .bind(e.id, mstartKey(e.id)).first<{ v: string; start_round: number; cap: number; pack: number | null; cancelled_ms: number | null; unplayed_ms: number | null }>();
  if (!r) return null;
  const { v, ...row } = r;
  Object.assign(e, row);
  const waiting = v === WAITING;
  return { waiting, open: waiting && !e.cancelled_ms && !e.unplayed_ms && now < roundMs(e.start_round) + NEVER_STARTED_MS };
}

type Out = { status: number; body: Record<string, unknown> };

/** The Organizer's (or a Host's) choice: "manual" = I press Start, "auto" = by itself at the time. The start time is never touched. */
export async function chooseStart(db: D1, e: StartRow, mode: unknown, now: number, draft: boolean): Promise<Out> {
  if (mode !== "manual" && mode !== "auto") return { status: 400, body: { error: "Choose how the game starts." } };
  if (!manualStartAllowed(e)) return { status: 409, body: { error: NOT_FOR_THIS_MSG } };
  const m = await startState(db, e, now);
  if (m && !m.waiting) return { status: 409, body: { error: STARTED_MSG } };
  if ((mode === "manual") === !!m) return { status: 200, body: { ok: true, startMode: mode } };
  // a published game: only while there is still time for open phones to learn of it
  if (!draft && roundMs(e.start_round) - now < CHOOSE_BEFORE_MS) return { status: 409, body: { error: CHOOSE_LATE_MSG } };
  if (mode === "manual") {
    if (e.cap > PAUSE_MAX_PARTICIPANTS) return { status: 400, body: { error: START_LIMIT_MSG } };
    // written only if the game is still as it was read; a record already there (a choice or a press) is never overwritten
    await db.prepare("INSERT OR IGNORE INTO kv(k,v) SELECT ?, ? FROM engagement WHERE id=? AND start_round=? AND cap=?").bind(mstartKey(e.id), WAITING, e.id, e.start_round, e.cap).run();
  } else {
    await db.prepare("DELETE FROM kv WHERE k=? AND v=? AND EXISTS (SELECT 1 FROM engagement WHERE id=? AND start_round=?)").bind(mstartKey(e.id), WAITING, e.id, e.start_round).run(); // a press is never erased
  }
  const after = await startState(db, e, now);
  if (after && !after.waiting) return { status: 409, body: { error: STARTED_MSG } };
  if ((mode === "manual") !== !!after) return { status: 409, body: { error: CHANGED_MSG } };
  return { status: 200, body: { ok: true, startMode: mode } };
}

/** Start. The first number is called GRACE_ROUNDS (about two minutes) after the press, the same lead a late payment gets. */
export async function pressStart(db: D1, e: StartRow, by: string, now: number): Promise<Out> {
  const m = await startState(db, e, now);
  if (!m) return { status: 409, body: { error: NOT_FOR_THIS_MSG } };
  const firstMs = () => roundMs(e.start_round + GRACE_ROUNDS);
  if (!m.waiting) return { status: 200, body: { ok: true, already: true, firstNumberMs: firstMs() } };
  if (e.pack === 0) return { status: 402, body: { error: "Pay for the game before starting it." } };
  const planned = e.start_round;
  if (now < roundMs(planned)) return { status: 409, body: { error: NOT_BEFORE_MSG, plannedStartMs: roundMs(planned) } };
  if (!m.open) return { status: 409, body: { error: CLOSED_MSG } };
  const next = roundOfMs(now) + 1, go = JSON.stringify({ go: now, by });
  // one transaction, each write on condition: the record only if the game still has the planned time, the time only if the record is this press
  await db.batch([
    db.prepare("UPDATE kv SET v=? WHERE k=? AND v=? AND EXISTS (SELECT 1 FROM engagement WHERE id=? AND start_round=? AND pack IS NOT 0 AND cancelled_ms IS NULL AND unplayed_ms IS NULL)").bind(go, mstartKey(e.id), WAITING, e.id, planned),
    db.prepare("UPDATE engagement SET start_round=? WHERE id=? AND start_round=? AND EXISTS (SELECT 1 FROM kv WHERE k=? AND v=?)").bind(next, e.id, planned, mstartKey(e.id), go),
  ]);
  const after = await startState(db, e, now);
  if (!after || after.waiting) return { status: 409, body: { error: CHANGED_MSG } };
  return { status: 200, body: { ok: true, firstNumberMs: firstMs() } };
}

/** The hold signal is for a paid game that waits: an unpaid one keeps the existing "payment pending" screens. */
export const holding = (e: StartRow, m: StartState | null): boolean => !!m?.waiting && e.pack !== 0;

/** What the game's "info" answer adds: the hold signal, and (for the Organizer and Host) what they can do about it. */
export function startInfo(e: StartRow, m: StartState | null, manager: boolean): Record<string, unknown> {
  if (!manualStartAllowed(e)) return {};
  return {
    ...(holding(e, m) ? { locked: true, waitingStart: true, waitingFor: "organizer", controlUrl: null } : {}),
    ...(manager ? { manualStart: { on: !!m, waiting: !!m?.waiting, closed: !!m?.waiting && !m.open, plannedStartMs: roundMs(e.start_round), windowHours: NEVER_STARTED_MS / 3_600_000, maxPeople: PAUSE_MAX_PARTICIPANTS } } : {}),
  };
}
