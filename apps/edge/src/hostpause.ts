/* Project CORP_TAMBOLA (Corporate Bingo), version 1.12.0, change CHG-CORP_TAMBOLA-20261229-BGHOSTPAUSE, 29 Dec 2026.
   Host Pause and Resume (REG-S1292): a Host pauses and resumes with a key made in the Host's own browser, approved once by the Organizer.
   The Host key can never end the game. Only for games CREATED from HOST_PAUSE_FROM_MS on; every other game behaves exactly as before. */
import type { D1 } from "./worker";
export const HOST_PAUSE_FROM_MS = Date.UTC(2026, 11, 29, 6, 30); // 29 Dec 2026 12:00 IST. If the deploy slips past it, move it.
export const hostPauseAllowed = (e: { created_ms?: number | null }): boolean => Number(e.created_ms) >= HOST_PAUSE_FROM_MS;

/* Which Host a key belongs to, kept when the key is offered or registered, so a removed Host can be refused when a message arrives.
   Nothing already in the control file is touched, so phones keep reading the whole log. */
export interface HostRef { hid: string; org: string; by?: string }
export const hostKeyByKey = (eid: string) => `hostkeyby/${eid}`; // who owns the approved Host key
export const mainKeyByKey = (eid: string) => `mainkeyby/${eid}`; // set only when a Host's browser registered the main key
export async function hostOnTeam(db: D1, ref: HostRef): Promise<boolean> {
  // a key made by the master console is replaced at each sign-in: the person counts while any key of theirs is live
  const r = ref.by
    ? await db.prepare("SELECT 1 AS x FROM organizer_key WHERE org=? AND kind='host' AND revoked=0 AND created_by=? LIMIT 1").bind(ref.org, ref.by).first()
    : await db.prepare("SELECT 1 AS x FROM organizer_key WHERE hash=? AND kind='host' AND revoked=0").bind(ref.hid).first();
  return !!r;
}
/** The stored owner under `k`, checked. `whenNone` is the answer when nothing is stored. */
export async function storedHostOnTeam(db: D1, k: string, whenNone: boolean): Promise<boolean> {
  const row = await db.prepare("SELECT v FROM kv WHERE k=?").bind(k).first<{ v: string }>();
  return row ? hostOnTeam(db, JSON.parse(row.v) as HostRef) : whenNone;
}
