// What is left of the Razorpay-first payment flow (owner order 2 Nov 2026) after the own checkout was removed (WO-23): payments opened before the removal are still finished.
//   Razorpay Checkout asks for the mobile and e-mail itself and checks them; the Worker takes both back from Razorpay when the payment is captured.
//   AFTER paying the payer may add a name, a company and a GST / Tax ID to the invoice, or skip. The tax invoice is issued when they send or skip, or by itself 15 minutes after capture.
// The routes and the fulfilment live in pay.ts (they need its helpers); everything that can be written without them is here.
import type { D1 } from "./worker";

/** What a payment's e-mail holds between the order and the capture: nobody's address, and never the same for two payments (so no two payers can ever be taken for one organizer). */
const PENDING_DOMAIN = "payer.invalid";
export const pendingEmail = (paymentId: string): string => `${paymentId}@${PENDING_DOMAIN}`;
export const isPendingEmail = (e: unknown): boolean => typeof e === "string" && e.toLowerCase().endsWith("@" + PENDING_DOMAIN);

/** A tax invoice is issued by itself this long after the capture when the payer closed the page without sending or skipping. */
export const INVOICE_AFTER_MS = 15 * 60_000;

/** Every field of the payment form is a constant here, so a later change of the rules is one line (boss note, 2 Nov 2026). */
export const PAY_RULES = {
  /** a GST / Tax ID needs the business name on the invoice */
  taxIdNeedsCompany: true,
  /** longest text kept for the name, the company and the Tax ID */
  maxName: 120, maxTaxId: 20,
} as const;
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const GSTIN_MSG = "That GSTIN does not look right. It has 15 characters, like 27ABCDE1234F1Z5.";
export const COMPANY_MSG = "Please add your company name. A GST invoice needs the business name.";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The visitor's country as Cloudflare tells it (request.cf.country, else the CF-IPCountry header). null = cannot be told: no header, Tor ("T1"), unknown ("XX"). It is only ever the DEFAULT the page starts from. */
export function visitorCountry(req: Request): string | null {
  const c = String((req as unknown as { cf?: { country?: string } }).cf?.country || req.headers.get("cf-ipcountry") || "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
}
/** India pays in rupees with GST; every other country pays in US dollars, with no Indian GST. */
export const currencyForCountry = (country: string): "INR" | "USD" => (country === "IN" ? "INR" : "USD");
/** The optional details after payment. Returns the clean details or the plain-words reason they cannot be used. */
export function cleanInvoiceDetails(b: any, country: string): { ok: true; name: string; org: string; taxId: string } | { ok: false; error: string } {
  const name = str(b?.name).slice(0, PAY_RULES.maxName), org = str(b?.org).slice(0, PAY_RULES.maxName), taxId = str(b?.taxId).toUpperCase().slice(0, PAY_RULES.maxTaxId);
  if (taxId && country === "IN" && !GSTIN_RE.test(taxId)) return { ok: false, error: GSTIN_MSG };
  if (taxId && !org && PAY_RULES.taxIdNeedsCompany) return { ok: false, error: COMPANY_MSG };
  return { ok: true, name, org, taxId };
}

const stamp = (now: number) => new Date(now).toISOString().replace(/[-:T]/g, "").slice(0, 10); // yyyymmddhh

/** Forgets the counters of earlier days (run by the scheduled tick). */
export async function purgePaytestCounters(db: D1, now: number): Promise<void> {
  try {
    const old = stamp(now - 2 * 86_400_000);
    await db.prepare("DELETE FROM kv WHERE (k>='ptl/h/' AND k<?) OR (k>='ptl/d/' AND k<?)").bind(`ptl/h/${old}`, `ptl/d/${old.slice(0, 8)}`).run();
  } catch { /* the next tick tries again */ }
}
