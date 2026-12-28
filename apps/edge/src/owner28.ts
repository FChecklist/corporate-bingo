// Project: CORP_TAMBOLA (Corporate Bingo) | v1.10.3 | 28 Dec 2026 | Purpose: the rules that apply only to games MADE from the release time below on.
// Why a time gate: a game already made keeps the rules its Organizer set it up with, and nothing stored is rewritten or deleted.
//   - a new game (not a demo) is by invitation and people give an ID only; an ID that is not on the list types a name and a location and waits for a yes;
//   - nobody can change or take away a winner, and removing a person does not stop a prize already won from being handed over.

/** 28 Dec 2026, 20:00 IST. */
export const OWNER28_FROM_MS = Date.UTC(2026, 11, 28, 14, 30);
/** The version recorded when a person agrees to the ID-joining wording (consent-text.json K4ID). Older wordings and versions stay as they are. */
export const ID_CONSENT_VERSION = "2026-12-28-id";

// Test-only switch: the older tests make open and mobile games. Only tests/runner-preload.ts sets it; no setting, secret or request can.
const off = (): boolean => (globalThis as { __OWNER28_OFF?: boolean }).__OWNER28_OFF === true;

/** Was this game made under the new rules? */
export const owner28On = (e: { created_ms?: number | null } | null | undefined): boolean => !off() && Number(e?.created_ms) >= OWNER28_FROM_MS;

/** Is this a new ID game by invitation (the only kind a new real game can be)? A demo game that is open or uses mobile numbers is not. */
export const idGate = (e: { created_ms?: number | null; closed?: number | null; config?: string | null } | null | undefined): boolean => {
  if (!owner28On(e) || !e?.closed) return false;
  try { return (e.config ? JSON.parse(e.config) : {}).verify === "id"; } catch { return false; }
};

export const INVITE_ONLY_MSG = "This game is by invitation only. Your ID list decides who can join, so \"anyone with the link\" is not available.";
export const ID_ONLY_MSG = "In this game people join with just the ID asked for: an Employee, Associate, Vendor or Member ID or an Email ID. A mobile number is not asked for.";
export const NAME_PLACE_MSG = "Your ID is not on the list. Please type your name and your location, so the Organizer can confirm it is you.";
export const WINNER_FIXED_MSG = "Nobody can change a winner.";

/** The refusal for a request that asks for anything but an invitation-only, ID-only game; null when it asks for nothing of the kind. */
export function inviteOnlyError(b: any): { error: string; code: string } | null {
  if (b?.whoCanJoin !== undefined && b.whoCanJoin !== "list") return { error: INVITE_ONLY_MSG, code: "invite-only" };
  if (b?.closed !== undefined && b.closed !== true && b.closed !== 1) return { error: INVITE_ONLY_MSG, code: "invite-only" };
  if (b?.verify !== undefined && b.verify !== "id") return { error: ID_ONLY_MSG, code: "id-only" };
  return null;
}
