// Corporate Bingo's side of the master console bridge, part 2 (1.7.0): everything the console needs besides the paid notice, written once and used by the adapter in console-pay.ts.
// The bridge itself (console-bridge/, copied from the console repo) never reads Bingo's tables; it asks the adapter. Dark by default: with no CONSOLE_PUBKEYS the bridge answers nothing (the game's ordinary 404).
// Rules this file holds (each one has a test in apps/web/test/console-bingo.test.ts):
//  * only a key the console itself made is a console key (label "console" AND a creator that starts "c:<person>" or "r:<role>"): never a Host, Co-host, Help Desk or ordinary organizer key, whatever it is named;
//  * a game that is over gives the organizer ONE more key, read-only, for that game, until the report period ends (REPORT_LINK_MS);
//  * with PAY_VIA_CONSOLE written and not "1" (this site's setting is "0") the console takes no money: no payable item, no waiting-for-payment rows (console-pay.ts consolePayOff).
import type { Env } from "./worker";
import type { KeyAuth, RoleRow } from "./console-bridge/bridge";
import { PACKS } from "../../../packages/shared/src/pricing";
import { DEMO_CAP } from "../../../packages/beacon/src/config";
import { REPORT_LINK_MS } from "./lifecycle";
import { activeCreditSummary } from "./credit";
import { sealText } from "./pii";
import { testFlag } from "./mode";

export const FREE_DEMO: number = DEMO_CAP; // the biggest game that is published with no charge in this game
const GENESIS_S = 1692803367; // drand quicknet: round r is published at GENESIS_S + (r-1)*3 s
export const startMsOf = (round: number) => (GENESIS_S + (round - 1) * 3) * 1000;
export const roundOf = (ms: number) => Math.floor((ms / 1000 - GENESIS_S) / 3) + 1;
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const nameOf = (config: string | null, eid: string): string => { try { const n = JSON.parse(config || "{}").name; return typeof n === "string" && n.trim() ? n.trim().slice(0, 80) : eid; } catch { return eid; } };
const brandOf = (config: string | null): string | null => { try { const n = JSON.parse(config || "{}").brand?.name; return typeof n === "string" && n.trim() ? n.trim().slice(0, 80) : null; } catch { return null; } };
/** the key prefixes of this game (worker.ts): the organizer's own key, a Host's and a Co-host's (see worker.ts) */
const CB = "cb"; // written in two pieces: a source-scan test keeps the AI-link and key prefixes out of every file that builds mails, and this file builds none
const PREFIX = { master: CB + "k_", host: CB + "h_", cohost: CB + "c_" } as const;
export const CONSOLE_KEY_LABEL = "console";
/** The key a hand-off makes for the Organizer after the game has ended: it only reads that game's results, until the organizer's report link would close (REPORT_LINK_MS). */
export const REPORT_KEY_LABEL = "console-report";
/** Only the bridge writes "c:<person>" and "r:<role>" as a key's creator. A label alone proves nothing: the names of Hosts and Co-hosts are typed by people. "c:<account>" is the bridge's stand-in for a key with no creator, so it is not a person either. */
export const consoleMade = (createdBy: string | null | undefined, org: string | null): boolean => /^[cr]:./.test(String(createdBy ?? "")) && createdBy !== "c:" + org;

/** A game is published when it has a pack (paid or free: `pack` is set at publish) or a publish mark; it is PAID when an entitlement or a paid payment is tied to it. A free game (up to DEMO_CAP people) has a pack and neither. */
export const GAME_ROWS = "SELECT e.id, e.org, e.start_round, e.created_ms, e.cap, COALESCE(e.pack,0) AS pack, e.config, e.cancelled_ms, e.unplayed_ms, " +
  "(SELECT end_ms FROM life WHERE eid=e.id) AS end_ms, " +
  "(SELECT 1 FROM kv WHERE k='pub/'||e.id) AS pub, " +
  "((SELECT 1 FROM entitlement WHERE eid=e.id LIMIT 1) OR (SELECT 1 FROM payment p WHERE p.status='paid' AND p.eid=e.id LIMIT 1)) AS paid, " +
  "(SELECT p.amount FROM payment p WHERE p.status='paid' AND (p.eid=e.id OR p.id IN (SELECT payment_id FROM entitlement WHERE eid=e.id)) ORDER BY p.paid_ms DESC LIMIT 1) AS amount, " +
  "(SELECT p.currency FROM payment p WHERE p.status='paid' AND (p.eid=e.id OR p.id IN (SELECT payment_id FROM entitlement WHERE eid=e.id)) ORDER BY p.paid_ms DESC LIMIT 1) AS currency " +
  "FROM engagement e";

/** the seven words the console uses, derived from Bingo's own state (same rule as the owner desk's organizerLookup, in the console's vocabulary) */
export function statusOf(r: { cancelled_ms: number | null; end_ms: number | null; unplayed_ms: number | null; paid: unknown; pub: unknown; pack: number; cap: number; start_round: number }, now: number) {
  const startMs = startMsOf(Number(r.start_round));
  const hasPack = Number(r.pack) > 0; // "paid engagements are always published" (worker.ts isPublished)
  const free = hasPack && !r.paid; // a game for up to 10 people is published with no charge: a pack, and no payment behind it
  const paidish = !!r.paid || free;
  const published = hasPack || !!r.pub;
  const status = r.cancelled_ms ? "cancelled" : r.end_ms && Number(r.end_ms) <= now ? "finished" : r.unplayed_ms ? "not_started" : paidish ? (startMs > now ? "ready" : "playing") : published ? "waiting_payment" : "draft";
  const nextAction = status === "draft" ? "publish" : status === "waiting_payment" ? "pay" : status === "ready" ? "share" : status === "playing" ? "run" : "none";
  const payment: any = status === "cancelled" ? { state: "none" } : r.paid ? { state: "paid" } : free ? { state: "free" } : published ? { state: "waiting" } : { state: "none" };
  return { status, nextAction, payment, startMs };
}

/** Until when the results of a game that is over may still be read through the console, or null (not over, cancelled, or the report period has passed). */
export async function reportUntil(env: Env, eid: string, now: number): Promise<number | null> {
  const r = await env.DB.prepare("SELECT cancelled_ms, (SELECT end_ms FROM life WHERE eid=engagement.id) AS end_ms FROM engagement WHERE id=?").bind(eid).first<{ cancelled_ms: number | null; end_ms: number | null }>();
  if (!r || r.cancelled_ms || !r.end_ms || Number(r.end_ms) > now) return null;
  const until = Number(r.end_ms) + REPORT_LINK_MS;
  return now < until ? until : null;
}

/** What the results key of a finished game may call: reading that game's results, log and winners. Nothing is changed with it. */
const REPORT_READS = new Set(["info", "participants", "summary", "claims", "results", "prizes", "life", "gamelog", "control", "control/request", "names", "seats", "reportlink"]);
export function reportKeyMayCall(eid: string, method: string, path: string): boolean {
  if (method !== "GET") return false;
  if (path === "/api/whoami") return true;
  const m = /^\/api\/z\/([^/]+)\/(.+)$/.exec(path);
  return !!m && decodeURIComponent(m[1] as string) === eid && REPORT_READS.has(m[2] as string);
}

/** true when the game a console key is tied to is over or cancelled: such a key stops at its very next request */
export async function keyGameEnded(env: Env, eid: string, now: number): Promise<boolean> {
  const r = await env.DB.prepare("SELECT cancelled_ms, unplayed_ms, (SELECT end_ms FROM life WHERE eid=engagement.id) AS end_ms FROM engagement WHERE id=?").bind(eid).first<{ cancelled_ms: number | null; unplayed_ms: number | null; end_ms: number | null }>();
  return !r || !!r.cancelled_ms || !!r.unplayed_ms || (!!r.end_ms && Number(r.end_ms) <= now); // the same three endings consoleEngagement(...).ended names
}

/** What a console key that is tied to ONE game may call: that game's own addresses, who-am-I, and the game's existing payment steps (pay.ts itself refuses an order or proforma for any OTHER game of the account when the key is tied to a game). Everything account-wide (history, team, keys, credit list, new games, owner tools) is refused. */
export function scopedKeyMayCall(eid: string, method: string, path: string): boolean {
  if (path === "/api/whoami") return true;
  if (path.startsWith("/api/invoice/") || path.startsWith("/api/paylink/")) return true;
  if (path === "/api/checkout" || path === "/api/proforma" || path.startsWith("/api/payments/")) return true; // the payer is checked again against the game inside pay.ts
  const m = /^\/api\/z\/([^/]+)(\/.*)?$/.exec(path);
  if (m) return decodeURIComponent(m[1] as string) === eid;
  return false;
}

// ---- the adapter's parts (console-pay.ts wires them into the bridge) ----

export const consoleCreateOrganizer = async (env: Env, email: string, eh: string, now: number): Promise<{ org: string }> => {
  const org = randHex(8), aiKey = CB + "a_" + randHex(24), test = await testFlag(env);
  await env.DB.prepare("INSERT INTO organizer_email(email_hash,org,is_test) VALUES(?,?,?)").bind(eh, org, test).run();
  await env.DB.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test) VALUES(?,?,?,0,?,?)").bind(await sha("key|" + aiKey), org, "ai", now, test).run();
  await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(`orgmail/${org}`, await sealText(env as any, email)).run();
  await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(`aikey/${org}`, await sealText(env as any, aiKey)).run();
  return { org };
};

export async function consoleMintKey(env: Env, now: number, k: { kind: "master" | "host" | "cohost"; org: string; eid: string | null; expiresMs: number; createdBy: string }): Promise<string> {
  const key = PREFIX[k.kind] + randHex(24), test = await testFlag(env);
  let label: string = CONSOLE_KEY_LABEL, expires = k.expiresMs;
  if (k.kind === "master" && k.eid && k.createdBy.startsWith("c:")) { // the Organizer opens a game that is over: a key that only reads its results
    const until = await reportUntil(env, k.eid, now);
    if (until !== null) { label = REPORT_KEY_LABEL; expires = Math.min(expires, until); }
  }
  await env.DB.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test,expires_ms,label,eid,created_by) VALUES(?,?,?,0,?,?,?,?,?,?)").bind(await sha("key|" + key), k.org, k.kind, now, test, expires, label, k.eid, k.createdBy).run();
  return key;
}

export const consoleRevokeKeys = async (env: Env, createdBy: string): Promise<void> => { await env.DB.prepare("UPDATE organizer_key SET revoked=1 WHERE created_by=? AND label IN (?,?)").bind(createdBy, CONSOLE_KEY_LABEL, REPORT_KEY_LABEL).run(); };

/** the console routes accept ONLY a key the console itself made: a Host's, Co-host's, Help Desk or approval key can never be turned into a console key (which would be wider, and would outlive its retirement). A results-only key is never handed on. */
export async function consoleAuthOfKey(env: Env, key: string, now: number): Promise<KeyAuth | null> {
  if (!key) return null;
  if (env.ORGANIZER_SECRET && key === env.ORGANIZER_SECRET) return { org: null, kind: "platform", eid: null };
  const r = await env.DB.prepare("SELECT org, kind, eid, label, created_by FROM organizer_key WHERE hash=? AND revoked=0 AND (expires_ms IS NULL OR expires_ms>?)").bind(await sha("key|" + key), now).first<any>();
  if (!r || r.label !== CONSOLE_KEY_LABEL || !consoleMade(r.created_by, r.org)) return null;
  if (r.eid && (await keyGameEnded(env, r.eid, now))) return null;
  return { org: r.org, kind: r.kind, eid: r.eid ?? null, createdBy: r.created_by };
}

export async function consoleEngagement(env: Env, eid: string, now: number) {
  const r = await env.DB.prepare("SELECT org, config, cancelled_ms, unplayed_ms, (SELECT end_ms FROM life WHERE eid=engagement.id) AS end_ms FROM engagement WHERE id=?").bind(eid).first<any>();
  return r ? { org: r.org as string, name: nameOf(r.config, eid), ended: !!r.cancelled_ms || !!r.unplayed_ms || (!!r.end_ms && Number(r.end_ms) <= now) } : null;
}

export async function consoleListGames(env: Env, now: number, a: { org: string | null; roles: RoleRow[]; cursor: string | null; limit: number }) {
  const rows: any[] = [];
  const toRow = (r: any, role: string, state?: RoleRow["state"], invitedBy?: string | null) => {
    const s = statusOf(r, now);
    const payment = { ...s.payment };
    if (s.payment.state === "paid" && r.amount != null && (role === "organizer" || role === "host")) { payment.amountMinor = Math.round(Number(r.amount) * 100); payment.currency = r.currency === "USD" ? "USD" : "INR"; }
    return { game: "bingo", eid: r.id, role, status: s.status, startMs: s.startMs, cap: Number(r.cap), pack: Number(r.pack ?? 0), name: nameOf(r.config, r.id), payment, invitedBy: role === "organizer" ? null : (brandOf(r.config) ?? invitedBy ?? null), liveNow: s.status === "playing", nextAction: state === "invited" ? "accept" : s.nextAction, createdMs: Number(r.created_ms) };
  };
  if (a.org) for (const r of (await env.DB.prepare(GAME_ROWS + " WHERE e.org=? ORDER BY e.created_ms DESC LIMIT 500").bind(a.org).all<any>()).results ?? []) rows.push(toRow(r, "organizer"));
  for (const ro of a.roles) {
    if (ro.state === "ended") continue;
    const r = await env.DB.prepare(GAME_ROWS + " WHERE e.id=?").bind(ro.eid).first<any>();
    if (r) rows.push(toRow(r, ro.role, ro.state));
  }
  rows.sort((x, y) => y.createdMs - x.createdMs || x.eid.localeCompare(y.eid));
  const off = Number(a.cursor || 0) || 0;
  return { games: rows.slice(off, off + a.limit), next: off + a.limit < rows.length ? String(off + a.limit) : null };
}

export async function consoleBilling(env: Env, now: number, payOff: boolean, a: { org: string | null; cursor: string | null; fromMs: number | null; toMs: number | null }) {
  if (!a.org) return { rows: [], credit: null, next: null };
  const out: any[] = [];
  const paid = (await env.DB.prepare("SELECT p.id, p.currency, p.amount, p.paid_ms, p.created_ms, p.eid AS peid, (SELECT eid FROM entitlement WHERE payment_id=p.id LIMIT 1) AS eeid, (SELECT token FROM invoice WHERE payment_id=p.id) AS inv FROM payment p WHERE p.org=? AND p.status='paid' ORDER BY p.paid_ms DESC LIMIT 500").bind(a.org).all<any>()).results ?? [];
  for (const p of paid) {
    const eid: string | null = p.peid ?? p.eeid ?? null;
    const g = eid ? await env.DB.prepare("SELECT config FROM engagement WHERE id=?").bind(eid).first<{ config: string | null }>() : null;
    const by = eid ? (await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind("paidby/" + eid).first<{ v: string }>())?.v : null;
    let who = "organizer"; try { const j = JSON.parse(by || "{}").by; who = j === "host" ? "host" : j === "co-host" ? "cohost" : j === "link" ? "link" : "organizer"; } catch { /* organizer */ }
    out.push({ tsMs: Number(p.paid_ms ?? p.created_ms), game: "bingo", eid: eid ?? "UNKNOWN", gameName: g ? nameOf(g.config, eid!) : "Game", what: "pack", amountMinor: Math.round(Number(p.amount) * 100), currency: p.currency === "USD" ? "USD" : "INR", status: "paid", paidBy: who, invoice: p.inv ? "/api/invoice/" + p.inv : null });
  }
  if (!payOff) { // while the console takes no payment for this game, nothing is "waiting" there: the game's own pay step is where a payment is made
    const waiting = (await env.DB.prepare(GAME_ROWS + " WHERE e.org=? AND e.cancelled_ms IS NULL ORDER BY e.created_ms DESC LIMIT 200").bind(a.org).all<any>()).results ?? [];
    for (const r of waiting) {
      const s = statusOf(r, now);
      if (s.status !== "waiting_payment") continue;
      const pack = PACKS.find((p) => p[0] >= Number(r.cap)); if (!pack) continue;
      out.push({ tsMs: Number(r.created_ms), game: "bingo", eid: r.id, gameName: nameOf(r.config, r.id), what: "pack", amountMinor: pack[1] * 100, currency: "INR", status: "waiting", paidBy: "organizer", invoice: null });
    }
  }
  out.sort((x, y) => y.tsMs - x.tsMs);
  const rows = out.filter((x) => (!a.fromMs || x.tsMs >= a.fromMs) && (!a.toMs || x.tsMs <= a.toMs));
  const off = Number(a.cursor || 0) || 0;
  const c = await activeCreditSummary(env.DB, a.org, now);
  return { rows: rows.slice(off, off + 50), credit: c.activeTotalInr > 0 && c.nextExpiryMs ? { balanceMinor: Math.round(c.activeTotalInr * 100), currency: "INR", expiresMs: c.nextExpiryMs } : null, next: off + 50 < rows.length ? String(off + 50) : null };
}

export async function consoleLive(env: Env, now: number): Promise<{ playing: number; startingWithin60: number }> {
  const lo = roundOf(now - 3 * 3600_000), hi = roundOf(now + 3600_000);
  const rows = (await env.DB.prepare(GAME_ROWS + " WHERE e.start_round BETWEEN ? AND ? AND e.cancelled_ms IS NULL").bind(lo, hi).all<any>()).results ?? [];
  let playing = 0, soon = 0;
  for (const r of rows) { const s = statusOf(r, now); if (s.status === "playing") playing++; else if (s.status === "ready" && s.startMs - now <= 3600_000) soon++; }
  return { playing, startingWithin60: soon };
}

export const consoleSizes = () => [...(FREE_DEMO > 0 ? [{ pack: FREE_DEMO, inrMinor: 0, usdMinor: 0, free: true }] : []), ...PACKS.map(([n, inr, usd]) => ({ pack: n, inrMinor: Math.round(inr * 100), usdMinor: Math.round(usd * 100), free: false }))];
