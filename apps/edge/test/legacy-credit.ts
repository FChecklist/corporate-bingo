// TEST FIXTURE ONLY (WO-23). Copied from src/credit.ts as it was before the own checkout was removed: spending and listing credit. No production code does either now.
// It is kept here because credit made or spent BEFORE the removal is still cancelled, moved, lapsed and mailed by production code, and those tests need it.
import { PACKS, price } from "../../../packages/shared/src/pricing";
import { accountEmail } from "../src/emailkey";
import { fulfil, sendMail, type PayEnv } from "../src/pay";
import { openText } from "../src/pii";
import { orgIsTest, testFlag } from "../src/mode";
import { activeCredits, creditAppliedFor, creditLastDay, mailTeam, restoreCreditUses, rs, teamEmails, type CreditRow } from "../src/credit";
import type { D1 } from "../src/worker";

const PAYER: Record<string, string> = { master: "organizer", host: "host", cohost: "co-host" };
const r2 = (x: number) => Math.round(x * 100) / 100;
const paise = (x: number) => Math.round(x * 100);
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const gameName = (e: { id: string; config?: string | null }) => { try { return JSON.parse(e.config ?? "{}").name || e.id; } catch { return e.id; } };
const lapseDate = (c: { expires_ms: number }) => creditLastDay(c.expires_ms);

export const LEGACY_CREDIT = /^\/api\/(org\/credit|z\/[A-Za-z0-9_-]{4,40}\/pay-with-credit)$/;
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
export async function legacyCredit(req: Request, env: PayEnv, now = Date.now()): Promise<Response> {
  const k = await env.DB.prepare("SELECT org, kind, eid FROM organizer_key WHERE hash=? AND revoked=0").bind(await sha("key|" + (req.headers.get("x-organizer") ?? ""))).first<{ org: string; kind: string; eid: string | null }>();
  return (await creditRoute(req, env, now, async () => true, { plat: false, org: k?.org ?? null, kind: k?.kind ?? null, eid: k?.eid ?? null }))!;
}

export async function applyCreditToGame(db: D1, org: string, eid: string, priceTotal: number, cur: string, now: number): Promise<{ appliedInr: number; usedNow: { credit_id: string; amount: number }[] }> {
  const usedNow: { credit_id: string; amount: number }[] = [];
  let need = paise(priceTotal) - paise(await creditAppliedFor(db, eid));
  if (need > 0) for (const c of await activeCredits(db, org, cur, now)) {
    if (need <= 0) break;
    const take = Math.min(need, paise(c.remaining_inr)), amt = take / 100;
    if (take <= 0) continue;
    const ins = await db.prepare("INSERT INTO credit_use(credit_id,eid,amount_inr,at_ms,status) SELECT ?,?,?,?,'applied' WHERE EXISTS (SELECT 1 FROM credit WHERE id=? AND org=? AND currency=? AND status='active' AND expires_ms>? AND CAST(ROUND(remaining_inr*100) AS INTEGER)>=?) AND EXISTS (SELECT 1 FROM engagement WHERE id=? AND org=? AND pack=0 AND cancelled_ms IS NULL AND unplayed_ms IS NULL) AND (SELECT COALESCE(SUM(amount_inr),0) FROM credit_use WHERE eid=? AND status='applied') + ? <= ? + 0.005")
      .bind(c.id, eid, amt, now, c.id, org, cur, now, take, eid, org, eid, amt, priceTotal).run();
    if ((ins.meta?.changes ?? 0) === 0) continue; // the game already has all it may take, or the credit changed under us
    const rowId = (await db.prepare("SELECT MAX(id) AS m FROM credit_use WHERE credit_id=? AND eid=? AND status='applied'").bind(c.id, eid).first<{ m: number }>())?.m;
    const upd = await db.prepare("UPDATE credit SET remaining_inr=ROUND(remaining_inr-?,2), status=CASE WHEN CAST(ROUND((remaining_inr-?)*100) AS INTEGER)<=0 THEN 'used' ELSE 'active' END WHERE id=? AND status='active' AND expires_ms>? AND CAST(ROUND(remaining_inr*100) AS INTEGER)>=?").bind(amt, amt, c.id, now, take).run();
    if ((upd.meta?.changes ?? 0) === 0) { if (rowId) await db.prepare("DELETE FROM credit_use WHERE id=?").bind(rowId).run(); continue; } // lost a race: take nothing from this credit
    usedNow.push({ credit_id: c.id, amount: amt }); need -= take;
  }
  return { appliedInr: await creditAppliedFor(db, eid), usedNow };
}

async function mailCreditUsed(env: PayEnv, c: CreditRow, amount: number, e: { id: string; org: string | null; config?: string | null }, left: number, now: number): Promise<void> {
  await mailTeam(env, c.org, e.id, `${rs(amount, c.currency)} of credit used for ${gameName(e)}`, [`${rs(amount, c.currency)} of credit was used for the game "${gameName(e)}" (${e.id}).`, left > 0.004 ? `That credit still has ${rs(left, c.currency)} left, valid until ${lapseDate(c)}.` : "That credit is now fully used."].join("\n\n"), now);
}

async function listCredits(db: D1, org: string, now: number) {
  const rows = (await db.prepare("SELECT * FROM credit WHERE org=? AND status<>'revived' ORDER BY created_ms DESC, id LIMIT 200").bind(org).all<CreditRow>()).results ?? [];
  const uses = rows.length ? ((await db.prepare(`SELECT credit_id, eid, amount_inr, at_ms FROM credit_use WHERE status='applied' AND credit_id IN (${rows.map(() => "?").join(",")}) ORDER BY at_ms, id`).bind(...rows.map((r) => r.id)).all<any>()).results ?? []) : [];
  const credits = rows.map((c) => {
    const lapsedNow = c.status === "active" && c.expires_ms <= now;
    const status: "active" | "used" | "expired" = lapsedNow ? "expired" : (c.status as any);
    return { id: c.id, amountInr: c.total_inr, remainingInr: lapsedNow ? 0 : c.remaining_inr, createdMs: c.created_ms, expiresMs: c.expires_ms, status, sourceGame: c.eid, uses: uses.filter((u: any) => u.credit_id === c.id).map((u: any) => ({ game: u.eid, amountInr: u.amount_inr, atMs: u.at_ms })), currency: c.currency, lastDay: creditLastDay(c.expires_ms), ...(status === "expired" ? { lapsedInr: lapsedNow ? c.remaining_inr : c.lapsed_inr } : {}), ...(c.is_test ? { test: true } : {}) };
  });
  const act = credits.filter((c) => c.status === "active" && c.currency === "INR" && c.remainingInr > 0);
  return { credits, activeTotalInr: r2(act.reduce((t, c) => t + c.remainingInr, 0)), nextExpiryMs: act.length ? Math.min(...act.map((c) => c.expiresMs)) : null };
}

/** The part of the Worker's Auth that matters here. */
export interface CreditAuth { plat: boolean; org: string | null; kind: string | null; eid?: string | null; viaLink?: boolean }

/** The credit of an account as the API shows it. A credit past its time shows as expired even before the scheduled job has marked it. */

const PAYER_KINDS = new Set(["master", "host", "cohost"]);
/**
 * GET /api/org/credit            -> {credits:[...], activeTotalInr, nextExpiryMs|null}   (Organizer, Host)
 * POST /api/z/{id}/pay-with-credit {} -> {ok, paid, usedInr, toPayInr}                   (Organizer, Host, Co-host of that game; never an AI key or a work link)
 */
async function creditRoute(req: Request, env: PayEnv, now: number, spend: (n: number) => Promise<boolean>, a: CreditAuth): Promise<Response | null> {
  const url = new URL(req.url), p = url.pathname, db = env.DB;
  if (req.method === "GET" && p === "/api/org/credit") {
    if (!a.org || a.viaLink || (a.kind !== "master" && a.kind !== "host")) return json({ error: a.kind === "cohost" ? "Credit is shown to the Organizer and Hosts." : "Not allowed." }, 403);
    return json(await listCredits(db, a.org, now));
  }
  const m = p.match(/^\/api\/z\/([A-Za-z0-9_-]{4,40})\/pay-with-credit$/);
  if (!m || req.method !== "POST") return null;
  if (a.kind === "ai") return json({ error: "Paying is for people to do themselves. Ask the owner to use their credit in the console." }, 403);
  if (!a.org || a.viaLink || !a.kind || !PAYER_KINDS.has(a.kind)) return json({ error: "Not allowed." }, 403);
  const e = await db.prepare("SELECT * FROM engagement WHERE id=?").bind(m[1]!).first<any>();
  if (!e || e.org !== a.org) return json({ error: "No such game." }, 404);
  if (a.kind === "cohost" && a.eid && a.eid !== e.id) return json({ error: "Your Co-host link is for a different game." }, 403);
  if (e.cancelled_ms) return json({ error: "This game was cancelled. It cannot be paid for.", code: "cancelled" }, 409);
  if (e.unplayed_ms) return json({ error: "This game did not start and is closed. It cannot be paid for.", code: "did-not-start" }, 409);
  const pack = PACKS.find((x) => x[0] >= e.cap)?.[0] ?? null;
  if (!pack) return json({ error: "That many participants needs a custom arrangement. Please write from the contact page." }, 400);
  const bodyText = await req.text(); let b: any = {}; try { b = bodyText ? JSON.parse(bodyText) : {}; } catch { b = {}; }
  const cur = b?.currency === "USD" ? "USD" : "INR";
  const total = price(pack, cur).total;
  if (e.pack !== 0) { // already paid (by credit or by money): nothing more is taken, the same answer every time
    const used = await creditAppliedFor(db, e.id);
    return json({ ok: true, paid: true, usedInr: used, toPayInr: 0, already: true });
  }
  if (await db.prepare("SELECT 1 AS x FROM kv WHERE k=?").bind(`startpending/${e.id}`).first()) return json({ error: "Pick the date and time of this game first.", code: "start-pending" }, 400);
  if (await db.prepare("SELECT 1 AS x FROM payment WHERE eid=? AND status<>'paid' AND confirming_ms IS NOT NULL AND confirming_ms>?").bind(e.id, now - 30 * 60_000).first()) return json({ error: "A payment for this game is being confirmed. Please wait a few minutes.", code: "confirming" }, 409);
  if (!(await spend(4))) return json({ error: "It is very busy right now. Please try again in a few minutes." }, 503);
  if (paise(await creditAppliedFor(db, e.id)) > paise(total)) await restoreCreditUses(db, e.id, now, total); // the game got smaller since credit was applied: the excess goes back
  const before = await creditAppliedFor(db, e.id);
  const got = await applyCreditToGame(db, a.org, e.id, total, cur, now);
  const due = r2(total - got.appliedInr);
  if (got.usedNow.length) { // one mail per credit that was used, once
    for (const u of got.usedNow) { const c = await db.prepare("SELECT * FROM credit WHERE id=?").bind(u.credit_id).first<CreditRow>(); if (c) await mailCreditUsed(env, c, u.amount, e, c.remaining_inr, now); }
  }
  if (due > 0.004) return json({ ok: true, paid: false, usedInr: got.appliedInr, toPayInr: due, ...(before > 0 && !got.usedNow.length ? { already: true } : {}) });
  // the credit covers the whole price: the game is paid, exactly like a payment (invoice, publish, who paid, late-start rule), with no Razorpay
  const done = await payGameFromCredit(env, e, a, pack, cur, got.appliedInr, now, spend);
  if (!done.ok) return json({ error: done.error, usedInr: got.appliedInr, toPayInr: 0 }, done.status);
  return json({ ok: true, paid: true, usedInr: got.appliedInr, toPayInr: 0, ...(done.restartedAtMs ? { restartedAtMs: done.restartedAtMs } : {}) });
}

/** Records the payment row of a game that credit paid for, then finishes it like any payment (pay.ts `fulfil`). One row per game, so a second call finds the first. */
async function payGameFromCredit(env: PayEnv, e: any, a: CreditAuth, pack: number, cur: string, usedInr: number, now: number, spend: (n: number) => Promise<boolean>): Promise<{ ok: true; restartedAtMs: number | null } | { ok: false; error: string; status: number }> {
  const db = env.DB, id = "paycr_" + e.id;
  const first = await db.prepare("SELECT c.payment_id AS pid FROM credit_use cu JOIN credit c ON c.id=cu.credit_id WHERE cu.eid=? AND cu.status='applied' ORDER BY cu.id LIMIT 1").bind(e.id).first<{ pid: string | null }>();
  const src = first?.pid ? await db.prepare("SELECT meta, email FROM payment WHERE id=?").bind(first.pid).first<{ meta: string; email: string }>() : null;
  let sm: any = {}; try { sm = src ? JSON.parse(src.meta) : {}; } catch { sm = {}; }
  const tos = await teamEmails(env, e.org, e.id);
  const email = accountEmail(tos.organizer ?? src?.email ?? "");
  const test = (await testFlag(env)) === 1 || (await orgIsTest(env, e.org)) ? 1 : 0;
  const meta = { org: sm.org ?? "", name: sm.name || sm.org || "Organizer", country: sm.country ?? "IN", taxId: sm.taxId ?? "", origin: env.PUBLIC_ORIGIN ?? "", orgId: e.org, eid: e.id, paidBy: PAYER[a.kind ?? ""] ?? "organizer", creditInr: usedInr, viaCredit: true, by: a.kind };
  await db.prepare("INSERT OR IGNORE INTO payment(id,org,email,pack,currency,amount,tax,rzp_order_id,status,created_ms,meta,ref,buyer_phone_hash,is_test,eid) VALUES(?,?,?,?,?,0,0,NULL,'created',?,?,NULL,NULL,?,?)").bind(id, null, email || "credit@invalid.local", pack, cur, now, JSON.stringify(meta), test, e.id).run();
  const f = await fulfil(env, id, now, spend);
  if (!("result" in f)) return { ok: false, error: f.error ?? "Could not finish.", status: f.status ?? 500 };
  return { ok: true, restartedAtMs: (f.result as any).restartedAtMs ?? null };
}

