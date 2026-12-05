import { payViaConsole } from "./pay-flag";
// The two settings that decide how this game stands with the master console, and what the health check says about them (the same rule as Corporate Housie and Corporate Lucky Draw).
// This file only REPORTS. It changes no route and no payment: the old pay routes still follow PAY_VIA_CONSOLE === "1" alone (console-pay.ts legacyPayGate); the console's signed payable and paid routes answer nothing payable and refuse a paid notice unless PAY_VIA_CONSOLE is "1" (console-pay.ts consolePayOff).
//  * neither setting: the console bridge is dark;
//  * CONSOLE_PUBKEYS and PAY_VIA_CONSOLE="1": the console is the place to pay;
//  * CONSOLE_PUBKEYS and PAY_VIA_CONSOLE written as "0": the FREE path only, a declared choice: the console can open games, payment is not switched;
//  * anything else is a half switch and fails the health check, so it is noticed at once.
export function goLiveState(env: { PAY_VIA_CONSOLE?: string; CONSOLE_PUBKEYS?: string } | undefined | null): { flag: boolean; keys: boolean; ready: boolean; dark: boolean; freeOnly: boolean; problems: string[] } {
  const flag = payViaConsole(env), keys = !!(env?.CONSOLE_PUBKEYS && String(env.CONSOLE_PUBKEYS).trim());
  const freeOnly = keys && env?.PAY_VIA_CONSOLE === "0";
  const problems: string[] = [];
  if (flag && !keys) problems.push("PAY_VIA_CONSOLE is on but CONSOLE_PUBKEYS is not set: the console cannot tell this game that a payment was made. Set CONSOLE_PUBKEYS, or switch PAY_VIA_CONSOLE off.");
  if (!flag && keys && !freeOnly) problems.push("CONSOLE_PUBKEYS is set but PAY_VIA_CONSOLE is neither 1 nor 0. Set PAY_VIA_CONSOLE=0 to open only the path without payment, or 1 to take payment in the console.");
  return { flag, keys, ready: flag && keys, dark: !flag && !keys, freeOnly, problems };
}
