// What is left of this game's own payments (WO-23): payment is made only in the console (console-pay.ts). This file opens no order and has no checkout.
//   webhook   -> Razorpay's notice for an order opened BEFORE the checkout was removed (signature checked): money already paid is still recorded
//   fulfil    -> idempotent: the entitlement for the pack is written, an invoice is issued, mail is sent
//   invoices  -> receipts, invoices and credit notes already issued stay readable
// The file also holds the mail helpers the rest of the Worker uses.
import { recordFunnelForOrg } from "./visits";
import { payFlag, payViaConsole } from "./pay-flag";
import { recordFun } from "./funnel";
import { accountEmail, refusedMail } from "./emailkey";
import { plainToHtml, tagSubject, withFooter, withMarkText } from "./brand";
import {
  BRANDS, DEFAULT_COMPANY, companyGaps, fetchPayment, paymentInfo, financialYear, formatInvoiceNumber, renderInvoiceHtml, renderInvoiceText, splitGst, toMinor,
  verifyWebhookSignature, type Company, type InvoiceData, type RazorpayConfig,
} from "../../../packages/billing/src";
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import type { D1, Env } from "./worker";
import { keepLegalParty } from "./legal";
import { notifyOwnerOfPaidOrder, ownerAddress } from "./owner-mail";
import { PRICE_LINE } from "./price-adjust";
import { PdfDoc, NAVY } from "./pdf";
import { logWebhook, type HookRecord } from "./ledger";
import { recordCommission } from "./partners";
import { attemptStatusOf, derivedEventKey, eventSeen, markEventSeen, recordAttempt, recordRefund, storePaymentDetails, txnIdOf } from "./ledgerc";
import { getMode, mailGate, type ModeEnv } from "./mode";
import { isTestLogin } from "./testlogins";
import { INVOICE_AFTER_MS, cleanInvoiceDetails, isPendingEmail } from "./payfirst";
import { rehearsalMailWrap } from "./rehearsal-mail";
import { creditFromPayment, creditUsesFor, mailCreditCreated, restoreCreditUses, rs, teamEmails } from "./credit";
import { HELD_CREDIT_LINE } from "./console-words";

export interface PayEnv extends Env, Pick<ModeEnv, "OWNER_EMAIL" | "TEST_MAIL_ALLOW"> {
  RAZORPAY_KEY_ID?: string; RAZORPAY_KEY_SECRET?: string; RAZORPAY_WEBHOOK_SECRET?: string; RAZORPAY_BASE_URL?: string; RAZORPAY_INTERNATIONAL?: string;
  PAY_VIA_CONSOLE?: string; PARTNER_COMMISSION_RATE?: string; TEST_MODE?: string; COMPANY_JSON?: string; RESEND_API_KEY?: string; FREE_LAUNCH?: string; MAIL_FROM?: string; MAIL_REPLY_TO?: string; PUBLIC_ORIGIN?: string; PAY_SERVICE_KEY?: string; PAY_SERVICE_URL?: string; PAY_SITE?: string;
}

export const PAY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS payment (id TEXT PRIMARY KEY, org TEXT, email TEXT NOT NULL, pack INTEGER NOT NULL, currency TEXT NOT NULL, amount REAL NOT NULL, tax REAL NOT NULL, rzp_order_id TEXT UNIQUE, rzp_payment_id TEXT, status TEXT NOT NULL, created_ms INTEGER NOT NULL, paid_ms INTEGER, meta TEXT NOT NULL, result TEXT, ref TEXT, buyer_phone_hash TEXT)`,
  `CREATE TABLE IF NOT EXISTS invoice (token TEXT PRIMARY KEY, payment_id TEXT UNIQUE NOT NULL, brand TEXT NOT NULL, fy TEXT NOT NULL, seq INTEGER NOT NULL, number TEXT NOT NULL, issued_ms INTEGER NOT NULL, data TEXT NOT NULL, UNIQUE (brand, fy, seq))`,
  `CREATE TABLE IF NOT EXISTS entitlement (id TEXT PRIMARY KEY, org TEXT NOT NULL, pack INTEGER NOT NULL, payment_id TEXT NOT NULL, eid TEXT, created_ms INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS organizer_email (email_hash TEXT PRIMARY KEY, org TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, to_addr TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, at_ms INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0)`,
];

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const brand = BRANDS.corporate_bingo;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export const company = (env: PayEnv): Company => { try { return { ...DEFAULT_COMPANY, ...(env.COMPANY_JSON ? JSON.parse(env.COMPANY_JSON) : {}) }; } catch { return DEFAULT_COMPANY; } };
const rzpOf = (env: PayEnv): (RazorpayConfig) | null => (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET, baseUrl: env.RAZORPAY_BASE_URL } : null);
/** Optional switch (env FREE_LAUNCH="1"): small engagements (up to FREE_CAP participants) may be published without a purchase. Building a draft is always free. */
export const FREE_CAP = 100, MAX_DRAFTS = 10;
/** A game held for payment begins this many rounds (3 s each = 2 minutes) after the payment is confirmed. */
export const LATE_PAY_LEAD_ROUNDS = 40;
export const freeLaunch = (env: PayEnv) => env.FREE_LAUNCH === "1";
export const payMode = (env: PayEnv) => (rzpOf(env) ? "razorpay" : env.TEST_MODE === "1" ? "test" : "off");

async function body(req: Request, max = 4096): Promise<any | null> { const t = await req.text(); if (t.length > max) return null; try { const v = JSON.parse(t); return v && typeof v === "object" ? v : null; } catch { return null; } }

const KEYRE = /cb[kah]_[0-9a-f]{48}/g;
/**
 * Mail goes out through Resend (the same account and verified sending domain DPDP already uses, so no extra cost). Only organizers, the people who bought,
 * are ever e-mailed; participants are reached by mobile number only. In production the mail body is never kept: a sent mail leaves no body behind, and a
 * mail that could not be sent is kept (with any organizer key blanked out) only so the daily job can try again, then it is dropped after 3 days.
 * Without RESEND_API_KEY (local/test) the mail simply stays in the outbox so it can be read.
 */
export async function sendMail(env: PayEnv, db: D1, to: string, subject: string, text: string, now: number, opts: { html?: string; secret?: boolean; owner?: boolean } = {}): Promise<boolean> {
  if (isPendingEmail(to)) return false; // a Razorpay-first payment whose e-mail has not come back from Razorpay yet: nobody to write to (payfirst.ts)
  // `secret` = the mail carries a personal AI work link: if it cannot be sent, no body is kept at all (nothing to retry later; the organizer can replace the link and get a fresh mail).
  // TEST mode (mode.ts): only the owner's allow-list is ever e-mailed; everyone else is dropped and logged. Not sent = false, and no body is kept.
  if (isTestLogin(to)) return false; // the owner's three test addresses belong to a real outside domain: nothing is ever sent to them
  { const rw = await rehearsalMailWrap(db, subject, text, opts.html); subject = rw.subject; text = rw.text; if (rw.html !== undefined) opts = { ...opts, html: rw.html }; } // a rehearsal's mail says so in its subject and first lines
  subject = tagSubject(subject); // the game tag starts every subject
  if ((await getMode(env)) === "TEST") { if (!opts.owner && !(await mailGate(env, to, subject, now))) return false; subject = "[TEST] " + subject; } // `owner` = a note to the owner of the platform (owner-mail.ts): always allowed
  const html = opts.html ?? plainToHtml(subject, text, env.PUBLIC_ORIGIN); // every mail carries the brand header and footer, whoever built it
  text = withMarkText(withFooter(text, env.PUBLIC_ORIGIN)); // the Devanagari mark is the first line of the text part, as it is the first element of the html part
  if (!env.RESEND_API_KEY) { await db.prepare("INSERT INTO outbox(to_addr,subject,body,at_ms,sent) VALUES(?,?,?,?,0)").bind(to, subject, text, now).run(); return true; }
  const ok = await resendSend(env, to, subject, text, html);
  await db.prepare("INSERT INTO outbox(to_addr,subject,body,at_ms,sent) VALUES(?,?,?,?,?)").bind(to, subject, ok ? "" : opts.secret ? "" : text.replace(KEYRE, "cbk_(blanked; use the key shown when you paid, or sign in with an e-mailed code)"), now, ok ? 1 : 0).run();
  return ok;
}
/** Mail sent with attachments in a test run (no mail key): the tests read the PDFs from here. Never used in production. */
export const sentReports: { to: string; subject: string; text: string; attachments: { filename: string; content: Uint8Array }[] }[] = [];
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
/** E-mails the engagement report. The attachment is passed straight to the mail service and is never stored or logged here. Returns false when it could not be sent (the caller tries again). */
export async function sendReportMail(env: PayEnv, to: string, subject: string, text: string, attachments: { filename: string; content: Uint8Array }[]): Promise<boolean> {
  { const rw = await rehearsalMailWrap(env.DB, subject, text); subject = rw.subject; text = rw.text; }
  subject = tagSubject(subject);
  if ((await getMode(env)) === "TEST") { if (!(await mailGate(env, to, subject, Date.now()))) return true; subject = "[TEST] " + subject; } // dropped on purpose and logged: counts as handled so the report steps carry on
  const html = plainToHtml(subject, text, env.PUBLIC_ORIGIN); text = withMarkText(withFooter(text, env.PUBLIC_ORIGIN));
  if (!env.RESEND_API_KEY) { sentReports.push({ to, subject, text, attachments }); return true; }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM ?? "Corporate Bingo <noreply@corporate-bingo.example>", to: [to], subject, text, html, attachments: attachments.map((a) => ({ filename: a.filename, content: toB64(a.content) })), reply_to: env.MAIL_REPLY_TO || "hello@corporatetambola.com", headers: { "Auto-Submitted": "auto-generated" } }),
    });
    return r.ok;
  } catch { return false; }
}
async function resendSend(env: PayEnv, to: string, subject: string, text: string, html?: string): Promise<boolean> {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM ?? "Corporate Bingo <noreply@corporate-bingo.example>", to: [to], subject, text, ...(html ? { html } : {}), reply_to: env.MAIL_REPLY_TO || "hello@corporatetambola.com", headers: { "Auto-Submitted": "auto-generated" } }),
    });
    return r.ok;
  } catch { return false; }
}
/** How long the mail log (the address a mail went to and its subject) is kept. docs/RETENTION.md and the privacy documents say 3 days. */
export const OUTBOX_KEEP_MS = 3 * 86_400_000;
/** Forgets every mail-log row older than OUTBOX_KEEP_MS. Cheap, so the scheduled tick does it every hour (it used to wait for an organizer's first request of a day). */
export async function purgeOutbox(db: D1, now: number): Promise<number> {
  const old = await db.prepare("DELETE FROM outbox WHERE at_ms<?").bind(now - OUTBOX_KEEP_MS).run();
  return old.meta?.changes ?? 0;
}
/** Daily job: tries unsent mail once more (only mail with a body worth retrying), and forgets anything older than 3 days. */
export async function retryOutbox(env: PayEnv, now: number): Promise<{ retried: number; dropped: number }> {
  const db = env.DB; let retried = 0;
  if (env.RESEND_API_KEY && (await getMode(env)) !== "TEST") { // in TEST mode nothing queued earlier is sent: it is only ever the owner's allow-list that gets mail
    const rows = (await db.prepare("SELECT id, to_addr, subject, body FROM outbox WHERE sent=0 AND body<>'' AND at_ms>?").bind(now - 3 * 86_400_000).all<any>()).results ?? [];
    for (const r of rows) if (await resendSend(env, r.to_addr, r.subject, r.body)) { await db.prepare("UPDATE outbox SET sent=1, body='' WHERE id=?").bind(r.id).run(); retried++; }
  }
  return { retried, dropped: await purgeOutbox(db, now) };
}

/** The public "Payment Testing" page (₹1 / US$ 1, owner order 2026-10-10): a REAL payment that buys nothing. It never touches packs, credit, commission or the real invoice series; the receipt is numbered PAYTEST-<year>-<n> and the row is flagged is_test so it stays out of the owner's reports. */
async function fulfilPaytest(env: PayEnv, p: any, meta: any, now: number) {
  const db = env.DB;
  const co = company(env), fy = financialYear(new Date(now));
  const rz = rzpOf(env); let pinfo: ReturnType<typeof paymentInfo> | undefined;
  if (rz && p.rzp_payment_id) { try { pinfo = paymentInfo(await fetchPayment(rz, p.rzp_payment_id)); } catch { /* the receipt still prints without it */ } }
  const seq = -(((await db.prepare("SELECT COUNT(*) AS c FROM invoice WHERE brand=? AND fy=? AND seq<0").bind(brand.id, fy).first<{ c: number }>())?.c ?? 0) + 1);
  const number = `PAYTEST-${fy}-${-seq}`;
  const tax = splitGst(p.amount, p.currency, co.stateCode, undefined);
  const data: InvoiceData = { number, issuedAt: now, brand, company: co, draft: false, buyer: { name: meta.org || meta.name || p.email, gstin: meta.taxId || undefined, email: p.email, phone: meta.phone || undefined, country: meta.country }, currency: p.currency,
    lines: [{ description: `${brand.name}: payment test (nothing was bought)`, quantity: 1, amount: tax.taxable }], tax, paymentRef: p.rzp_payment_id ?? undefined, orderRef: p.id, paidAtMs: pinfo?.createdAtMs ?? now,
    organizer: { name: meta.name, email: p.email, phone: meta.phone || undefined }, ...(meta.testRef ? { game: { id: meta.testRef } } : {}), ...(pinfo ? { pay: pinfo } : {}), note: "This receipt is for a payment test. No game, pack or credit was bought." };
  const token = "inv_" + randHex(16);
  await db.prepare("INSERT OR IGNORE INTO invoice(token,payment_id,brand,fy,seq,number,issued_ms,data) VALUES(?,?,?,?,?,?,?,?)").bind(token, p.id, brand.id, fy, seq, number, now, JSON.stringify(data)).run();
  const origin = env.PUBLIC_ORIGIN ?? meta.origin ?? "";
  await sendMail(env, db, p.email, `${brand.name}: payment test received, receipt ${number}`, `Thank you. Your payment test worked. Nothing was bought.

INVOICE
${renderInvoiceText(data)}
View or print it: ${origin}/api/invoice/${token}`, now);
  const result = { ok: true, paytest: true, orderId: p.id, total: p.amount, currency: p.currency, invoiceUrl: `/api/invoice/${token}`, invoiceNumber: number, razorpayPaymentId: p.rzp_payment_id ?? null, payer: { email: isPendingEmail(p.email) ? null : p.email, phone: meta.phone ?? null, method: pinfo?.methodLabel ?? null, methodDetail: pinfo?.detail ?? null } };
  await db.prepare("UPDATE payment SET status='paid', paid_ms=?, result=? WHERE id=?").bind(now, JSON.stringify(result), p.id).run();
  return { result };
}

/** Completes a payment exactly once: the browser's verify call and the payment provider's webhook can arrive together, so the first to arrive takes the payment ('paying') and the other waits for its answer instead of making a second set of mails and invoice numbers. */
export async function fulfil(env: PayEnv, paymentId: string, now: number, spend: (n: number) => Promise<boolean>) {
  const db = env.DB;
  const cur = await db.prepare("SELECT status FROM payment WHERE id=?").bind(paymentId).first<{ status: string }>();
  if (!cur || cur.status === "paid") return fulfilInner(env, paymentId, now, spend);
  const got = await db.prepare("UPDATE payment SET status='paying', paid_ms=? WHERE id=? AND (status NOT IN ('paid','paying') OR (status='paying' AND (paid_ms IS NULL OR paid_ms < ?)))").bind(now, paymentId, now - 120_000).run(); // a 'paying' claim is a lease of two minutes: if the call that took it died, the next one takes over
  if (((got as any).meta?.changes ?? 0) === 0) {
    for (let i = 0; i < 25; i++) { // the other call is finishing it: wait for its answer (up to about 5 seconds) and give the same one
      const q = await db.prepare("SELECT status, result FROM payment WHERE id=?").bind(paymentId).first<{ status: string; result: string | null }>();
      if (q?.status === "paid") return { result: JSON.parse(q.result ?? "{}") };
      if (q?.status !== "paying") break;
      await new Promise((r) => setTimeout(r, 200));
    }
    return { error: "Your payment is being finished. Please wait a moment and refresh.", status: 409 };
  }
  try {
    const r: any = await fulfilInner(env, paymentId, now, spend);
    if (r && "error" in r) await db.prepare("UPDATE payment SET status=?, paid_ms=NULL WHERE id=? AND status='paying'").bind(cur.status, paymentId).run(); // not completed: back to what it was, so a retry can finish it
    return r;
  } catch (e) { await db.prepare("UPDATE payment SET status=?, paid_ms=NULL WHERE id=? AND status='paying'").bind(cur.status, paymentId).run(); throw e; }
}
async function fulfilInner(env: PayEnv, paymentId: string, now: number, spend: (n: number) => Promise<boolean>) {
  const db = env.DB;
  let p = await db.prepare("SELECT * FROM payment WHERE id=?").bind(paymentId).first<any>();
  if (!p) return { error: "Unknown payment.", status: 404 };
  if (p.status === "paid") return { result: JSON.parse(p.result ?? "{}") };
  if (!(await spend(6))) return { error: "Busy day. Your payment is safe; this will complete shortly.", status: 503 };
  let meta = JSON.parse(p.meta);
  ({ p, meta } = await adoptRazorpayPayer(env, p, meta)); // Razorpay-first: the payer's e-mail and mobile are the ones Razorpay checked
  if (meta.paytest) return fulfilPaytest(env, p, meta, now);
  const eh = await sha("email|" + accountEmail(p.email));
  let org: string | null = meta.orgId ?? (await db.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(eh).first<{ org: string }>())?.org ?? null;
  let organizerKey: string | null = null;
  const test = p.is_test ? 1 : 0; // a payment made in TEST mode (mode.ts): everything it creates is flagged too
  if (meta.orgId) await db.prepare("INSERT OR IGNORE INTO organizer_email(email_hash,org) VALUES(?,?)").bind(eh, meta.orgId).run(); // the confirmed email can sign this organizer in too
  if (!org) { // a first purchase makes the organizer; the key is shown once (and mailed)
    org = randHex(8); organizerKey = "cbk_" + randHex(24);
    await db.batch([
      db.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test) VALUES(?,?,?,0,?,?)").bind(await sha("key|" + organizerKey), org, "master", now, test),
      db.prepare("INSERT INTO organizer_email(email_hash,org,is_test) VALUES(?,?,?)").bind(eh, org, test),
    ]);
  }
  // NO REFUNDS (docs/ROLES_AND_CONSOLE_SPEC_6.md): a payment that arrives for a game that was cancelled, or that closed as "did not start", is kept as CREDIT for the account. It buys no pack.
  const closedGame = meta.eid ? await db.prepare("SELECT id, org, config, cancelled_ms, unplayed_ms FROM engagement WHERE id=? AND org=?").bind(meta.eid, org).first<any>() : null;
  const closed = !!(closedGame && (closedGame.cancelled_ms || closedGame.unplayed_ms));
  if (!closed) await db.prepare("INSERT OR IGNORE INTO entitlement(id,org,pack,payment_id,eid,created_ms) VALUES(?,?,?,?,NULL,?)").bind("ent_" + p.id, org, p.pack, p.id, now).run();
  let published: string | null = null, restart: number | null = null;
  if (meta.eid) { // publish the draft this payment was made for (only if it is still an unpublished draft of the same organizer)
    const up = await db.prepare("UPDATE engagement SET pack=?, cap=MIN(cap, ?) WHERE id=? AND org=? AND pack=0 AND cancelled_ms IS NULL AND unplayed_ms IS NULL").bind(p.pack, p.pack, meta.eid, org).run(); /* the size can never end above what was paid for */ // a cancelled game is never published by a late payment
    if ((up.meta?.changes ?? 0) > 0) {
      await db.prepare("UPDATE entitlement SET eid=? WHERE id=? AND eid IS NULL").bind(meta.eid, "ent_" + p.id).run(); published = meta.eid;
      await db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`pub/${meta.eid}`, String(now)).run(); // paying also publishes
      if (meta.paidBy) await db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`paidby/${meta.eid}`, JSON.stringify({ by: meta.paidBy, ms: now, ...(meta.viaCredit ? { via: "credit" } : {}) })).run(); // who paid: organizer, host or co-host (and "credit" when credit paid for it)
      const st = await db.prepare("SELECT start_round FROM engagement WHERE id=?").bind(meta.eid).first<{ start_round: number }>();
      if (st && (1692803367 + (st.start_round - 1) * 3) * 1000 <= now) { // it was held because it was not paid at its start time: the first number now comes 2 minutes after the payment was confirmed, for everyone already waiting
        restart = Math.floor((now / 1000 - 1692803367) / 3) + 2 + LATE_PAY_LEAD_ROUNDS - GRACE_ROUNDS; // 2 minutes to the first number: the 2-minute setup window (GRACE_ROUNDS = 40) is all of it, so the clock start is the next round
        await db.prepare("UPDATE engagement SET start_round=? WHERE id=?").bind(restart, meta.eid).run();
      }
    }
  }
  if (published && typeof meta.creditInr === "number") await restoreCreditUses(db, published, now, meta.creditInr); // credit applied after this checkout was opened is given back: the game is already covered
  const cuses = published ? await creditUsesFor(db, published) : [];
  const creditTotal = Math.round(cuses.reduce((t, u) => t + u.amount, 0) * 100) / 100;
  if (meta.deferInvoice) return paidFirst(env, p, meta, { org, organizerKey, published, restart, closed, closedGame, now }); // Razorpay-first: paid now, the tax invoice follows (issueInvoice below)
  // invoice: brand-wise numbering per financial year; the legal entity is always the supplier; missing supplier details => DRAFT, never a fake valid invoice
  const co = company(env);
  const fy = financialYear(new Date(now));
  const tax = splitGst(p.amount, p.currency, co.stateCode, meta.taxId);
  const token = "inv_" + randHex(16);
  // a test payment never uses a number of the real series: it gets a negative sequence and a TEST- number, and the invoice is marked as a draft
  const seq = test
    ? -(((await db.prepare("SELECT COUNT(*) AS c FROM invoice WHERE brand=? AND fy=? AND seq<0").bind(brand.id, fy).first<{ c: number }>())?.c ?? 0) + 1)
    : ((await db.prepare("SELECT COALESCE(MAX(seq),0) AS m FROM invoice WHERE brand=? AND fy=? AND seq>0").bind(brand.id, fy).first<{ m: number }>())?.m ?? 0) + 1;
  const number = test ? `TEST-${fy}-${-seq}` : formatInvoiceNumber(brand, fy, seq);
  // what Razorpay itself recorded (method, masked UPI id / card tail, bank reference, its own time): printed on the invoice and kept in the payment's meta. A failed lookup never blocks the invoice.
  const rz = rzpOf(env); let pinfo: ReturnType<typeof paymentInfo> | undefined;
  if (rz && p.rzp_payment_id && !test) { try { pinfo = paymentInfo(await fetchPayment(rz, p.rzp_payment_id)); await db.prepare("UPDATE payment SET meta=? WHERE id=?").bind(JSON.stringify({ ...meta, rzp: pinfo }), p.id).run(); } catch { pinfo = meta.rzp; } } else if (meta.rzp) pinfo = meta.rzp;
  const eidForInvoice = meta.eid ?? published ?? undefined;
  let gameName: string | undefined, gameStart: number | undefined, contact: any = {};
  if (eidForInvoice) {
    try { const g = await db.prepare("SELECT config, start_round FROM engagement WHERE id=?").bind(eidForInvoice).first<{ config: string | null; start_round: number }>(); if (g) { try { const c = g.config ? JSON.parse(g.config) : {}; if (typeof c.name === "string" && c.name) gameName = c.name.slice(0, 120); } catch { /* the id is the name */ } gameStart = (1692803367 + (g.start_round - 1) * 3) * 1000; } } catch { /* optional */ }
    try { const r = await db.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eidForInvoice}`).first<{ v: string }>(); contact = r ? JSON.parse(r.v) : {}; } catch { contact = {}; }
  }
  const organizer = { name: meta.paidBy && meta.paidBy !== "organizer" ? contact.name : meta.name ?? contact.name, org: meta.org || undefined, email: contact.email ?? p.email, phone: contact.phone ? String(contact.phone) : meta.phone };
  const cp = meta.priceAdjust && !closed && creditTotal === 0 ? meta.priceAdjust as { listMinor: number; adjustMinor: number; netMinor: number } : null; // the owner set a price for this game: the invoice shows ONE line with the amount actually charged
  const cpnLines = cp && Math.round(p.amount * 100) === cp.netMinor ? [{ description: `${brand.name}: up to ${p.pack} participants (one game), ${PRICE_LINE}`, quantity: 1, amount: tax.taxable }] : null;
  const data: InvoiceData = { number, issuedAt: now, brand, company: co, draft: !!test || companyGaps(co).length > 0, buyer: { name: meta.org || meta.name || "", gstin: meta.taxId || undefined, email: p.email, phone: meta.phone || undefined, country: meta.country }, currency: p.currency,
    lines: cpnLines ?? [{ description: closed ? `${brand.name}: payment received after the game closed (kept as credit)` : `${brand.name}: up to ${p.pack} participants (one game)${creditTotal > 0 ? (p.amount > 0 ? ", balance after credit" : ", paid from credit") : ""}`, quantity: 1, amount: tax.taxable }], tax, paymentRef: p.rzp_payment_id ?? undefined, orderRef: p.id, paidAtMs: pinfo?.createdAtMs ?? now, ...(eidForInvoice ? { game: { id: eidForInvoice, ...(gameName ? { name: gameName } : {}), ...(gameStart ? { startMs: gameStart } : {}) } } : {}), organizer, ...(pinfo ? { pay: pinfo } : {}),
    ...(creditTotal > 0 ? { note: `${cuses.map((u) => `Paid from credit of invoice ${u.invoice ?? u.credit_id}: ${rs(u.amount, p.currency)}`).join("; ")}.` } : {}) };
  await db.prepare("INSERT OR IGNORE INTO invoice(token,payment_id,brand,fy,seq,number,issued_ms,data) VALUES(?,?,?,?,?,?,?,?)").bind(token, p.id, brand.id, fy, seq, number, now, JSON.stringify(data)).run();
  const origin = env.PUBLIC_ORIGIN ?? meta.origin ?? "";
  const keptCredit = closed ? await creditFromPayment(db, { ...p, paid_ms: now }, org, meta.eid, now, "late") : null; // a payment for a cancelled or closed game: credit, never a refund
  const lines = [
    closed ? `Thank you. Your payment was received after the game "${meta.eid}" had been cancelled or closed. It stays as credit${keptCredit ? ` until ${new Date(keptCredit.expires_ms - 1).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}` : ""}. ${HELD_CREDIT_LINE}` : `Thank you. Payment received for up to ${p.pack} participants.`,
    closed ? "The organizer has been told." : published ? `Your game is live. Share the link from your console: ${origin}/zc.html?e=${published}` : organizerKey ? `Your organizer key (keep it safe, it is shown only once): ${organizerKey}\nOpen ${origin}/zc.html and paste it to begin.` : `Use your existing organizer key at ${origin}/zc.html to create this game.`,
    `\nINVOICE\n${renderInvoiceText(data)}\nView or print it: ${origin}/api/invoice/${token}`,
  ];
  await sendMail(env, db, p.email, `${brand.name}: payment received, invoice ${number}`, lines.join("\n\n"), now);
  // the same invoice goes to the organizer's own e-mail when someone else paid (a Co-host or a pay link) or the organizer's e-mail differs from the payer's
  const orgMail = typeof organizer.email === "string" ? accountEmail(organizer.email) : "";
  const teamTo = await teamEmails(env, org, eidForInvoice || meta.eid || null).catch(() => null), invSeen = new Set<string>([accountEmail(p.email)]), invTo: string[] = []; // the organizer and every Host get the invoice once; the payer already has the receipt
  for (const t0 of [orgMail, teamTo?.organizer ?? "", ...(teamTo?.hosts ?? [])]) { const t = accountEmail((t0 ?? "")); if (t && EMAIL.test(t) && !invSeen.has(t)) { invSeen.add(t); invTo.push(t); } }
  const ownerSet = new Set([orgMail, accountEmail((teamTo?.organizer ?? ""))]); // the organizer gets the whole invoice; a Host only hears that the game is paid (a Host may be outside the paying company, so no buyer details and no invoice link)
  for (const to of invTo) await sendMail(env, db, to, `${brand.name}: ${ownerSet.has(to) ? `invoice ${number} for your game` : `your game ${eidForInvoice ?? ""} is paid`}`, ownerSet.has(to)
    ? `An invoice for your game${eidForInvoice ? ` ${eidForInvoice}` : ""} was issued by ${brand.name}.

INVOICE
${renderInvoiceText(data)}

View or print it: ${origin}/api/invoice/${token}
Download the PDF: ${origin}/api/invoice/${token}.pdf`
    : `Good news: the game${eidForInvoice ? ` ${eidForInvoice}` : ""} you are a Host of is paid for and ready. The organizer has the invoice. Open your Host link to see the game.`, now);
  await recordCommission(env, p, tax.taxable, now); // refer & earn: a commission row for a referred, PAID purchase only
  const result = { ok: true, orderId: p.id, pack: p.pack, total: p.amount, tax: p.tax, currency: p.currency, invoiceUrl: `/api/invoice/${token}`, invoiceNumber: number, razorpayPaymentId: p.rzp_payment_id ?? null, organizerKey, newOrganizer: !!organizerKey, published: !!published, eid: published, restartedAtMs: restart ? (1692803367 + (restart - 1) * 3) * 1000 : null, ...(keptCredit ? { creditKept: true, creditId: keptCredit.id, creditExpiresMs: keptCredit.expires_ms } : {}) };
  await db.prepare("UPDATE payment SET status='paid', paid_ms=?, org=?, result=? WHERE id=?").bind(now, org, JSON.stringify(result), p.id).run();
  if (meta.eid) { try { await keepLegalParty(db, meta.eid, now); } catch { /* the deletion step copies it again */ } } // permanent record of who paid and the organizer's invoice details
  if (keptCredit && closedGame) await mailCreditCreated(env, keptCredit, closedGame, "late", now); // the Organizer and the Hosts are told once; the payer got the receipt above
  if (published) await recordFunnelForOrg({ ...env, DB: db }, org, "published", now); // marketing funnel (visits.ts): counted once, against the visitor's first visit
  await recordFunnelForOrg({ ...env, DB: db }, org, "paid", now);
  await recordFun({ DB: db, DATA_KEY: (env as any).DATA_KEY }, org, "payment_succeeded", p.id, now, { size: p.pack }); // sales funnel (funnel.ts)
  // E9: the owner is told of every paid order, once (the claim is inside notifyOwnerOfPaidOrder), whichever path - the webhook or the verify call - got here first
  try { await notifyOwnerOfPaidOrder((subject, text) => sendMail(env, db, ownerAddress(env), subject, text, now, { owner: true }), db, { gameLabel: brand.name, paymentId: p.id, txnId: p.txn_id ?? txnIdOf(p.id), planLabel: closed ? `payment kept as credit (up to ${p.pack} participants)` : `up to ${p.pack} participants${cpnLines ? `, owner set price: list ${rs(cp!.listMinor / 100, p.currency)}, adjustment ${cp!.adjustMinor < 0 ? "minus" : "plus"} ${rs(Math.abs(cp!.adjustMinor) / 100, p.currency)}` : ""}`, amountText: rs(p.amount, p.currency), organizerName: String(organizer.name ?? meta.name ?? ""), organizerEmail: String(organizer.email ?? p.email), eid: eidForInvoice ?? null, test: !!test }, now); } catch { /* a note to the owner never blocks a payment */ }
  return { result };
}

/** Razorpay-first (payfirst.ts): the e-mail and mobile of the payment are the ones the payer gave Razorpay, read back from Razorpay itself once the payment is captured. Only a payment that still holds the placeholder is touched: an address typed by an older caller stays. */
async function adoptRazorpayPayer(env: PayEnv, p: any, meta: any): Promise<{ p: any; meta: any }> {
  if (!isPendingEmail(p.email) || !p.rzp_payment_id) return { p, meta };
  const rz = rzpOf(env); if (!rz) return { p, meta };
  let info: ReturnType<typeof paymentInfo>;
  try { info = paymentInfo(await fetchPayment(rz, p.rzp_payment_id)); } catch { return { p, meta }; } // the invoice mails wait until the next try
  const mail = typeof info.email === "string" ? refusedMail(info.email) : null;
  if (!mail) return { p, meta };
  const contact = info.contact ? String(info.contact).slice(0, 20) : "";
  const m2 = { ...meta, rzpPayer: { email: accountEmail(mail), ...(contact ? { contact } : {}) }, ...(contact && !meta.phone ? { phone: contact } : {}) };
  await env.DB.prepare("UPDATE payment SET email=?, meta=? WHERE id=?").bind(accountEmail(mail), JSON.stringify(m2), p.id).run();
  return { p: { ...p, email: accountEmail(mail) }, meta: m2 };
}
const contactOf = async (db: D1, eid: string | undefined): Promise<any> => { if (!eid) return {}; try { const r = await db.prepare("SELECT v FROM kv WHERE k=?").bind(`contact/${eid}`).first<{ v: string }>(); return r ? JSON.parse(r.v) : {}; } catch { return {}; } };
/** The first half of a Razorpay-first payment, run at capture: the game is paid and the pack is theirs at once (nothing waits for the form); the TAX INVOICE waits for the payer's optional details (issueInvoice) or for `INVOICE_AFTER_MS`. */
async function paidFirst(env: PayEnv, p: any, meta: any, c: { org: string; organizerKey: string | null; published: string | null; restart: number | null; closed: boolean; closedGame: any; now: number }) {
  const db = env.DB, { org, organizerKey, published, restart, closed, closedGame, now } = c;
  const test = p.is_test ? 1 : 0, rz = rzpOf(env); let pinfo: ReturnType<typeof paymentInfo> | undefined = meta.rzp;
  if (rz && p.rzp_payment_id && !test) { try { pinfo = paymentInfo(await fetchPayment(rz, p.rzp_payment_id)); } catch { /* the method line is simply left out */ } }
  const m2 = { ...meta, ...(pinfo ? { rzp: pinfo } : {}) };
  const keptCredit = closed ? await creditFromPayment(db, { ...p, paid_ms: now }, org, meta.eid, now, "late") : null; // a payment for a cancelled or closed game: credit, never a refund
  await recordCommission(env, p, splitGst(p.amount, p.currency, company(env).stateCode, undefined).taxable, now);
  const result = { ok: true, orderId: p.id, pack: p.pack, total: p.amount, tax: p.tax, currency: p.currency, razorpayPaymentId: p.rzp_payment_id ?? null, country: meta.country ?? "IN",
    payer: { email: isPendingEmail(p.email) ? null : p.email, phone: m2.phone ?? null, method: pinfo?.methodLabel ?? null, methodDetail: pinfo?.detail ?? null },
    invoicePending: true, invoiceDueMs: now + INVOICE_AFTER_MS, invoiceUrl: null as string | null, invoiceNumber: null as string | null,
    organizerKey, newOrganizer: !!organizerKey, published: !!published, eid: published, restartedAtMs: restart ? (1692803367 + (restart - 1) * 3) * 1000 : null, ...(keptCredit ? { creditKept: true, creditId: keptCredit.id, creditExpiresMs: keptCredit.expires_ms } : {}) };
  await db.prepare("UPDATE payment SET status='paid', paid_ms=?, org=?, result=?, meta=? WHERE id=?").bind(now, org, JSON.stringify(result), JSON.stringify(m2), p.id).run();
  if (meta.eid) { try { await keepLegalParty(db, meta.eid, now); } catch { /* the deletion step copies it again */ } }
  if (keptCredit && closedGame) await mailCreditCreated(env, keptCredit, closedGame, "late", now);
  if (published) await recordFunnelForOrg({ ...env, DB: db }, org, "published", now);
  await recordFunnelForOrg({ ...env, DB: db }, org, "paid", now);
  await recordFun({ DB: db, DATA_KEY: (env as any).DATA_KEY }, org, "payment_succeeded", p.id, now, { size: p.pack });
  const contact = await contactOf(db, meta.eid ?? published ?? undefined);
  const pa = meta.priceAdjust as { listMinor: number; adjustMinor: number; netMinor: number } | undefined, cp = pa && !closed && Math.round(p.amount * 100) === pa.netMinor ? pa : null; // the owner set a price for this game and it was charged as set (no credit mixed in)
  try { await notifyOwnerOfPaidOrder((subject, text) => sendMail(env, db, ownerAddress(env), subject, text, now, { owner: true }), db, { gameLabel: brand.name, paymentId: p.id, txnId: p.txn_id ?? txnIdOf(p.id), planLabel: closed ? `payment kept as credit (up to ${p.pack} participants)` : `up to ${p.pack} participants${cp ? `, owner set price: list ${rs(cp.listMinor / 100, p.currency)}, adjustment ${cp.adjustMinor < 0 ? "minus" : "plus"} ${rs(Math.abs(cp.adjustMinor) / 100, p.currency)}` : ""}`, amountText: rs(p.amount, p.currency), organizerName: String(contact.name ?? meta.name ?? ""), organizerEmail: String(contact.email ?? (isPendingEmail(p.email) ? "" : p.email)), eid: meta.eid ?? published ?? null, test: !!test }, now); } catch { /* a note to the owner never blocks a payment */ }
  return { result };
}
/** The second half of a Razorpay-first payment: the TAX INVOICE and its mails, issued ONCE (the invoice table holds one row per payment, so a repeat only reads it back) with the optional details the payer gave. A tax invoice is never edited after this. Twin of the invoice and mail part of fulfilInner: keep the two in step. */
export async function issueInvoice(env: PayEnv, paymentId: string, now: number, spend?: (n: number) => Promise<boolean>, details?: { name: string; org: string; taxId: string }) {
  const db = env.DB;
  const p = await db.prepare("SELECT * FROM payment WHERE id=?").bind(paymentId).first<any>();
  if (!p) return { error: "Unknown payment.", status: 404 };
  const result0 = JSON.parse(p.result ?? "{}");
  const done = (inv: { token: string; number: string }, fresh: boolean) => ({ result: { ...result0, invoicePending: false, invoiceUrl: `/api/invoice/${inv.token}`, invoiceNumber: inv.number }, fresh });
  const had = await db.prepare("SELECT token, number FROM invoice WHERE payment_id=?").bind(p.id).first<{ token: string; number: string }>();
  if (had) return done(had, false);
  if (p.status !== "paid") return { error: "Your payment is still being confirmed. Please wait a moment and try again.", status: 409 };
  let meta = JSON.parse(p.meta);
  if (!meta.deferInvoice) return { result: result0, fresh: false }; // an older-style payment: its invoice was issued with the payment
  if (spend && !(await spend(4))) return { error: "Busy day. Your invoice will follow shortly.", status: 503 };
  if (details) meta = { ...meta, name: details.name, org: details.org, taxId: details.taxId };
  const test = p.is_test ? 1 : 0, org: string | null = p.org ?? null, published: string | null = result0.published ? (result0.eid ?? null) : null, closed = !!result0.creditKept, organizerKey: string | null = result0.organizerKey ?? null;
  const co = company(env), fy = financialYear(new Date(now)), tax = splitGst(p.amount, p.currency, co.stateCode, meta.taxId || undefined);
  const seq = test
    ? -(((await db.prepare("SELECT COUNT(*) AS c FROM invoice WHERE brand=? AND fy=? AND seq<0").bind(brand.id, fy).first<{ c: number }>())?.c ?? 0) + 1)
    : ((await db.prepare("SELECT COALESCE(MAX(seq),0) AS m FROM invoice WHERE brand=? AND fy=? AND seq>0").bind(brand.id, fy).first<{ m: number }>())?.m ?? 0) + 1;
  const number = test ? `TEST-${fy}-${-seq}` : formatInvoiceNumber(brand, fy, seq);
  const pinfo: ReturnType<typeof paymentInfo> | undefined = meta.rzp;
  const cuses = published ? await creditUsesFor(db, published) : [];
  const creditTotal = Math.round(cuses.reduce((t, u) => t + u.amount, 0) * 100) / 100;
  const eidForInvoice = meta.eid ?? published ?? undefined;
  let gameName: string | undefined, gameStart: number | undefined;
  if (eidForInvoice) { try { const g = await db.prepare("SELECT config, start_round FROM engagement WHERE id=?").bind(eidForInvoice).first<{ config: string | null; start_round: number }>(); if (g) { try { const c = g.config ? JSON.parse(g.config) : {}; if (typeof c.name === "string" && c.name) gameName = c.name.slice(0, 120); } catch { /* the id is the name */ } gameStart = (1692803367 + (g.start_round - 1) * 3) * 1000; } } catch { /* optional */ } }
  const contact = await contactOf(db, eidForInvoice);
  const buyerMail = isPendingEmail(p.email) ? undefined : p.email;
  const organizer = { name: meta.paidBy && meta.paidBy !== "organizer" ? contact.name : meta.name || contact.name, org: meta.org || undefined, email: contact.email ?? buyerMail, phone: contact.phone ? String(contact.phone) : meta.phone };
  const cp = meta.priceAdjust && !closed && creditTotal === 0 ? meta.priceAdjust as { listMinor: number; adjustMinor: number; netMinor: number } : null; // the owner set a price for this game: the invoice shows ONE line with the amount actually charged (twin of fulfilInner)
  const cpnLines = cp && Math.round(p.amount * 100) === cp.netMinor ? [{ description: `${brand.name}: up to ${p.pack} participants (one game), ${PRICE_LINE}`, quantity: 1, amount: tax.taxable }] : null;
  const data: InvoiceData = { number, issuedAt: now, brand, company: co, draft: !!test || companyGaps(co).length > 0, buyer: { name: meta.org || meta.name || buyerMail || meta.phone || "Customer", gstin: meta.taxId || undefined, email: buyerMail, phone: meta.phone || undefined, country: meta.country }, currency: p.currency,
    lines: cpnLines ?? [{ description: closed ? `${brand.name}: payment received after the game closed (kept as credit)` : `${brand.name}: up to ${p.pack} participants (one game)${creditTotal > 0 ? (p.amount > 0 ? ", balance after credit" : ", paid from credit") : ""}`, quantity: 1, amount: tax.taxable }], tax, paymentRef: p.rzp_payment_id ?? undefined, orderRef: p.id, paidAtMs: pinfo?.createdAtMs ?? p.paid_ms ?? now, ...(eidForInvoice ? { game: { id: eidForInvoice, ...(gameName ? { name: gameName } : {}), ...(gameStart ? { startMs: gameStart } : {}) } } : {}), organizer, ...(pinfo ? { pay: pinfo } : {}),
    ...(creditTotal > 0 ? { note: `${cuses.map((u) => `Paid from credit of invoice ${u.invoice ?? u.credit_id}: ${rs(u.amount, p.currency)}`).join("; ")}.` } : {}) };
  const token = "inv_" + randHex(16);
  const ins = await db.prepare("INSERT OR IGNORE INTO invoice(token,payment_id,brand,fy,seq,number,issued_ms,data) VALUES(?,?,?,?,?,?,?,?)").bind(token, p.id, brand.id, fy, seq, number, now, JSON.stringify(data)).run();
  if ((ins.meta?.changes ?? 0) < 1) { const x = await db.prepare("SELECT token, number FROM invoice WHERE payment_id=?").bind(p.id).first<{ token: string; number: string }>(); return x ? done(x, false) : { error: "Your invoice is being finished. Please try again in a moment.", status: 409 }; } // another call issued it first
  const origin = env.PUBLIC_ORIGIN ?? meta.origin ?? "";
  const keptCredit = closed ? { expires_ms: Number(result0.creditExpiresMs) || 0 } : null;
  const lines = [
    closed ? `Thank you. Your payment was received after the game "${meta.eid}" had been cancelled or closed. It stays as credit${keptCredit && keptCredit.expires_ms ? ` until ${new Date(keptCredit.expires_ms - 1).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}` : ""}. ${HELD_CREDIT_LINE}` : `Thank you. Payment received for up to ${p.pack} participants.`,
    closed ? "The organizer has been told." : published ? `Your game is live. Share the link from your console: ${origin}/zc.html?e=${published}` : organizerKey ? `Your organizer key (keep it safe, it is shown only once): ${organizerKey}\nOpen ${origin}/zc.html and paste it to begin.` : `Use your existing organizer key at ${origin}/zc.html to create this game.`,
    `\nINVOICE\n${renderInvoiceText(data)}\nView or print it: ${origin}/api/invoice/${token}`,
  ];
  await sendMail(env, db, p.email, `${brand.name}: payment received, invoice ${number}`, lines.join("\n\n"), now);
  const orgMail = typeof organizer.email === "string" ? accountEmail(organizer.email) : "";
  const teamTo = await teamEmails(env, org, eidForInvoice || meta.eid || null).catch(() => null), invSeen = new Set<string>([accountEmail(p.email)]), invTo: string[] = [];
  for (const t0 of [orgMail, teamTo?.organizer ?? "", ...(teamTo?.hosts ?? [])]) { const t = accountEmail((t0 ?? "")); if (t && EMAIL.test(t) && !invSeen.has(t)) { invSeen.add(t); invTo.push(t); } }
  const ownerSet = new Set([orgMail, accountEmail((teamTo?.organizer ?? ""))]);
  for (const to of invTo) await sendMail(env, db, to, `${brand.name}: ${ownerSet.has(to) ? `invoice ${number} for your game` : `your game ${eidForInvoice ?? ""} is paid`}`, ownerSet.has(to)
    ? `An invoice for your game${eidForInvoice ? ` ${eidForInvoice}` : ""} was issued by ${brand.name}.

INVOICE
${renderInvoiceText(data)}

View or print it: ${origin}/api/invoice/${token}
Download the PDF: ${origin}/api/invoice/${token}.pdf`
    : `Good news: the game${eidForInvoice ? ` ${eidForInvoice}` : ""} you are a Host of is paid for and ready. The organizer has the invoice. Open your Host link to see the game.`, now);
  const result = { ...result0, invoicePending: false, invoiceUrl: `/api/invoice/${token}`, invoiceNumber: number };
  await db.prepare("UPDATE payment SET meta=?, result=? WHERE id=?").bind(JSON.stringify(meta), JSON.stringify(result), p.id).run();
  if (meta.eid) { try { await keepLegalParty(db, meta.eid, now); } catch { /* the deletion step copies it again */ } } // the invoice details are now part of the permanent record of who paid
  return { result, fresh: true };
}
/** Issues the invoice of every Razorpay-first payment whose payer closed the page: INVOICE_AFTER_MS after the capture, "as is" (billed to the Razorpay e-mail and mobile, no company, no GST number). Run by the scheduled tick, and by a read of the receipt. */
export async function issueDueInvoices(env: PayEnv, now: number): Promise<number> {
  let n = 0;
  try {
    const rows = ((await env.DB.prepare("SELECT id FROM payment WHERE status='paid' AND paid_ms IS NOT NULL AND paid_ms<=? AND result LIKE '%\"invoicePending\":true%' ORDER BY paid_ms LIMIT 20").bind(now - INVOICE_AFTER_MS).all()) as any).results ?? [];
    for (const r of rows as { id: string }[]) { try { const x: any = await issueInvoice(env, r.id, now); if (x.fresh) n++; } catch { /* the next tick tries again */ } }
  } catch { /* the next tick tries again */ }
  return n;
}
/** What the payer's browser may be told about a Razorpay-first payment (never the organizer key: that is mailed with the invoice). */
const publicReceipt = (r: any) => { const { organizerKey, ...rest } = r ?? {}; return { ...rest, newOrganizer: !!organizerKey }; };

/** Returns a Response for payment routes, or null when the path is not one of ours. */
export async function payRoute(req: Request, env: PayEnv, now: number, spend: (n: number) => Promise<boolean>): Promise<Response | null> {
  const url = new URL(req.url); const p = url.pathname; const db = env.DB;
  const rzp = rzpOf(env); const mode = payMode(env);
  const busy = () => json({ error: "It is very busy right now. Please try again in a few minutes." }, 503);

  if (req.method === "GET" && p === "/api/payments/status") { const co = company(env); return json({ mode: (await getMode(env)) === "TEST" ? "test" : mode, siteMode: await getMode(env), freeLaunch: freeLaunch(env), freeCap: FREE_CAP, brand: brand.name, legalEntity: co.legalName, missingCompanyDetails: companyGaps(co), international: env.RAZORPAY_INTERNATIONAL === "1", viaConsole: payFlag(env) === "closed" ? null : payViaConsole(env), consoleOrigin: ((env as { CONSOLE_ORIGIN?: string }).CONSOLE_ORIGIN || "https://console.corporatetambola.com").replace(/\/$/, "") }); } // viaConsole (1.8.2): true = the console takes the payment; false = not switched on; null = an odd flag value. There is no own checkout any more (WO-23)
  // What Razorpay gave and what is still to do (the optional invoice details), for the payer who holds the payment id; reading it also issues an invoice that is already due.
  const rcm = p.match(/^\/api\/payments\/(pay_[0-9a-f]{16})\/(receipt|invoice)$/);
  if (rcm) {
    const row = await db.prepare("SELECT * FROM payment WHERE id=?").bind(rcm[1]).first<any>();
    let m: any = {}; try { m = JSON.parse(row?.meta ?? "{}"); } catch { m = {}; }
    if (!row || m.paytest) return json({ error: "Not found" }, 404);
    if (row.status !== "paid") return json({ confirming: true }, 202);
    if (req.method === "GET" && rcm[2] === "receipt") {
      let r = JSON.parse(row.result ?? "{}");
      if (r.invoicePending && now - Number(row.paid_ms ?? now) >= INVOICE_AFTER_MS) { const x: any = await issueInvoice(env, row.id, now, spend); if (x.result) r = x.result; }
      return json(publicReceipt(r));
    }
    if (req.method === "POST" && rcm[2] === "invoice") {
      const b = await body(req); // { skip: true } or { name, org, taxId }: all optional
      const d = b?.skip === true ? ({ ok: true, name: "", org: "", taxId: "" } as const) : cleanInvoiceDetails(b, m.country ?? "IN");
      if (!d.ok) return json({ error: d.error }, 400);
      const x: any = await issueInvoice(env, row.id, now, spend, b?.skip === true ? undefined : { name: d.name, org: d.org, taxId: d.taxId });
      return x.result ? json({ ...publicReceipt(x.result), ...(x.fresh ? {} : { alreadyIssued: true }) }) : json({ error: x.error }, x.status);
    }
  }
  if (req.method === "POST" && p === "/api/payments/webhook") {
    const raw = await req.text();
    const eventId = req.headers.get("x-razorpay-event-id");
    const hook = async (res: Response, outcome: string, f: Partial<HookRecord> = {}) => { await logWebhook(db, { now, eventId, signatureOk: true, outcome, status: res.status, ...f }); return res; }; // every webhook call leaves a row in webhook_log
    if (!rzp?.webhookSecret) return json({ error: "Webhook secret is not set." }, 503);
    if (raw.length > 100_000 || !verifyWebhookSignature(rzp.webhookSecret, raw, req.headers.get("x-razorpay-signature") ?? "")) return hook(json({ error: "Bad signature." }, 400), "bad signature", { signatureOk: false });
    let ev: any; try { ev = JSON.parse(raw); } catch { return hook(json({ error: "Bad body." }, 400), "bad body"); }
    const ent = ev?.payload?.payment?.entity, ord = ev?.payload?.order?.entity;
    const orderId = ent?.order_id ?? ord?.id;
    const seen: Partial<HookRecord> = { event: typeof ev?.event === "string" ? ev.event.slice(0, 60) : null, orderId: orderId ?? null, rzpPaymentId: ent?.id ?? null, amountMinor: Number.isFinite(Number(ent?.amount)) ? Number(ent.amount) : null };
    const dedupe = eventId ?? derivedEventKey(ev); // the central service passes the message on without Razorpay's event-id header, so a key made from the message itself stands in for it
    if (dedupe && (await eventSeen(db, dedupe))) return hook(json({ ok: true, duplicate: dedupe }), "duplicate event ignored", seen); // ledger C: Razorpay's event id is processed once
    const evMs = Number(ev?.created_at) > 0 ? Number(ev.created_at) * 1000 : now; // the gateway's own time of the event (capture time is not on the payment itself)
    const answer = async (): Promise<Response> => {
      const rf = ev?.payload?.refund?.entity;
      if (typeof ev?.event === "string" && ev.event.startsWith("refund.") && rf) { // ledger C: a refund is one row of payment_refund, however many times it is reported
        try { await recordRefund(db, ev.event, rf, now); } catch { /* retried by Razorpay's next delivery */ }
        return hook(json({ ok: true, refund: rf.id ?? null }), `refund recorded: ${ev.event}`, seen);
      }
      const attemptStatus = typeof ev?.event === "string" ? attemptStatusOf(ev.event) : null;
      let prow: { id: string; org?: string | null; pack?: number } | null = null;
      if (attemptStatus && ent?.id && orderId) { // ledger C: every attempt (authorized, captured, failed) of a payment this website opened is kept, with Razorpay's reason when it failed
        prow = await db.prepare("SELECT id, org, pack FROM payment WHERE rzp_order_id=?").bind(orderId).first<{ id: string; org?: string | null; pack?: number }>();
        if (prow) { try { await recordAttempt(db, ent, attemptStatus, evMs, now, prow.id); } catch { /* the payment itself is handled below */ } }
      }
      if (ev.event === "payment.authorized" && orderId) { // the gateway has the money but has not captured it yet: the buyer sees "Confirming your payment..." and nothing is marked Paid
        await db.prepare("UPDATE payment SET confirming_ms=? WHERE rzp_order_id=? AND status<>'paid'").bind(now, orderId).run();
        const pr = await db.prepare("SELECT id FROM payment WHERE rzp_order_id=?").bind(orderId).first<{ id: string }>();
        return hook(json({ ok: true, confirming: true }), "confirming", { ...seen, paymentId: pr?.id });
      }
      if (ev.event === "payment.failed" && prow) await recordFun({ DB: db, DATA_KEY: (env as any).DATA_KEY }, prow.org, "payment_failed", prow.id, now, { size: prow.pack, reason: "error" }); // sales funnel (funnel.ts)
      if (ev.event === "payment.failed" && prow) return hook(json({ ok: true, attempt: "failed" }), "attempt recorded: failed (the payment stays unpaid)", { ...seen, paymentId: prow.id }); // a failed try never marks the payment paid; a later paying try still can
      if (!["payment.captured", "order.paid"].includes(ev.event) || !orderId) return hook(json({ ok: true, ignored: ev.event }), "ignored: not a payment event", seen);
      const row = await db.prepare("SELECT * FROM payment WHERE rzp_order_id=?").bind(orderId).first<any>();
      if (!row) return hook(json({ ok: true, ignored: "unknown order" }), "ignored: unknown order", seen);
      if (Number(ent?.amount ?? toMinor(row.amount)) !== toMinor(row.amount)) return hook(json({ ok: true, ignored: "amount mismatch" }), "ignored: amount mismatch", { ...seen, paymentId: row.id }); // never fulfil an order that was paid a different amount
      if (ent?.id) await db.prepare("UPDATE payment SET rzp_payment_id=COALESCE(rzp_payment_id,?) WHERE id=?").bind(ent.id, row.id).run();
      const wasPaid = row.status === "paid";
      const f = await fulfil(env, row.id, now, spend);
      if ("result" in f && ent?.id && (!row.rzp_payment_id || row.rzp_payment_id === ent.id)) await storePaymentDetails(db, row.id, ent, null); // ledger C: fee, tax, method, bank reference and txn_id on the payment
      return "result" in f ? hook(json({ ok: true, fulfilled: row.id }), wasPaid ? "already paid (no change)" : "marked paid by webhook", { ...seen, paymentId: row.id }) : hook(json({ error: f.error }, f.status), `failed: ${f.error}`, { ...seen, paymentId: row.id });
    };
    const res = await answer();
    if (dedupe && res.status < 300) await markEventSeen(db, dedupe, seen.event ?? null, now);
    return res;
  }

  const cm = p.match(/^\/api\/credit-note\/(cn_[0-9a-f]{32})$/); // the GST credit note issued with a refund
  if (req.method === "GET" && cm) {
    const r = await db.prepare("SELECT data FROM credit_note WHERE token=?").bind(cm[1]).first<{ data: string }>();
    return r ? new Response(renderInvoiceHtml(JSON.parse(r.data)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } }) : json({ error: "Not found" }, 404);
  }
  // The invoice shown on the payment-done screen: the invoice markup alone (drawn inside a shadow root by the page), a real PDF to download, and "e-mail it to me".
  const ix = p.match(/^\/api\/invoice\/(inv_[0-9a-f]{32})(\.fragment|\.pdf|\/email)$/);
  if (ix) {
    const r = await db.prepare("SELECT data, number FROM invoice WHERE token=?").bind(ix[1]).first<{ data: string; number: string }>();
    if (!r) return json({ error: "Not found" }, 404);
    const data: InvoiceData = JSON.parse(r.data);
    const origin = env.PUBLIC_ORIGIN ?? url.origin;
    if (req.method === "GET" && ix[2] === ".fragment") {
      const full = renderInvoiceHtml(data), style = full.match(/<style>[\s\S]*?<\/style>/)?.[0] ?? "";
      const body = full.replace(/^[\s\S]*?<\/head>\s*(<body[^>]*>)?/i, "").replace(/<\/body>\s*<\/html>\s*$/i, "").replace(/<div class="mark139[^"]*"[\s\S]*?<\/span><\/div>/, "");
      return new Response(style + body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    }
    if (req.method === "GET" && ix[2] === ".pdf") {
      const pdf = new PdfDoc(); pdf.footer = `${data.brand.name} · ${r.number}`;
      pdf.para(data.brand.name, { font: "F2", size: 18, color: NAVY }); pdf.gap(8);
      for (const line of renderInvoiceText(data).split("\n").slice(1)) { if (line.trim()) pdf.para(line, { size: 10 }); else pdf.gap(7); }
      return new Response(pdf.build() as unknown as BodyInit, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="invoice-${r.number.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf"`, "cache-control": "no-store", "x-robots-tag": "noindex" } });
    }
    if (req.method === "POST" && ix[2] === "/email") {
      const b = await body(req); const to = b && typeof b.to === "string" ? refusedMail(b.to) ?? "" : "";
      if (!EMAIL.test(to)) return json({ error: "Enter a valid e-mail address." }, 400);
      const k = `invmail/${ix[1]}`, used = Number((await db.prepare("SELECT v FROM kv WHERE k=?").bind(k).first<{ v: string }>())?.v ?? 0);
      if (used >= 5) return json({ error: "This invoice has already been e-mailed 5 times." }, 429);
      if (!(await spend(1))) return busy();
      await db.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").bind(k, String(used + 1)).run();
      await sendMail(env, db, to, `${data.brand.name}: invoice ${r.number}`, `Your invoice.\n\nINVOICE\n${renderInvoiceText(data)}\n\nView or print it: ${origin}/api/invoice/${ix[1]}\nDownload the PDF: ${origin}/api/invoice/${ix[1]}.pdf`, now);
      return json({ ok: true });
    }
  }
  const im = p.match(/^\/api\/invoice\/(inv_[0-9a-f]{32})$/);
  if (req.method === "GET" && im) {
    const r = await db.prepare("SELECT data FROM invoice WHERE token=?").bind(im[1]).first<{ data: string }>();
    return r ? new Response(renderInvoiceHtml(JSON.parse(r.data)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } }) : json({ error: "Not found" }, 404);
  }
  return null;
}
