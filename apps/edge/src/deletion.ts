// Project CORP_TAMBOLA. Change CHG-CORP_TAMBOLA-20261230-S4ERASE (30 Dec 2026). Deleting participant data: three small rules kept in one place.
//   1. A finished game is not deleted by hand before its report e-mail has gone, because the report cannot be made afterwards.
//   2. Every deletion of participant data is written in the game's log.
//   3. The "your data has been deleted" e-mail is remembered as owed until the mail service has taken it, and tried again later if not.
// Nothing here holds a name, number or address: the owed-notice note keeps only a time and a fingerprint of each address already written to.
import { certText, readCert } from "./delcert";
import { appendAudit } from "./audit";
import { teamEmails } from "./credit";
import { endBoundMs, reportLinkUntil } from "./lifecycle";
import { sendMail } from "./pay";
import { getMode } from "./mode";
import { isPendingEmail } from "./payfirst";
import { isTestLogin } from "./testlogins";

/** Plain messages a person sees when a deletion has to wait for the report. */
export const REPORT_NOT_SENT = "The report e-mail for this game has not been sent yet, so nothing has been deleted. Please try again after the report e-mail has arrived.";
export const REPORT_NOT_SENT_CLOSE = "The report e-mail for one of your games has not been sent yet, so your account was not closed. Nothing has been deleted. Please try again after the report e-mail has arrived.";
export const reportNotSentSubject = (ids: string) => `Not deleted yet: participant data of ${ids}`;
export const reportNotSentBody = (ids: string) => `The report e-mail for ${ids} has not been sent yet, so nothing has been deleted. Please send your request again after the report e-mail has arrived.`;

/** True when a game is over, people took part, and its report e-mail is still to come. `startMs` = when the game started.
 *  A game that did not start (not paid), a cancelled game, a game with no e-mail address to send to, and a game whose report link has already closed (the report can no longer be opened) have nothing to wait for. */
export async function reportStillOwed(env: any, e: any, startMs: number, now: number): Promise<boolean> {
  if (!e || e.pack === 0 || e.cancelled_ms || now < startMs) return false;
  const n = await env.DB.prepare("SELECT COUNT(*) AS c FROM participant WHERE eid=?").bind(e.id).first();
  if (!n?.c) return false;
  const life = await env.DB.prepare("SELECT report_ms, report_state FROM life WHERE eid=?").bind(e.id).first();
  if (life?.report_ms || life?.report_state === "no-email") return false;
  const contact = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${e.id}`).first();
  if (!contact || !JSON.parse(contact.v).email) return false;
  return now < reportLinkUntil(await endBoundMs(env, e));
}

/** One row in the game's log saying that participant data was deleted, when, and by which route. The log never breaks the deletion. */
export async function recordErasure(env: any, eid: string, now: number, by: string): Promise<void> {
  try {
    const g = await env.DB.prepare("SELECT org FROM engagement WHERE id=?").bind(eid).first();
    await appendAudit(env, { eid, org: g?.org ?? null, actor: "system", event: "participant_data_deleted", target: null, status: 200, now, corr: "deletion", details: { by, atMs: now } });
  } catch { /* the deletion already happened */ }
}

export const NOTICE_MARK = "delnotice/";
export interface Notice { at: number; dns: boolean; done: string[]; n: number; next: number }
/** The "a notice is owed" note. It is written in the same database batch as the deletion, so it cannot be lost between the two. */
export const noticeStatement = (db: any, eid: string, now: number, didNotStart: boolean) =>
  db.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO NOTHING").bind(NOTICE_MARK + eid, JSON.stringify({ at: now, dns: didNotStart, done: [], n: 0, next: now } satisfies Notice));

const fingerprint = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);

export const NOTICE_TRIES = 8;

/** Sends an owed notice to the Organizer and each Host who has not had it yet. The note is claimed first (one compare-and-change in the database), so two jobs never send it at the same time.
 *  The next try waits longer each time (5 minutes, up to 6 hours); after NOTICE_TRIES tries the note is dropped. */
export async function deliverNotice(env: any, e: { id: string; org: string | null }, subject: string, text: string, now: number): Promise<void> {
  const key = NOTICE_MARK + e.id;
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(key).first();
  if (!row) return;
  const m = JSON.parse(row.v) as Notice;
  if (m.next > now) return;
  m.next = now + Math.min(6 * 3_600_000, 300_000 * 2 ** m.n);
  m.n++;
  const claim = await env.DB.prepare("UPDATE kv SET v=? WHERE k=? AND v=?").bind(JSON.stringify(m), key, row.v).run();
  if (!claim.meta?.changes) return; // another run has it
  const save = () => env.DB.prepare("UPDATE kv SET v=? WHERE k=?").bind(JSON.stringify(m), key).run();
  let all = false;
  try {
    const tos = await teamEmails(env, e.org, e.id);
    const cert = await readCert(env, e.id);
    if (cert) text += "\n\n" + certText(cert) + "\n\nYou can also download this certificate from the organiser page of the game."; // G-01
    const list = [...new Set([tos.organizer, ...tos.hosts].map((x) => String(x ?? "").trim().toLowerCase()).filter(Boolean))];
    const testMode = (await getMode(env)) === "TEST"; // in TEST mode an address off the owner's list is never written to, so there is nothing to try again
    all = list.length > 0;
    for (const to of list) {
      const who = await fingerprint(to);
      if (m.done.includes(who)) continue;
      // `secret`: a failed copy is not kept in the mail log, so only this note tries again (never two copies)
      const ok = isPendingEmail(to) || isTestLogin(to) ? true : await sendMail(env, env.DB, to, subject, text, now, { secret: true }).catch(() => false);
      if (ok || testMode) { m.done.push(who); await save(); } else all = false;
    }
  } catch { all = false; }
  if (all || m.n >= NOTICE_TRIES) await env.DB.prepare("DELETE FROM kv WHERE k=?").bind(key).run();
}
