/* Project CORP_TAMBOLA (Corporate Bingo), version 1.11.1, change CHG-CORP_TAMBOLA-20261228-ND, 28 Dec 2026.
   REG-S0432: Bingo is sold in the USA, so games made from the release time below call the numbers with a US English voice.
   A game made before it keeps the voice it was made with (Indian English). Nothing stored is changed; it is only a hint to the phone. */

/** 29 Dec 2026, 00:15 IST. A gate of its own (version.json holds the real release time). If the deploy slips past it, move it. */
export const US_VOICE_FROM_MS = Date.UTC(2026, 11, 28, 18, 45);
/** Was this game made after the US voice release? */
export const usVoiceOn = (e: { created_ms?: number | null } | null | undefined): boolean => Number(e?.created_ms) >= US_VOICE_FROM_MS;
