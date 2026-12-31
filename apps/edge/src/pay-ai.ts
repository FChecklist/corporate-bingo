// Project CORP_TAMBOLA | Bingo v1.13.2 | CHG-CORP_TAMBOLA-20261229-BGS4TRUST | 29 Dec 2026
// Purpose: the owner's rule "the AI can show the payment page link with the amount to pay; the user clicks it and pays".
// This only builds words and an address. It never takes a payment, and the AI never pays.
import { PACKS, price } from "../../../packages/shared/src/pricing";

/** The console opens this one game with its Pay now button (corporate-console public/core/intent.js). */
export const gamePayLink = (consoleBase: string, eid: string): string => `${consoleBase.replace(/\/+$/, "")}/?game=bingo&eid=${encodeURIComponent(eid)}`;

export interface PayInfo { payUrl: string; payAmount: { inr: number; usd: number; words: string } }

/** A link is given only for a published game that is still waiting for payment and can still be paid for. */
export function payInfo(url: string, g: { cap: number; published: boolean; unpaid: boolean; cancelled: boolean; ended: boolean; demo: boolean; confirming: boolean }): PayInfo | null {
  if (!g.published || !g.unpaid || g.cancelled || g.ended || g.demo || g.confirming) return null;
  const pack = PACKS.find((x) => x[0] >= g.cap)?.[0];
  if (!pack) return null;
  const inr = price(pack, "INR").total, usd = price(pack, "USD").total;
  return { payUrl: url, payAmount: { inr, usd, words: `₹${inr.toLocaleString("en-IN")} (US$ ${usd} outside India)` } };
}
