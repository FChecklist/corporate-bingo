// ID-only joining (owner order, 1 Nov 2026; no name since 1.9.4, D-25 answer A): a person joins with a location and an Employee, Associate, Vendor or Member ID.
// No mobile number or e-mail address is asked for, taken or kept for taking part. An ID on the Organizer's list goes straight in; any other ID waits on the
// "People asking to join" screen until the Organizer, a Host or a Co-host confirms it. Off unless env.ID_ONLY === "1" (the Worker reads it once per request).
let on = false;
export const setIdOnly = (env: any) => { on = env?.ID_ONLY === "1"; };
export const idOnlyNow = () => on;
// D-25 answer A (owner, 23 Dec 2026; WO-14, Bingo 1.9.4): joining is by the ID only. With the switch on, a person whose ID is not on the list types the ID (and the location the
// approver reads); a name, a mobile number or an e-mail address is never asked for, and a name sent anyway is not kept (worker.ts, join route).
/** What a NEW game made without saying how people get in asks for (D-25 answer A, REG-S0424): the ID, never a mobile number. A game stored before this keeps its own meaning (no `verify` = mobile). */
export const NEW_GAME_VERIFY = "id" as const;
export const cleanPlace = (n: unknown): string | null => { const t = typeof n === "string" ? Array.from(n).filter((ch) => { const c = ch.codePointAt(0)!; return c >= 32 && c !== 127 && !(c >= 0x80 && c <= 0x9f) && !(c >= 0x200b && c <= 0x200f) && !(c >= 0x2028 && c <= 0x202e) && c !== 0xfeff && !"<>&\"".includes(ch); }).join("").replace(/\s+/g, " ").trim().slice(0, 60) : ""; return t.length >= 2 ? t.replace(/^[=+@\-]+/, "").trim() || null : null; };
