// Boss order 2 Nov 2026, "Razorpay first": the payer chooses ONLY the country before paying; Razorpay asks for (and checks) the mobile and the e-mail; the page may add a name, a company and a
// GST / Tax ID to the invoice AFTER paying, or skip; the game is paid at the capture and the tax invoice follows (when the payer sends or skips, or by itself 15 minutes after the capture).
// The public Rs 1 / US$ 1 test needs no key any more and is limited per visitor. Everything runs through the real Worker with a real SQLite D1; the gateway is a small stand-in (param-harness).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HOUR, MIN, T, W, call, capture, create, hmac, j, mails, one, organizer, q, reset, restore, uid, verify, checkout } from "./param-harness";
import { COMPANY_MSG, GSTIN_MSG, INVOICE_AFTER_MS, PAY_RULES, isPendingEmail } from "../src/payfirst";
import { issueDueInvoices } from "../src/pay";
import { runTick, type Env } from "../src/worker";

beforeEach(() => reset({ RAZORPAY_INTERNATIONAL: "1" })); afterEach(restore);

/** what Razorpay itself knows about the payer once the payment is captured */
const RZ = { email: "payer.real@razorpay-given.in", contact: "+919876543210", method: "upi", vpa: "ab@okhdfc" };
const GST = "27ABCDE1234F1Z5";

/** a signed-in organizer with an unpaid game */
async function draft() { const o = await organizer(); const id = uid("PF"); expect((await create(o.key, id, { cap: 100 })).status).toBe(200); return { o, id }; }
/** the payer's first step: the game and the country, nothing else (no e-mail, no name, no company, no GST number) */
async function order(g: { o: { h: Record<string, string> }; id: string }, country: string | undefined, headers: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
  const r = await call("POST", "/api/checkout", { eid: g.id, ...(country ? { country } : {}), ...extra }, { ...g.o.h, ...headers });
  return { status: r.status, body: await j(r) };
}
/** Razorpay reports the payment as captured, with what the payer gave it */
const pay = async (c: any, id = "pay_rz1", over: Record<string, unknown> = {}, now = T) => { capture(c, id, { currency: c.razorpay.currency, ...RZ, ...over }); const r = await verify(c, id, {}, now); return { status: r.status, body: await j(r) }; };
const receipt = async (id: string, now = T) => { const r = await call("GET", `/api/payments/${id}/receipt`, undefined, {}, now); return { status: r.status, body: await j(r) }; };
const invoiceCall = async (id: string, body: unknown, now = T) => { const r = await call("POST", `/api/payments/${id}/invoice`, body, {}, now); return { status: r.status, body: await j(r) }; };
const count = (sql: string, ...a: any[]) => one(sql, ...a).c as number;
const invoiceData = (paymentId: string) => JSON.parse(one("SELECT data FROM invoice WHERE payment_id=?", paymentId).data);
const mailTo = (to: string) => mails(to).filter((m) => /invoice|payment received/i.test(m.subject));



describe("paid first, the invoice after", () => {
  test("pay, then skip: the game is paid at once; the tax invoice comes only when they skip, to the e-mail Razorpay gave", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string;
    const p = await pay(c.body);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ ok: true, invoicePending: true, invoiceUrl: null, payer: { email: RZ.email, phone: RZ.contact, method: "UPI" } });
    // paid and published at the capture, nothing waits for the form
    expect(one("SELECT status, email FROM payment WHERE id=?", pid)).toEqual({ status: "paid", email: RZ.email }); // the placeholder is overwritten by what Razorpay holds
    expect(one("SELECT pack FROM engagement WHERE id=?", g.id).pack).toBe(100);
    expect(count("SELECT COUNT(*) c FROM entitlement WHERE payment_id=?", pid)).toBe(1);
    expect(count("SELECT COUNT(*) c FROM invoice")).toBe(0); expect(mailTo(RZ.email).length).toBe(0);
    // what the page may read: no organizer key
    const r = await receipt(pid); expect(r.status).toBe(200); expect(r.body.invoicePending).toBe(true); expect(JSON.stringify(r.body)).not.toContain("cbk_"); expect(r.body.organizerKey).toBeUndefined();
    // skip
    const s = await invoiceCall(pid, { skip: true });
    expect(s.status, JSON.stringify(s.body)).toBe(200); expect(s.body.invoicePending).toBe(false); expect(s.body.invoiceUrl).toMatch(/^\/api\/invoice\//); expect(s.body.invoiceNumber).toBeTruthy();
    expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1);
    const d = invoiceData(pid); expect(d.buyer.gstin).toBeUndefined(); expect(d.buyer.email).toBe(RZ.email); expect(d.buyer.phone).toBe(RZ.contact);
    expect(mailTo(RZ.email).length).toBeGreaterThanOrEqual(1);
    expect(mails().filter((m) => isPendingEmail(m.to_addr)).length).toBe(0); // nobody ever mails the placeholder
    // pressing again changes nothing
    const again = await invoiceCall(pid, { skip: true }); expect(again.status).toBe(200); expect(again.body.alreadyIssued).toBe(true); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1);
  });
  test("pay, then add the details: the invoice carries the company and the GST number; a tax invoice is never edited after it is issued", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string; await pay(c.body);
    const s = await invoiceCall(pid, { name: "Asha Rao", org: "Acme Ltd", taxId: GST.toLowerCase() });
    expect(s.status, JSON.stringify(s.body)).toBe(200); expect(s.body.invoiceUrl).toBeTruthy();
    const d = invoiceData(pid); expect(d.buyer).toMatchObject({ name: "Acme Ltd", gstin: GST, email: RZ.email });
    expect(JSON.stringify(d)).toContain("Asha Rao");
    const late = await invoiceCall(pid, { name: "Someone Else", org: "Other Pvt Ltd", taxId: GST }); // too late: it is issued
    expect(late.status).toBe(200); expect(late.body.alreadyIssued).toBe(true);
    expect(invoiceData(pid).buyer.name).toBe("Acme Ltd"); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1);
  });
  test("a GST number without a company name is asked for the company; a wrong GSTIN is told so; nothing is issued until the details are fine", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string; await pay(c.body);
    const noCo = await invoiceCall(pid, { taxId: GST }); expect(noCo.status).toBe(400); expect(noCo.body.error).toBe(COMPANY_MSG);
    const bad = await invoiceCall(pid, { org: "Acme Ltd", taxId: "12345" }); expect(bad.status).toBe(400); expect(bad.body.error).toBe(GSTIN_MSG);
    expect(count("SELECT COUNT(*) c FROM invoice")).toBe(0); // still open for the payer
    expect((await invoiceCall(pid, { org: "Acme Ltd", taxId: GST })).status).toBe(200); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1);
    expect(PAY_RULES.taxIdNeedsCompany).toBe(true);
  });
  test("pay, then close the page: the invoice is issued by itself 15 minutes after the capture, as it is (billed to the Razorpay e-mail and mobile, no company, no GST number)", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string; await pay(c.body);
    expect(INVOICE_AFTER_MS).toBe(15 * MIN);
    expect(await issueDueInvoices(W.env, T + 14 * MIN)).toBe(0); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(0);
    expect(await issueDueInvoices(W.env, T + 15 * MIN)).toBe(1);
    const d = invoiceData(pid); expect(d.buyer).toMatchObject({ name: RZ.email, email: RZ.email, phone: RZ.contact }); expect(d.buyer.gstin).toBeUndefined();
    expect(mailTo(RZ.email).length).toBeGreaterThanOrEqual(1);
    expect(await issueDueInvoices(W.env, T + 30 * MIN)).toBe(0); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1); // once only
    expect(one("SELECT COUNT(*) c FROM entitlement").c).toBe(1);
  });
  test("an invoice that is due is also issued the next time anybody reads the receipt (when no scheduled tick ran)", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string; await pay(c.body);
    expect((await receipt(pid, T + 10 * MIN)).body.invoicePending).toBe(true);
    const r = await receipt(pid, T + 16 * MIN); expect(r.body.invoicePending).toBe(false); expect(r.body.invoiceUrl).toBeTruthy();
  });
  test("the worker's own scheduled tick issues due invoices (and purges old test counters)", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string; await pay(c.body);
    const early = await runTick(W.env as Env, T + 5 * MIN); expect(early.invoices).toBe(0);
    const due = await runTick(W.env as Env, T + 20 * MIN); expect(due.invoices).toBe(1);
    expect(invoiceData(pid).buyer.email).toBe(RZ.email); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1);
    expect(g.id).toBeTruthy();
  });
  test("the webhook delivered twice, and the browser verify after it: one payment, one grant, nothing issued twice", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string;
    W.payments["pay_w1"] = { id: "pay_w1", order_id: c.body.razorpay.orderId, status: "captured", amount: W.orders[0]!.amount, currency: "INR", ...RZ };
    const ev = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_w1", order_id: c.body.razorpay.orderId, amount: W.orders[0]!.amount } } } });
    const hook = () => call("POST", "/api/payments/webhook", ev, { "x-razorpay-signature": hmac("whsec", ev) });
    expect((await hook()).status).toBe(200); expect((await hook()).status).toBe(200);
    expect(count("SELECT COUNT(*) c FROM entitlement")).toBe(1); expect(count("SELECT COUNT(*) c FROM invoice")).toBe(0);
    expect(one("SELECT email FROM payment WHERE id=?", pid).email).toBe(RZ.email); // the webhook took the e-mail from Razorpay too
    const v = await j(await verify(c.body, "pay_w1")); expect(v.invoicePending).toBe(true);
    const rs = await Promise.all([invoiceCall(pid, { skip: true }), invoiceCall(pid, { skip: true }), invoiceCall(pid, { org: "Acme Ltd" })]);
    for (const r of rs) expect(r.status).toBe(200);
    expect(count("SELECT COUNT(*) c FROM invoice")).toBe(1); expect(mailTo(RZ.email).length).toBe(1);
  });
  test("a payment in US dollars: no Indian GST on the invoice, and the invoice is in US dollars", async () => {
    const g = await draft(); const c = await order(g, "US"); const pid = c.body.paymentId as string;
    const p = await pay(c.body, "pay_usd", { method: "card", card: { network: "Visa", type: "credit", last4: "4242" }, international: true, contact: "+14155550100" });
    expect(p.body).toMatchObject({ currency: "USD", total: 34, payer: { method: "Card" } });
    expect(one("SELECT tax FROM payment WHERE id=?", pid).tax).toBe(0);
    expect((await invoiceCall(pid, { skip: true })).status).toBe(200);
    const d = invoiceData(pid); expect(d.currency).toBe("USD"); expect(d.tax.mode).toBe("none");
  });
  test("if Razorpay gives no usable e-mail the game is still paid, and nobody is mailed at the placeholder", async () => {
    const g = await draft(); const c = await order(g, "IN"); const pid = c.body.paymentId as string;
    const p = await pay(c.body, "pay_noem", { email: undefined }); expect(p.status).toBe(200);
    expect(isPendingEmail(one("SELECT email FROM payment WHERE id=?", pid).email)).toBe(true); expect(one("SELECT pack FROM engagement WHERE id=?", g.id).pack).toBe(100);
    expect(p.body.payer.email).toBeNull();
    expect((await invoiceCall(pid, { skip: true })).status).toBe(200);
    expect(mails().filter((m) => isPendingEmail(m.to_addr)).length).toBe(0);
  });
  test("only a payment id that exists and was paid can be read or finished", async () => {
    expect((await receipt("pay_0000000000000000")).status).toBe(404);
    expect((await invoiceCall("pay_0000000000000000", { skip: true })).status).toBe(404);
    const g = await draft(); const c = await order(g, "IN");
    expect((await receipt(c.body.paymentId)).status).toBe(202); // not paid yet: still confirming
    expect((await invoiceCall(c.body.paymentId, { skip: true })).status).toBe(202);
    expect(count("SELECT COUNT(*) c FROM invoice")).toBe(0);
  });
});


