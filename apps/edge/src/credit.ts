// Credit instead of refunds (docs/ROLES_AND_CONSOLE_SPEC_6.md, owner order 2026-10-08). THERE ARE NO REFUNDS.
//   - If the Organizer or a Host cancels a PAID game before its start time, what was paid stays with us as CREDIT for that Organizer's account. It is kept for 365 days
//     counted from the date of the original payment, until the end of day 365 in India time. Unused credit lapses then (no refund, no credit note). Cancelling an UNPAID game moves no money.
//   - A cancelled PAID game can be moved to any date within 365 days of the payment (cancel.ts reopenGame): its unused credit is then marked 'revived' (never listed, never spendable) and the game keeps its payment.
//   - A payment that arrives after a game was cancelled (or after it closed as "did not start") is kept the same way: it becomes credit, never a refund.
//   - Using credit: oldest-expiring first; credit < price is used up and the rest is still due (same game);
//     credit > price leaves the remainder active with the same expiry. Applying is atomic and idempotent (a game can never get more credit than its price; a credit never goes negative).
//   - Credit belongs to ONE organizer account (`org`).
//   - WO-23: this game has no route that SPENDS or LISTS credit any more (that was part of its own checkout). The ledger functions stay; the console does not use them yet.
//   - Money in this file is rupees with 2 decimals; every comparison is done in whole paise.
//   - E-mails (Organizer + Hosts only, once each per credit): on cancel/arrival, 30 days before the lapse, 3 days before, on use, on lapse.
// `expires_ms` is the instant the credit lapses: 00:00 IST at the START of day 366 (= the end of day 365 in India time). A credit is usable while now < expires_ms.
import { accountEmail } from "./emailkey";
import { HELD_CREDIT_LINE } from "./console-words";
import { sendMail, type PayEnv } from "./pay";
import { openText } from "./pii";
import type { D1, Env } from "./worker";
import { deskGames } from "./helpdesk";

/** 0018_credit_retention_clone.sql */
export const CREDIT_SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS credit (id TEXT PRIMARY KEY, org TEXT NOT NULL, payment_id TEXT, eid TEXT, kind TEXT NOT NULL DEFAULT 'cancel', total_inr REAL NOT NULL, remaining_inr REAL NOT NULL, lapsed_inr REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'INR', created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', is_test INTEGER NOT NULL DEFAULT 0, mail_created_ms INTEGER, mail30_ms INTEGER, mail3_ms INTEGER, mail_lapse_ms INTEGER)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS credit_payment ON credit (payment_id)`,
  `CREATE INDEX IF NOT EXISTS credit_org ON credit (org, status, expires_ms)`,
  `CREATE TABLE IF NOT EXISTS credit_use (id INTEGER PRIMARY KEY AUTOINCREMENT, credit_id TEXT NOT NULL, eid TEXT NOT NULL, amount_inr REAL NOT NULL, at_ms INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'applied', restored_ms INTEGER)`,
  `CREATE INDEX IF NOT EXISTS credit_use_eid ON credit_use (eid, status)`,
  `CREATE INDEX IF NOT EXISTS credit_use_credit ON credit_use (credit_id)`,
  `ALTER TABLE engagement ADD COLUMN unplayed_ms INTEGER`,
];

export const CREDIT_DAYS = 365;
const DAY = 86_400_000, IST = 19_800_000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const paise = (x: number) => Math.round(x * 100);
const randHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The instant a credit made by a payment at `paidMs` lapses: the start of the day after day 365 (counting the payment's own India-time date as day 0). */
export const creditExpiryMs = (paidMs: number): number => (Math.floor((paidMs + IST) / DAY) + CREDIT_DAYS + 1) * DAY - IST;
/** The India-time date a person is told ("14 Jun 2027"): the LAST day the credit can be used. */
export const creditLastDay = (expiresMs: number): string => new Date(expiresMs - 1).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
export const rs = (n: number, cur = "INR"): string => (cur === "USD" ? "US$" : "₹") + (Math.abs(n - Math.round(n)) < 0.005 ? Math.round(n).toLocaleString(cur === "USD" ? "en-US" : "en-IN") : n.toLocaleString(cur === "USD" ? "en-US" : "en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const gameName = (e: { id: string; config?: string | null }) => { try { return JSON.parse(e.config ?? "{}").name || e.id; } catch { return e.id; } };

export interface CreditRow { id: string; org: string; payment_id: string | null; eid: string | null; kind: string; total_inr: number; remaining_inr: number; lapsed_inr: number; currency: string; created_ms: number; expires_ms: number; status: string; is_test: number; mail_created_ms: number | null; mail30_ms: number | null; mail3_ms: number | null; mail_lapse_ms: number | null }

/** Every address that should hear about a game or a credit: the Organizer, then each Host who has an e-mail (nobody else ever has one). */
export async function teamEmails(env: PayEnv, org: string | null, eid: string | null): Promise<{ organizer: string | null; hosts: string[] }> {
  let organizer: string | null = null;
  try {
    if (org) organizer = await openText(env as any, (await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`orgmail/${org}`).first<{ v: string }>())?.v);
    if (!organizer && eid) { const c = await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eid}`).first<{ v: string }>(); organizer = c ? (JSON.parse(c.v).email as string) : null; }
    if (!organizer && org) { const c = await env.DB.prepare("SELECT v FROM kv WHERE k LIKE 'contact/%' AND substr(k,9) IN (SELECT id FROM engagement WHERE org=?) LIMIT 1").bind(org).first<{ v: string }>(); organizer = c ? (JSON.parse(c.v).email as string) : null; }
  } catch { /* no organizer address known */ }
  const hosts: string[] = [];
  if (org) for (const r of (await env.DB.prepare("SELECT hash, created_by, email_sealed FROM organizer_key WHERE org=? AND kind='host' AND revoked=0 AND expires_ms IS NULL AND (host_id IS NULL OR host_id=hash) AND email_sealed IS NOT NULL").bind(org).all<{ hash: string; created_by: string | null; email_sealed: string }>()).results ?? []) {
    if (r.created_by === "d" && !(eid && (await deskGames(env.DB, r.hash)).includes(eid))) continue; // a Help Desk helper hears only about their own games
    const x = await openText(env as any, r.email_sealed); if (x) hosts.push(x);
  }
  return { organizer, hosts };
}
/** Sends one mail to the Organizer and each Host (each address once). */
export async function mailTeam(env: PayEnv, org: string | null, eid: string | null, subject: string, text: string, now: number): Promise<void> {
  try {
    const tos = await teamEmails(env, org, eid), seen = new Set<string>();
    for (const to of [tos.organizer, ...tos.hosts]) { const t = accountEmail((to ?? "")); if (!t || seen.has(t)) continue; seen.add(t); await sendMail(env, env.DB, t, subject, text, now); }
  } catch { /* a mail is a courtesy; the money records are already written */ }
}

/** The rule for e-mails and pages: the cancel rule plus the owner's one refund sentence (1.9.3, WO-12, D-06 answer A). Keep equal to MONEYPENNY_CREDIT_LINE in console-words.ts. */
export const NO_REFUND_LINE = "A paid game can be cancelled until its start time. A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full.";

// ------------------------------------------------------------------------------------------------ making credit
/**
 * Turns money paid into credit (once per payment: the unique index on payment_id makes a second call return the first credit). Returns null when there is nothing to keep.
 * Valid for 365 days from the date of the ORIGINAL payment.
 */
export async function creditFromPayment(db: D1, p: { id: string; org?: string | null; amount: number; currency: string; paid_ms?: number | null; is_test?: number | null }, org: string, eid: string | null, now: number, kind: "cancel" | "late"): Promise<CreditRow | null> {
  const have = await db.prepare("SELECT * FROM credit WHERE payment_id=?").bind(p.id).first<CreditRow>();
  if (have) return have;
  if (!(p.amount > 0.004)) return null;
  const paidMs = p.paid_ms ?? now, exp = creditExpiryMs(paidMs), dead = exp <= now;
  const id = "cr_" + randHex(10);
  await db.prepare("INSERT OR IGNORE INTO credit(id,org,payment_id,eid,kind,total_inr,remaining_inr,lapsed_inr,currency,created_ms,expires_ms,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, org, p.id, eid, kind, r2(p.amount), dead ? 0 : r2(p.amount), dead ? r2(p.amount) : 0, p.currency, paidMs, exp, dead ? "expired" : "active", p.is_test ? 1 : 0).run();
  return (await db.prepare("SELECT * FROM credit WHERE payment_id=?").bind(p.id).first<CreditRow>()) ?? null;
}

/** Credit applied to one game so far (rupees). */
export async function creditAppliedFor(db: D1, eid: string): Promise<number> {
  return r2((await db.prepare("SELECT COALESCE(SUM(amount_inr),0) AS s FROM credit_use WHERE eid=? AND status='applied'").bind(eid).first<{ s: number }>())?.s ?? 0);
}
/** The uses of credit for one game with the source invoice numbers (for the invoice note). */
export async function creditUsesFor(db: D1, eid: string): Promise<{ credit_id: string; amount: number; invoice: string | null }[]> {
  const rows = (await db.prepare("SELECT cu.credit_id AS credit_id, SUM(cu.amount_inr) AS amount, (SELECT i.number FROM credit c JOIN invoice i ON i.payment_id=c.payment_id WHERE c.id=cu.credit_id) AS invoice FROM credit_use cu WHERE cu.eid=? AND cu.status='applied' GROUP BY cu.credit_id ORDER BY MIN(cu.id)").bind(eid).all<any>()).results ?? [];
  return rows.map((r: any) => ({ credit_id: r.credit_id, amount: r2(r.amount), invoice: r.invoice ?? null }));
}
/**
 * Puts credit used for a game back (the game was cancelled, or the extra part of a payment in progress). `keepInr` = how much of the use stays (default 0 = all comes back).
 * The credit returns to the SAME credit with the SAME expiry: cancelling can never stretch the 365 days. If that credit has lapsed meanwhile, it comes back as lapsed.
 * Returns what was put back, per credit.
 */
export async function restoreCreditUses(db: D1, eid: string, now: number, keepInr = 0): Promise<{ credit_id: string; amount: number }[]> {
  const out: { credit_id: string; amount: number }[] = [];
  let excess = paise(await creditAppliedFor(db, eid)) - paise(keepInr);
  if (excess <= 0) return out;
  const uses = (await db.prepare("SELECT id, credit_id, amount_inr FROM credit_use WHERE eid=? AND status='applied' ORDER BY id DESC").bind(eid).all<{ id: number; credit_id: string; amount_inr: number }>()).results ?? [];
  for (const u of uses) {
    if (excess <= 0) break;
    const amt = paise(u.amount_inr);
    if (amt > excess) { // the use is bigger than the excess: shrink it and give only the excess back (a game made smaller after credit was applied)
      const part = excess / 100;
      const shr = await db.prepare("UPDATE credit_use SET amount_inr=ROUND(amount_inr-?,2) WHERE id=? AND status='applied' AND CAST(ROUND(amount_inr*100) AS INTEGER)=?").bind(part, u.id, amt).run();
      if ((shr.meta?.changes ?? 0) === 0) continue;
      await db.prepare("UPDATE credit SET remaining_inr=CASE WHEN expires_ms>? THEN ROUND(remaining_inr+?,2) ELSE remaining_inr END, lapsed_inr=CASE WHEN expires_ms>? THEN lapsed_inr ELSE ROUND(lapsed_inr+?,2) END, status=CASE WHEN expires_ms>? THEN 'active' ELSE 'expired' END WHERE id=?")
        .bind(now, part, now, part, now, u.credit_id).run();
      out.push({ credit_id: u.credit_id, amount: r2(part) }); excess = 0; break;
    }
    const flip = await db.prepare("UPDATE credit_use SET status='restored', restored_ms=? WHERE id=? AND status='applied'").bind(now, u.id).run();
    if ((flip.meta?.changes ?? 0) === 0) continue;
    await db.prepare("UPDATE credit SET remaining_inr=CASE WHEN expires_ms>? THEN ROUND(remaining_inr+?,2) ELSE remaining_inr END, lapsed_inr=CASE WHEN expires_ms>? THEN lapsed_inr ELSE ROUND(lapsed_inr+?,2) END, status=CASE WHEN expires_ms>? THEN 'active' ELSE 'expired' END WHERE id=?")
      .bind(now, u.amount_inr, now, u.amount_inr, now, u.credit_id).run();
    out.push({ credit_id: u.credit_id, amount: r2(u.amount_inr) }); excess -= amt;
  }
  return out;
}

/** The account's usable credit right now, oldest-expiring first. */
export async function activeCredits(db: D1, org: string, cur: string, now: number): Promise<CreditRow[]> {
  return (await db.prepare("SELECT * FROM credit WHERE org=? AND currency=? AND status='active' AND expires_ms>? AND CAST(ROUND(remaining_inr*100) AS INTEGER)>0 ORDER BY expires_ms, created_ms, id").bind(org, cur, now).all<CreditRow>()).results ?? [];
}
export async function activeCreditSummary(db: D1, org: string, now: number): Promise<{ activeTotalInr: number; nextExpiryMs: number | null }> {
  const rows = await activeCredits(db, org, "INR", now);
  return { activeTotalInr: r2(rows.reduce((t, c) => t + c.remaining_inr, 0)), nextExpiryMs: rows.length ? rows[0]!.expires_ms : null };
}


// ------------------------------------------------------------------------------------------------ e-mails
const lapseDate = (c: { expires_ms: number }) => creditLastDay(c.expires_ms);
export async function mailCreditCreated(env: PayEnv, c: CreditRow, e: { id: string; org: string | null; config?: string | null }, why: "cancel" | "late", now: number): Promise<void> {
  const claim = await env.DB.prepare("UPDATE credit SET mail_created_ms=? WHERE id=? AND mail_created_ms IS NULL").bind(now, c.id).run();
  if ((claim.meta?.changes ?? 0) === 0) return; // one of each per credit
  const lines = why === "cancel"
    ? [c.expires_ms <= now ? `Your game "${gameName(e)}" (${e.id}) is cancelled. The credit from your payment of ${rs(c.total_inr, c.currency)} lapsed on ${lapseDate(c)}, 365 days after the payment, so there is nothing left to use.` : `Your game "${gameName(e)}" (${e.id}) is cancelled. Your payment of ${rs(c.total_inr, c.currency)} stays as credit until ${lapseDate(c)}. ${HELD_CREDIT_LINE}`]
    : [`A payment of ${rs(c.total_inr, c.currency)} arrived for the game "${gameName(e)}" (${e.id}) after it was cancelled or closed. It stays as credit until ${lapseDate(c)}. ${HELD_CREDIT_LINE}`];
  await mailTeam(env, c.org, c.eid ?? e.id, why === "cancel" ? `Your credit of ${rs(c.total_inr, c.currency)}: ${gameName(e)}` : `A payment became credit: ${gameName(e)}`, [...lines, NO_REFUND_LINE].join("\n\n"), now);
}

// ------------------------------------------------------------------------------------------------ the scheduled part
/** Lapses credit whose time is up and sends the 30-day, 3-day and lapse mails, each once per credit. Bounded and safe to repeat. No money moves, and no credit note is raised. */
export async function creditTick(env: PayEnv, now: number): Promise<{ lapsed: number; mailed: number }> {
  const db = env.DB, out = { lapsed: 0, mailed: 0 };
  const due = (await db.prepare("SELECT * FROM credit WHERE status='active' AND expires_ms<=? LIMIT 50").bind(now).all<CreditRow>()).results ?? [];
  for (const c of due) {
    const r = await db.prepare("UPDATE credit SET status='expired', lapsed_inr=ROUND(lapsed_inr+remaining_inr,2), remaining_inr=0 WHERE id=? AND status='active' AND expires_ms<=?").bind(c.id, now).run();
    if ((r.meta?.changes ?? 0) > 0) out.lapsed++;
  }
  const gone = (await db.prepare("SELECT * FROM credit WHERE status='expired' AND mail_lapse_ms IS NULL AND lapsed_inr>0 AND expires_ms<=? LIMIT 50").bind(now).all<CreditRow>()).results ?? [];
  for (const c of gone) {
    const claim = await db.prepare("UPDATE credit SET mail_lapse_ms=? WHERE id=? AND mail_lapse_ms IS NULL").bind(now, c.id).run();
    if ((claim.meta?.changes ?? 0) === 0) continue;
    await mailTeam(env, c.org, c.eid, `Your credit of ${rs(c.lapsed_inr, c.currency)} lapsed`, `Your credit of ${rs(c.lapsed_inr, c.currency)} lapsed on ${lapseDate(c)}, 365 days after the payment. Unused credit lapses at the end of day 365. You can see it under "Credit that lapsed" in Your account.`, now); out.mailed++;
  }
  const soon = (await db.prepare("SELECT * FROM credit WHERE status='active' AND expires_ms>? AND expires_ms<=? AND mail3_ms IS NULL AND CAST(ROUND(remaining_inr*100) AS INTEGER)>0 LIMIT 50").bind(now, now + 30 * DAY).all<CreditRow>()).results ?? [];
  for (const c of soon) {
    const three = c.expires_ms - now <= 3 * DAY;
    const col = three ? "mail3_ms" : "mail30_ms";
    if (!three && c.mail30_ms !== null) continue;
    const claim = await db.prepare(`UPDATE credit SET ${col}=? WHERE id=? AND ${col} IS NULL`).bind(now, c.id).run();
    if ((claim.meta?.changes ?? 0) === 0) continue;
    if (three && c.mail30_ms === null) await db.prepare("UPDATE credit SET mail30_ms=? WHERE id=? AND mail30_ms IS NULL").bind(now, c.id).run(); // the 3-day mail replaces the 30-day one when we are already that close
    await mailTeam(env, c.org, c.eid, `Your credit of ${rs(c.remaining_inr, c.currency)} lapses on ${lapseDate(c)}`, `Your credit of ${rs(c.remaining_inr, c.currency)} lapses on ${lapseDate(c)} (${three ? "in 3 days" : "in 30 days"}). ${HELD_CREDIT_LINE} After that date it lapses.`, now); out.mailed++;
  }
  return out;
}

export type { Env };
