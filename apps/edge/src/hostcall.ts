/* Project CORP_TAMBOLA (Corporate Bingo), version 1.13.0, change CHG-CORP_TAMBOLA-20261229-BGHOSTCALL, 29 Dec 2026.
   Host-called play (REG-S1290): the Host or the Organizer presses for each next number, with either way of starting. Ported from Corporate Housie.

   How it works, in plain words:
   - The choice is the game setting callMode = "host". Only games CREATED from HOST_CALL_FROM_MS on can have it, up to HOST_CALL_MAX people (the rule is 1,000; 100 on the free Workers plan). Every other game behaves exactly as before.
   - A press is a signed message in the same control file that already carries Pause and Resume. It names a public random round that does not exist yet,
     so the press decides only WHEN the next number comes, never which number.
   - A page saved on a phone before this version does not understand presses. It is told to hold and cannot join, so it never shows numbers nobody called. */
import { HOST_CALL_MAX } from "../../../packages/beacon/src/config";

export const HOST_CALL_FROM_MS = Date.UTC(2026, 11, 29, 6, 30); // 29 Dec 2026 12:00 IST. If the deploy slips past it, move it: it must not be earlier than the deploy.
export const hostCallAllowed = (e: { created_ms?: number | null; rehearsal_of?: string | null }): boolean => Number(e.created_ms) >= HOST_CALL_FROM_MS && !e.rehearsal_of;
/** True for a host-called game. */
export function hostCallOn(e: { created_ms?: number | null; rehearsal_of?: string | null; config?: string | null }): boolean {
  if (!hostCallAllowed(e) || !e.config) return false;
  try { return JSON.parse(e.config).callMode === "host"; } catch { return false; }
}
/** A host-called game whose presses stop (and was not ended) is treated as over this long after the last one, so its report and erasure still happen. */
export const HOST_IDLE_MS = 24 * 3_600_000;
export { HOST_CALL_MAX };
export const HOST_CALL_NOT_HERE_MSG = "Calling the numbers yourself is not available for this game.";
export const HOST_CALL_LATE_MSG = "Who calls the numbers can be changed until 10 minutes before the start time.";
export const RELOAD_MSG = "Please reload this page to join this game.";
/** How a host-called game ended, in plain words, from the numbers really pressed for (never from the schedule). */
export function hostEndWords(called: number, rounds: number, stopped: boolean, everyPrize: boolean): string {
  const n = called === 1 ? "1 number" : `${called} numbers`;
  if (stopped) return `The organizer ended the game after ${n} had been called.`;
  if (called >= 75 * rounds) return rounds > 1 ? `All 75 numbers of all ${rounds} rounds were called.` : "All 75 numbers were called.";
  if (everyPrize) return `Every prize was awarded, so the game ended after ${n} had been called.`;
  return called ? `The game was closed after ${n} had been called: no further number was pressed for.` : "The game was closed without any number being called: nobody pressed for one.";
}
export const CHOOSE_BEFORE_MS = 10 * 60_000; // the same as the choice of how the game starts
