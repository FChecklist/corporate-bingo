// TEST FIXTURE ONLY (WO-23). This game's own checkout was removed: no production code opens an order any more.
// Payments opened BEFORE the removal still exist and must still be finished (webhook, fulfil, invoice, credit, cancel). To test that, these helpers write
// the rows the old checkout wrote. The requests "POST /api/checkout", "/api/payments/test" and "/api/payments/verify" are answered HERE, never by the Worker,
// so a test that uses them proves nothing about those addresses (pay-removed.test.ts does that, with the real handler).
import { createHmac } from "node:crypto";
import { handle as realHandle, type Env } from "../src/worker";
import { fulfil, type PayEnv } from "../src/pay";
import { accountEmail } from "../src/emailkey";
import { adjustFor, adjustMeta, adjustNotes } from "../src/price-adjust";
import { creditAppliedFor } from "../src/credit";
import { ledgerFields, siteOf } from "../src/ledger";
import { partnerCode, phoneHashFor, refCode } from "../src/partners";
import { helperRefFor } from "../src/helpdesk";
import { testFlag } from "../src/mode";
import { txnIdOf } from "../src/ledgerc";
import { pendingEmail } from "../src/payfirst";
import { recordConsent } from "../src/consent";
import { PACKS, price } from "../../../packages/shared/src/pricing";
import { toMinor } from "../../../packages/billing/src";

export const LEGACY = /^\/api\/(checkout|payments\/(test|verify))$/;
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const spend = async () => true;

export async function legacyPay(req: Request, env0: Env, now = Date.now()): Promise<Response> {
  const env = env0 as PayEnv, db = env.DB, url = new URL(req.url), path = url.pathname;
  const b: any = await req.json();
  if (path === "/api/payments/verify") {
    const pay = await (await fetch(`${env.RAZORPAY_BASE_URL}/payments/${b.razorpay_payment_id}`)).json() as any;
    const raw = JSON.stringify({ event: "payment.captured", created_at: Math.floor(now / 1000), payload: { payment: { entity: pay } } });
    const r = await realHandle(new Request(url.origin + "/api/payments/webhook", { method: "POST", headers: { "x-razorpay-signature": createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest("hex") }, body: raw }), env0, now);
    if (r.status !== 200) return r;
    const row = await db.prepare("SELECT result FROM payment WHERE id=?").bind(b.paymentId).first<{ result: string }>();
    return json(JSON.parse(row!.result));
  }
  const siteTest = (await testFlag(env)) === 1;
  const rzp = siteTest || !env.RAZORPAY_KEY_ID ? null : { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET!, baseUrl: env.RAZORPAY_BASE_URL };
  const key = req.headers.get("x-organizer") ?? "";
  let org: string | null = null, eid: string | null = null, pack = Number(b.pack), paidBy: string | null = null;
  if (key && b.eid) {
    const k = await db.prepare("SELECT org, kind FROM organizer_key WHERE hash=?").bind(await sha("key|" + key)).first<{ org: string; kind: string }>();
    const e = await db.prepare("SELECT cap FROM engagement WHERE id=?").bind(b.eid).first<{ cap: number }>();
    if (!k || !e) return json({ error: "fixture: unknown key or game" }, 404);
    org = k.org; eid = b.eid; paidBy = ({ master: "organizer", host: "host", cohost: "co-host" } as Record<string, string>)[k.kind] ?? null;
    pack = PACKS.find((x) => x[0] >= e.cap)![0];
  }
  const first = !b.email && !b.name && !b.org, country = typeof b.country === "string" && b.country ? b.country.slice(0, 2) : "IN";
  const cur: "INR" | "USD" = first ? (country === "IN" ? "INR" : "USD") : b.currency === "USD" ? "USD" : "INR";
  const list = price(pack as any, cur), cpn = await adjustFor(db, eid, pack, cur);
  const full = cpn ? { total: cpn.netMinor / 100, base: cpn.netMinor / 100, tax: 0 } : list;
  const credited = eid ? Math.round((await creditAppliedFor(db, eid)) * 100) / 100 : 0;
  const total = Math.round((full.total - credited) * 100) / 100;
  const tax = credited > 0 ? (cur === "INR" ? Math.round((total - total / 1.18) * 100) / 100 : 0) : full.tax;
  const id = "pay_" + hex(8), email = first ? pendingEmail(id) : accountEmail(b.email);
  const name = String(b.name || b.org || "").trim(), phone = typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
  await recordConsent(db, { subject: org ?? id, kind: "K3", ref: id, now });
  const meta = { org: String(b.org ?? "").trim(), name, ...(first ? { deferInvoice: true } : {}), ...(phone ? { phone: "+91" + phone } : {}), country, taxId: String(b.taxId ?? ""), origin: env.PUBLIC_ORIGIN ?? url.origin, ...(org ? { orgId: org, eid, gameId: eid, paidBy, ...(credited > 0 ? { creditInr: credited } : {}) } : {}), ...adjustMeta(cpn) };
  const order = rzp ? await (await fetch(`${rzp.baseUrl}/orders`, { method: "POST", body: JSON.stringify({ amount: toMinor(total), currency: cur, receipt: id, notes: { ...adjustNotes(cpn), payment_ref: id, ...(eid ? { game_id: eid } : {}), txn_id: txnIdOf(id) } }) })).json() as any : null;
  const lf = ledgerFields(siteOf(meta.origin), "game_pack", `pack_${pack}`, org);
  const ref = (await helperRefFor(db, eid)) ?? refCode(b.ref), bph = partnerCode(b.phone);
  await db.prepare("INSERT INTO payment(id,org,email,pack,currency,amount,tax,rzp_order_id,status,created_ms,meta,ref,buyer_phone_hash,is_test,eid,site,product,product_type,product_ref,payer_user,txn_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, null, email, pack, cur, total, tax, order?.id ?? null, "created", now, JSON.stringify(meta), ref, bph ? await phoneHashFor(env, bph) : null, siteTest ? 1 : 0, eid, lf.site, lf.product, lf.productType, lf.productRef, lf.payerUser, txnIdOf(id)).run();
  if (!rzp) { const f = await fulfil(env, id, now, spend); return "result" in f ? json({ mode: "test", paymentId: id, result: f.result }) : json({ error: f.error }, f.status); }
  return json({ mode: "razorpay", paymentId: id, razorpay: { keyId: rzp.keyId, orderId: order!.id, amount: toMinor(total), currency: cur, notes: { participants: String(pack) } } });
}
