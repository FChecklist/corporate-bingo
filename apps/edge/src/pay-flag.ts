/** 1.8.3: the ONE reading of the PAY_VIA_CONSOLE flag, used by every pay check (fail closed).
 *  "1"            -> "console": the console takes every payment; no own order, no own checkout.
 *  unset or "0"   -> "own": the old own pay path (roll-back value; production writes "1").
 *  anything else  -> "closed": an odd value (" 1", "true", "yes", "") opens NOTHING: no own order, no own checkout, no console payment. */
export type PayFlag = "console" | "own" | "closed";
export function payFlag(env: unknown): PayFlag {
  const v = (env as { PAY_VIA_CONSOLE?: unknown } | null | undefined)?.PAY_VIA_CONSOLE;
  if (v === "1") return "console";
  if (v === undefined || v === null || v === "0") return "own";
  return "closed";
}
/** True only when the flag is exactly "1". */
export const payViaConsole = (env: unknown): boolean => payFlag(env) === "console";
/** True only when an own order / own checkout may open (flag unset or exactly "0"). */
export const ownPayAllowed = (env: unknown): boolean => payFlag(env) === "own";
