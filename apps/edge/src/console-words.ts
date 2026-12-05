// 1.8.2 (owner rule, 5 Dec 2026): every game goes only through console -> Moneypenny -> IT Services by Rajat Agarwal -> Razorpay; this game never takes money itself.
// The words for that, kept in one small leaf module so the server (credit.ts, cancel.ts), the AI texts and the tests say the same thing (the same file and sentence as Housie 1.17.4).
// FALSIFIED BY: any other refund sentence on a customer path, or a "move the game" offer for a game the console has already given the money back for.

/** the owner's sentence (5 Dec 2026), exact */
export const MONEYPENNY_CREDIT_LINE = "If you cancel a paid game before it starts, your payment comes back as Moneypenny Credits, valid for 365 days. Unused credits end at the end of the 365th day.";

/** a cancelled game paid through the console can never be moved back: its money has already gone back to Moneypenny */
export const CONSOLE_CREDIT_REOPEN = "This game's payment came back as Moneypenny Credits. Please create a new game and use the credits.";

/** an old pay route asked while payments go through the console (fail closed, gentle) */
export const PAY_IN_CONSOLE = "Payment is made in your console now. Please open your console and press Pay.";
