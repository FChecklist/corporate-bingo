// Project CORP_TAMBOLA. Change CHG-CORP_TAMBOLA-20261229-S4SWEEP (29 Dec 2026).
// The one way a network address is turned into the text kept in a counter: a keyed HMAC-SHA-256, so the stored value
// means nothing without the server key. No new secret: the key is the one the visit counts already use
// (VISIT_KEY, else DATA_KEY, else ORGANIZER_SECRET). The same address, scope and key always give the same value,
// so the per-network limits count as before.

export interface NetKeyEnv { VISIT_KEY?: string; DATA_KEY?: string; ORGANIZER_SECRET?: string }

const enc = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>(); // one imported key per secret, per running copy

/** 64 hex characters for this address under this scope ("jip", "pip", ...). Callers cut it to the length they store. */
export async function netHash(env: NetKeyEnv, scope: string, address: string): Promise<string> {
  const secret = env.VISIT_KEY || env.DATA_KEY || env.ORGANIZER_SECRET || "";
  const message = enc.encode(scope + "|" + address);
  const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  // A live server always has one of these keys. With none at all (a bare local run) the counters work as they did before, so no limit is lost.
  if (!secret) return hex(await crypto.subtle.digest("SHA-256", message));
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle.importKey("raw", enc.encode("net/v1|" + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    if (keys.size > 8) keys.clear();
    keys.set(secret, k);
  }
  return hex(await crypto.subtle.sign("HMAC", await k, message));
}
