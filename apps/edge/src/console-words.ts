// 1.8.2 (owner rule, 5 Dec 2026): every game goes only through console -> Moneypenny -> IT Services by Rajat Agarwal -> Razorpay; this game never takes money itself.
// The words for that, kept in one small leaf module so the server (credit.ts, cancel.ts), the AI texts and the tests say the same thing (the same file and sentence as Housie 1.17.4).
// FALSIFIED BY: any other refund sentence on a customer path, or a "move the game" offer for a game the console has already given the money back for.

/** The cancel rule plus the owner's one refund sentence, exact (1.9.3, WO-12: owner answer A on D-06, 23 Dec 2026, replaces the 5 Dec "Moneypenny Credits" wording).
 *  The second sentence is the same on every site, in the chat and on the invoices: "A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full." */
/** Credit that this game itself holds (not a console payment) stays with the game: mails about it keep the earlier true sentence. */
export const HELD_REFUND_LINE = "A cancelled or unused amount stays with the game as credit for 365 days; a wrong or double charge is refunded in full.";
export const MONEYPENNY_CREDIT_LINE = "A paid game can be cancelled until its start time. A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full.";

/** a cancelled game paid through the console can never be moved back: its money has already gone back to Moneypenny */
export const CONSOLE_CREDIT_REOPEN = "This game's payment came back as Moneypenny Credits. Please create a new game and use the credits.";

/** WO-23: said wherever this game mentions credit it holds itself. There is no route that spends it here; no refund is promised. */
export const HELD_CREDIT_LINE = "This credit cannot be used to pay for another game here. To ask about an unused credit, write to hello@corporatetambola.com.";

/** an old pay route asked while payments go through the console (fail closed, gentle) */
export const PAY_IN_CONSOLE = "Payment is made in your console now. Please open your console and press Pay.";
