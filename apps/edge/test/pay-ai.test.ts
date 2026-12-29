// CHG-CORP_TAMBOLA-20261229-BGS4TRUST: the payment page link and amount are given only for a published, unpaid game that can still be paid for.
import { describe, expect, test } from "bun:test";
import { gamePayLink, payInfo } from "../src/pay-ai";

const open = { cap: 100, published: true, unpaid: true, cancelled: false, ended: false, demo: false, confirming: false };
const url = gamePayLink("https://console.corporatetambola.com/", "AB-12");

describe("payment page link with amount", () => {
  test("the link opens this game in the console", () => { expect(url).toBe("https://console.corporatetambola.com/?game=bingo&eid=AB-12"); });
  test("a published unpaid game gets the link and the price of its size", () => {
    expect(payInfo(url, open)).toEqual({ payUrl: url, payAmount: { inr: 2399, usd: 34, words: "₹2,399 (US$ 34 outside India)" } });
    expect(payInfo(url, { ...open, cap: 101 })!.payAmount.inr).toBe(3499);
  });
  test("no link for a draft, a paid, cancelled, ended or demo game, or while a payment is being confirmed", () => {
    for (const no of [{ published: false }, { unpaid: false }, { cancelled: true }, { ended: true }, { demo: true }, { confirming: true }]) expect(payInfo(url, { ...open, ...no })).toBeNull();
  });
});
