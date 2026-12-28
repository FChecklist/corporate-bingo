/* Project CORP_TAMBOLA (Corporate Bingo), version 1.12.0, change CHG-CORP_TAMBOLA-20261229-BGHOSTPAUSE, 29 Dec 2026.
   Host Pause and Resume (REG-S1292): a Host pauses and resumes with a key made in the Host's own browser, approved once by the Organizer.
   The Host key can never end the game. Only for games CREATED from HOST_PAUSE_FROM_MS on; every other game behaves exactly as before. */
export const HOST_PAUSE_FROM_MS = Date.UTC(2026, 11, 29, 0, 30); // 29 Dec 2026 06:00 IST. If the deploy slips past it, move it.
export const hostPauseAllowed = (e: { created_ms?: number | null }): boolean => Number(e.created_ms) >= HOST_PAUSE_FROM_MS;
