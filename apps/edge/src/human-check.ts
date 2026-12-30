// Project CORP_TAMBOLA. Date 2026-12-30. Purpose: the optional human check (Cloudflare Turnstile) on the forms where a visitor who is not signed in makes the site send an e-mail.
// It is on only when BOTH settings exist (TURNSTILE_SITE_KEY and TURNSTILE_SECRET), because the page cannot show the box without the public key. Off = everything works as before.
// Never used on players joining or playing, or on any machine route.

export interface HumanCheckEnv { TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET?: string }

export const HUMAN_CHECK_MESSAGE = "The human check did not pass. Please wait for it to finish, then try again.";

/** the public key the page needs, or "" when the check is not set up */
export const humanCheckKey = (env: HumanCheckEnv): string => (env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : "");

/** true = carry on. When the check is on, a missing or refused token, or a verify service that cannot be reached, is a "no" (the person can simply try again). */
export async function humanCheckPassed(env: HumanCheckEnv, token: unknown, ip: string | null): Promise<boolean> {
  if (!humanCheckKey(env)) return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    // a generous limit: a slow answer must not turn a real person away
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ secret: env.TURNSTILE_SECRET!, response: token, ...(ip ? { remoteip: ip } : {}) }) });
    return r.ok && ((await r.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}
