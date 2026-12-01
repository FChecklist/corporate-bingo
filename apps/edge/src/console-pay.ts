// The console's "paid" notice (owner order 20 Nov 2026): home -> console -> Moneypenny -> IT Services -> Razorpay. An organizer pays in the console only.
// The console tells this game, with a SIGNED assertion (act "paid", 60 seconds, one use), that a Moneypenny order for ONE game is paid. The game marks itself PAID once per order id
// and only then can the game start (an unpaid game stays locked at its start time: worker.ts `locked`). The signed-notice machinery is the bridge copied byte for byte from the
// console repo (console-bridge/, contract v1, docs/PAY_STEP.md). This file is the game's side of it: the adapter's `markPaid`, and the old pay screens behind a flag.
//   * DARK: without CONSOLE_PUBKEYS every /api/console/ route does not exist (the normal 404). With it, the whole bridge answers (1.7.0): console sign-in, the games list, hand-off, roles, and the paid notice below.
//     The rest of the adapter (keys, games list, billing, results key) is in console-adapter.ts; this file keeps the money part, which 1.7.0 did not change.
//   * PAY_VIA_CONSOLE = "1": the old pay pages and routes answer with a redirect to the console (pages) or a plain refusal (API, HTTP 410 Gone). Nothing is deleted: the code and the data stay behind the flag.
//     Razorpay's own notice to this game (/api/payments/webhook) is never redirected: money that was already paid must still be recorded.
import { endRoles, handleConsole, legacyPayRedirect, type Adapter, type KeyAuth } from "./console-bridge/bridge";
import { parseKeyList, verifyAssertion } from "./console-bridge/assertion";
import { ensureBridgeSchema } from "./console-bridge/schema";
import type { D1 as BridgeD1 } from "./console-bridge/d1";
import { DEMO_CAP, GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { packFor } from "./paylink";
import { ipGroup } from "./ipkey";
import { LATE_PAY_LEAD_ROUNDS, MAX_DRAFTS, sendMail, type PayEnv } from "./pay";
import { openText, sealText } from "./pii";
import { BRAND } from "./brand";
import { emailKey } from "./emailkey";
import RELEASES from "./releases.json";
import { consoleAuthOfKey, consoleBilling, consoleCreateOrganizer, consoleEngagement, consoleListGames, consoleLive, consoleMintKey, consoleRevokeKeys, consoleSizes, FREE_DEMO } from "./console-adapter";
import type { Env } from "./worker";

export interface ConsoleEnv extends Env { LEGACY_OPEN_GAMES?: string; CONSOLE_PUBKEYS?: string; PAY_VIA_CONSOLE?: string; LOGIN_VIA_CONSOLE?: string; CONSOLE_ORIGIN?: string; HOME_ORIGIN?: string; PUBLIC_ORIGIN?: string }
export const CONSOLE_ORIGIN_DEFAULT = "https://console.corporatetambola.com";
export const HOME_ORIGIN_DEFAULT = "https://home.corporatetambola.com";
/** Owner rule (20 Nov 2026, audit 22 Nov 2026): every game is for the people on its list, by ID. The server itself refuses "anyone with the link" and makes a game that says nothing a game for its list.
 *  LEGACY_OPEN_GAMES="1" brings the old open behaviour back (it exists for old tests and old callers; it is never set on the live site). */
export const openGamesAllowed = (env: { LEGACY_OPEN_GAMES?: string }) => env.LEGACY_OPEN_GAMES === "1";
export const LIST_ONLY_MSG = "This game is for the people on your list. Each person types their ID, and you say yes or no to anyone who is not on it. Please choose \"list\".";
export const consoleOrigin = (env: { CONSOLE_ORIGIN?: string }) => (env.CONSOLE_ORIGIN || CONSOLE_ORIGIN_DEFAULT).replace(/\/$/, "");
export const homeOrigin = (env: { HOME_ORIGIN?: string }) => (env.HOME_ORIGIN || HOME_ORIGIN_DEFAULT).replace(/\/$/, "");

const refuse = (m: string) => Object.assign(new Error(m), { definite: true });

/** The words the organizer may see when the game cannot take a payment. Soft, no blame, no jargon. */
export const MARK_PAID_WORDS = {
  notYours: "This game does not belong to the person who paid.",
  wrongSize: "The size that was paid for is not the size of this game.",
  closed: "This game was cancelled or did not start, so it cannot take a payment.",
  already: "This game is already paid.",
  unknown: "This game could not be found.",
  off: "Payment through the console is not switched on. Nothing was changed.",
};

/** Payment through the console is allowed ONLY when PAY_VIA_CONSOLE is exactly "1" (fail closed, 1.7.0): unset, empty or anything else means nothing is payable and no paid notice is taken. */
export const consolePayOff = (env: unknown): boolean => (env as { PAY_VIA_CONSOLE?: string }).PAY_VIA_CONSOLE !== "1";

/**
 * Marks ONE game paid because the console says a Moneypenny order for it is paid. The bridge has already checked the signature, the audience (this game), the purpose ("paid"), the
 * age and that the notice was never used before, and it keeps one row per order id, so this runs once per order. Here the game decides from its OWN tables: it exists, it belongs to the
 * account of the person who paid (`sub` is the hash of their e-mail), it is not cancelled, the size paid for is the size of the game, and it is not paid yet. A refusal is `definite`
 * (nothing was changed). The same effects as a payment made here, minus the invoice: the console side (Moneypenny, IT Services) keeps the money record and the invoice.
 */
export async function consoleMarkPaid(env: Env, o: { eid: string; sub: string; item: string; orderRef: string; nowMs: number }): Promise<void> {
  if (consolePayOff(env)) throw refuse(MARK_PAID_WORDS.off);
  const db = env.DB;
  const e = await db.prepare("SELECT id, org, cap, pack, start_round, cancelled_ms, unplayed_ms FROM engagement WHERE id=?").bind(o.eid).first<any>();
  if (!e) throw refuse(MARK_PAID_WORDS.unknown);
  const who = await db.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(o.sub).first<{ org: string }>();
  if (!who || !e.org || who.org !== e.org) throw refuse(MARK_PAID_WORDS.notYours);
  if (e.cancelled_ms || e.unplayed_ms) throw refuse(MARK_PAID_WORDS.closed);
  const pack = packFor(Number(e.cap)), entId = "ent_console_" + o.orderRef;
  // A retry of an order that failed half way (a one-off database error): THIS order's entitlement is written FIRST, so its presence says "this order started the job" and the retry finishes the
  // missing steps instead of answering "already paid". Every step below is safe to repeat.
  const mine = await db.prepare("SELECT id FROM entitlement WHERE id=? AND eid=?").bind(entId, o.eid).first<{ id: string }>();
  if (!mine && Number(e.pack) > 0) throw refuse(MARK_PAID_WORDS.already);
  if (Number(e.pack) === 0 && (!pack || String(pack) !== o.item)) throw refuse(MARK_PAID_WORDS.wrongSize);
  const finalPack = Number(e.pack) > 0 ? Number(e.pack) : pack!;
  await db.prepare("INSERT OR IGNORE INTO entitlement(id,org,pack,payment_id,eid,created_ms) VALUES(?,?,?,?,?,?)").bind(entId, e.org, finalPack, "console:" + o.orderRef, o.eid, o.nowMs).run();
  if (Number(e.pack) === 0) {
    const up = await db.prepare("UPDATE engagement SET pack=? WHERE id=? AND org=? AND pack=0 AND cancelled_ms IS NULL AND unplayed_ms IS NULL").bind(pack, o.eid, e.org).run();
    if ((up.meta?.changes ?? 0) === 0) { if (!mine) await db.prepare("DELETE FROM entitlement WHERE id=?").bind(entId).run(); throw refuse(MARK_PAID_WORDS.already); } // another call won the race: nothing stays from this one
  }
  await db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`pub/${o.eid}`, String(o.nowMs)).run(); // paying also publishes, as a payment made here does
  await db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)").bind(`paidby/${o.eid}`, JSON.stringify({ by: "organizer", ms: o.nowMs, via: "console" })).run();
  if ((1692803367 + (Number(e.start_round) - 1) * 3) * 1000 <= o.nowMs) { // it was held because it was not paid at its start time: the first number now comes 2 minutes after the payment was confirmed
    const restart = Math.floor((o.nowMs / 1000 - 1692803367) / 3) + 2 + LATE_PAY_LEAD_ROUNDS - GRACE_ROUNDS; // the same rule as pay.ts
    await db.prepare("UPDATE engagement SET start_round=? WHERE id=?").bind(restart, o.eid).run();
  }
}

/**
 * The console's read-only "what must be paid" question (`POST /api/console/payable`, bridge contract v1, act "payable"). From this game's own tables: is this game the organizer's own (the account of `sub`),
 * what is its pack size (`item`, never a price), is it already paid. Closed (cancelled or never played) games and demo-size games (up to DEMO_CAP people, free) have no item. Changes nothing.
 */
export async function consolePayable(env: Env, o: { eid: string; sub: string }): Promise<{ owner: boolean; item: string | null; paid: boolean }> {
  const e = await env.DB.prepare("SELECT org, cap, pack, cancelled_ms, unplayed_ms FROM engagement WHERE id=?").bind(o.eid).first<any>();
  const who = await env.DB.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(o.sub).first<{ org: string }>();
  if (!e || !who || !e.org || who.org !== e.org) return { owner: false, item: null, paid: false };
  const paid = Number(e.pack) > 0, closed = !!(e.cancelled_ms || e.unplayed_ms);
  const size = packFor(Number(e.cap));
  return { owner: true, paid, item: consolePayOff(env) ? null : paid ? String(e.pack) : closed || Number(e.cap) <= DEMO_CAP || !size ? null : String(size) };
}

/** The adapter the bridge needs. The money part (`markPaid`, `payInfo`) is this file's; everything else is console-adapter.ts. */
export function consoleAdapter(now: number): Adapter<ConsoleEnv> {
  return {
    game: "bingo", gameName: "Corporate Bingo", gameVersion: String((RELEASES as Array<{ version: string }>)[0]?.version ?? "0.0.0"),
    nowMs: () => now,
    origin: (env) => (env.PUBLIC_ORIGIN || BRAND.defaultOrigin).replace(/\/$/, ""), // what every console assertion must be addressed to (the paid and payinfo routes below still refuse to answer while PUBLIC_ORIGIN is empty)
    pubkeys: (env) => env.CONSOLE_PUBKEYS,
    db: (env) => env.DB as unknown as BridgeD1,
    organizerOf: async (env, h) => { const r = await env.DB.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(h).first<{ org: string }>(); return r ? { org: r.org } : null; },
    createOrganizer: (env, email, eh) => consoleCreateOrganizer(env, email, eh, now),
    mintKey: (env, k) => consoleMintKey(env, now, k),
    revokeKeys: (env, createdBy) => consoleRevokeKeys(env, createdBy),
    authOfKey: (env, key, at): Promise<KeyAuth | null> => consoleAuthOfKey(env, key, at),
    engagement: (env, eid) => consoleEngagement(env, eid, now),
    listGames: (env, a) => consoleListGames(env, now, a),
    billing: (env, a) => consoleBilling(env, now, consolePayOff(env), a),
    invitedCards: async () => [], // participant e-mail invitations come with a later release
    purgePerson: async () => 0,
    live: (env) => consoleLive(env, now),
    capabilities: async () => ({
      sizes: consoleSizes(), freeDemoCap: FREE_DEMO, currencies: ["INR", "USD"],
      features: { roles: true, log: false, upgrade: false, preview: false, trail: false, invited: false }, // the contract has no flag for pause or "from an earlier game": there is no /api/console/control or /api/console/earlier here, and the console decides those buttons from its own list
      limits: { drafts: MAX_DRAFTS }, options: {},
    }),
    sendRoleInvite: async (env, m) => {
      const console_ = consoleOrigin(env), role = m.role === "host" ? "Host" : "Co-host";
      const text = `You have been invited to be a ${role} of the Corporate Bingo game "${m.gameName}".\n\nTo accept: open ${console_} , sign in with THIS e-mail address (a code is sent to it), and press Accept under "Needs your attention".\n\nIf this was not meant for you, ignore this e-mail: nothing happens until you accept.`;
      await sendMail(env as PayEnv, env.DB, m.to, `You are invited as ${role}: ${m.gameName}`, text, now);
    },
    seal: async (env, t) => sealText(env as any, t),
    unseal: async (env, sealed) => (await openText(env as any, sealed)) ?? "",
    markPaid: (env, o) => consoleMarkPaid(env, o),
    payInfo: (env, o) => consolePayable(env, o),
  };
}

/** Only the paid notice (and its browser pre-flight) is handed to the bridge. Anything else under /api/console/ is none of this game's business yet: null = the normal 404. */
export async function consolePaidRoute(req: Request, env: ConsoleEnv, now: number): Promise<Response | null> {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  if (path !== "/api/console/paid" && path !== "/api/console/payable") return null;
  if (req.method !== "POST" && req.method !== "OPTIONS") return null;
  if (env.CONSOLE_PUBKEYS && !env.PUBLIC_ORIGIN) return new Response(JSON.stringify({ ok: false, code: "not_set_up", error: "This game's public address (PUBLIC_ORIGIN) is not set, so it cannot take the console's paid notice yet." }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store" } }); // fails closed AND says why (an empty address would refuse every real notice as "wrong game")
  if (req.method === "POST" && path === "/api/console/paid" && env.CONSOLE_PUBKEYS) await releaseStaleMarking(req.clone(), env, now); // never for a dark route: an unsigned request cannot cause a database write there
  return handleConsole(consoleAdapter(now), req, env);
}

/** Every other /api/console/ address (session, games, billing, hand-off, roles, sign-out, capabilities, live): the bridge answers, or null (the normal 404) while CONSOLE_PUBKEYS is not set. */
export async function consoleBridgeRoute(req: Request, env: ConsoleEnv, now: number, spend?: (n: number) => Promise<boolean>): Promise<Response | null> {
  const path = new URL(req.url).pathname.replace(/\/+$/, ""); // the bridge strips trailing slashes before it matches; so does this, or "/api/console/role/" would skip the limits
  if (req.method === "POST" && path === "/api/console/role" && String(env.CONSOLE_PUBKEYS ?? "") !== "") { // role invitations send an e-mail to a typed address: capped before the bridge sends anything
    let b: any = null; try { b = await req.clone().json(); } catch { /* the bridge answers the bad request */ }
    if (b && b.op === "invite" && typeof b.eid === "string" && typeof b.email === "string") {
      const held = await inviteReserve(env, req, b, now, spend);
      if (held === "busy") return new Response(JSON.stringify({ ok: false, error: "busy", message: "The service is busy. Please try again in a moment." }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": "30" } });
      if (typeof held === "string") return new Response(JSON.stringify({ ok: false, error: TOO_MANY, message: held }), { status: 429, headers: { "content-type": "application/json", "cache-control": "no-store" } });
      let res: Response | null = null;
      try { res = await handleConsole(consoleAdapter(now), req, env); } finally { await held.settle(res !== null && res.status === 200); }
      return res;
    }
  }
  return handleConsole(consoleAdapter(now), req, env);
}

// ---- role invitation limits (1.7.0 audit): every allowance is RESERVED first with one atomic statement (parallel requests cannot all pass), given back if the invitation was not made.
// The counters only go up for an invitation that was made, so a person who is invited, declines and is invited again still uses the allowance.
const TOO_MANY = "too_many"; // the bridge's own error-code style (a code the console shows with the message)
export const INVITE_LIMITS = { activePerRole: 5, perGame: 20, perOrganizerDay: 30, perRecipientDay: 3 } as const;
const shaHex = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
/** the address as the allowance sees it: lower case, no +tag, and for Gmail no dots (aliases of one mailbox are one address). Used for the counter only. */
export function inviteAddress(raw: string): string {
  const k = emailKey(raw); const at = k.lastIndexOf("@"); if (at < 1) return k;
  let u = k.slice(0, at), d = k.slice(at + 1);
  u = u.split("+")[0] as string; if (d === "googlemail.com") d = "gmail.com"; if (d === "gmail.com") u = u.replace(/\./g, "");
  return u + "@" + d;
}
const bump = async (env: ConsoleEnv, k: string, by: 1 | -1): Promise<number> => {
  const v = Number((await env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=CAST(MAX(CAST(v AS INTEGER)+?,0) AS TEXT) RETURNING v").bind(k, by === 1 ? "1" : "0", by).first<{ v: string }>())?.v ?? 0);
  if (v === 0) await env.DB.prepare("DELETE FROM kv WHERE k=? AND v='0'").bind(k).run(); // a counter that is back at zero leaves nothing behind
  return v;
};
const BRIDGE_EMAIL = /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/; // the bridge's own test of an address
const BRIDGE_EID = /^[A-Za-z0-9_-]{4,40}$/;
/** Reserves the allowances for one invitation, or says why not. Nothing is written (no counter, no row) unless the request is one the bridge would act on: a console Organizer key, a game of THAT account, a valid role and address, and a valid step-up proof for this game. Anything else passes through untouched and the bridge gives its own refusal. */
async function inviteReserve(env: ConsoleEnv, req: Request, b: any, now: number, spend?: (n: number) => Promise<boolean>): Promise<string | "busy" | { settle: (made: boolean) => Promise<void> }> {
  const pass = { settle: async () => {} };
  const eid = String(b.eid), role = String(b.role), email = String(b.email);
  const a = await consoleAuthOfKey(env as any, req.headers.get("x-organizer") ?? "", now);
  if (!a || !a.org || a.kind !== "master" || (a.eid && a.eid !== eid)) return pass;
  if (!BRIDGE_EID.test(eid) || (role !== "host" && role !== "cohost") || !BRIDGE_EMAIL.test(emailKey(email))) return pass;
  const eng = await consoleEngagement(env as any, eid, now);
  if (!eng || eng.org !== a.org || eng.ended) return pass;
  const step = req.headers.get("x-console-step") ?? "";
  const keys = parseKeyList(env.CONSOLE_PUBKEYS);
  const v = step ? await verifyAssertion(step, { keys, aud: (env.PUBLIC_ORIGIN || BRAND.defaultOrigin).replace(/\/$/, ""), nowS: Math.floor(now / 1000), act: "stepup" }) : null; // looked at only: the bridge is the one that uses it up
  if (!v || !v.ok || v.payload.eid !== eid || v.payload.sa !== "role-add") return pass;
  const who = await env.DB.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(v.payload.sub).first<{ org: string }>();
  if (!who || who.org !== a.org) return pass;
  if (spend && !(await spend(8))) return "busy"; // the reservation writes are counted in the daily write budget like the game's other writes
  await ensureBridgeSchema(env.DB as unknown as BridgeD1);
  const day = dayOf(now), r = role === "cohost" ? "cohost" : "host", eh = await shaHex("email|" + inviteAddress(email));
  const kg = `rinv/g/${eid}`, ko = `rinv/o/${day}/${a.org}`, kr = `rinv/r/${day}/${eh}`, kp = `rinv/p/${day}/${eid}/${r}`;
  const taken: string[] = [];
  const give = async () => { for (const k of taken) await bump(env, k, -1); };
  const refuse = async (m: string) => { await give(); return m; };
  // live Hosts / Co-hosts plus invitations being made right now (this one included): the pending count is raised BEFORE the rows are counted
  const pending = await bump(env, kp, 1); taken.push(kp);
  const live = Number((await env.DB.prepare("SELECT COUNT(*) c FROM game_role WHERE eid=? AND role=? AND state IN ('invited','accepted')").bind(eid, r).first<{ c: number }>())?.c ?? 0);
  if (live + pending > INVITE_LIMITS.activePerRole) return refuse(`This game already has ${INVITE_LIMITS.activePerRole} ${r === "cohost" ? "Co-hosts" : "Hosts"}. Remove one first.`);
  const used: Array<[string, number, string]> = [[kg, INVITE_LIMITS.perGame, "This game has sent as many invitations as it may. Please write to us if you need more."], [ko, INVITE_LIMITS.perOrganizerDay, "You have sent as many invitations as are allowed today. Please try again tomorrow."], [kr, INVITE_LIMITS.perRecipientDay, "That e-mail address has already been invited as many times as is allowed today."]];
  const counted: string[] = [];
  for (const [k, max, msg] of used) { const v = await bump(env, k, 1); counted.push(k); if (v > max) { for (const c of counted) await bump(env, c, -1); return refuse(msg); } }
  return { settle: async (made) => { if (!made) for (const c of counted) await bump(env, c, -1); await bump(env, kp, -1); } }; // the pending mark always goes; the allowance stays only for an invitation that was made
}

/** The game's Host / Co-host invitations leave with the game's personal data: their keys stop and the rows (which hold a sealed e-mail address) are deleted. */
export async function eraseConsoleRoles(env: Env, eid: string, now: number): Promise<void> {
  const db = env.DB as unknown as BridgeD1; await ensureBridgeSchema(db);
  await endRoles(consoleAdapter(now), env as ConsoleEnv, eid);
  await db.prepare("DELETE FROM game_role WHERE eid=?").bind(eid).run();
  await db.prepare("DELETE FROM console_handoff WHERE eid=?").bind(eid).run();
  await db.prepare("DELETE FROM kv WHERE k=?").bind(`rinv/g/${eid}`).run(); // the game's invitation counter goes with it
}

/**
 * payInfo (audit 22 Nov 2026, finding 2): "what must be paid for this game, and can it be paid at all?", asked BEFORE the console takes any money, so a wrong size is found out before payment and not after.
 * The console's pay-step contract (corporate-console docs/PAY_STEP.md, bridge v1) has no such call, so this is THIS GAME's own read-only answer, built so the console can adopt it:
 *   POST /api/console/payinfo  { assertion, eid }  ->  { ok, eid, name, startMs, cap, paid, payable, item, reason }
 * `assertion` is a signed console assertion for this game's address (the same checks as the paid notice: signature, audience, 60 seconds, one use). The bridge's closed list of purposes has no "payinfo",
 * so the purpose "games" is used (it is the read-only "show this person's games" purpose); the bridge file is not edited here. `item` is the pack size the console must charge for (the same string
 * `markPaid` later checks); no price is given: every number of money is Moneypenny's. Only the owner of the game gets an answer; anybody else gets the same "not found" as for a game that is not there.
 * Dark without CONSOLE_PUBKEYS (the normal 404), like the paid notice. It changes nothing in the game.
 */
export async function consolePayInfoRoute(req: Request, env: ConsoleEnv, now: number): Promise<Response | null> {
  if (new URL(req.url).pathname.replace(/\/+$/, "") !== "/api/console/payinfo") return null;
  if (req.method !== "POST" && req.method !== "OPTIONS") return null;
  const keys = parseKeyList(env.CONSOLE_PUBKEYS);
  if (!keys.length) return null; // dark
  const H = { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" };
  const out = (status: number, o: Record<string, unknown>) => new Response(JSON.stringify(o), { status, headers: H });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  if (!env.PUBLIC_ORIGIN) return out(503, { ok: false, code: "not_set_up", error: "This game's public address (PUBLIC_ORIGIN) is not set, so it cannot answer the console yet." });
  const netKey = ipGroup(req.headers.get("cf-connecting-ip")); // one network is one key (an IPv6 /64 counts as one, see ipkey.ts)
  if (payInfoOver(netKey, now)) return new Response(JSON.stringify({ ok: false, code: "rate_limited", message: "Too many requests that could not be checked. Please wait a minute." }), { status: 429, headers: { ...H, "retry-after": "60" } });
  const body: any = await readJsonLimited(req, PAYINFO_BODY_MAX); // a real request is a few hundred bytes (one assertion and one game id): a big body is refused before it is parsed
  if (body === TOO_BIG) { payInfoMiss(netKey, now); return out(413, { ok: false, code: "too_big", message: "The request is too large." }); }
  if (!body || typeof body.assertion !== "string" || typeof body.eid !== "string" || !/^[A-Za-z0-9_-]{3,40}$/.test(body.eid)) { payInfoMiss(netKey, now); return out(400, { ok: false, code: "invalid", message: "The request is not complete." }); }
  const db = env.DB as unknown as BridgeD1; await ensureBridgeSchema(db);
  const nowS = Math.floor(now / 1000), v = await verifyAssertion(body.assertion, { keys, aud: env.PUBLIC_ORIGIN.replace(/\/$/, ""), nowS, act: "games" });
  if (!v.ok) { payInfoMiss(netKey, now); return out(401, { ok: false, code: v.error, message: "This sign-in could not be checked. Please sign in again." }); }
  const used = await db.prepare("INSERT OR IGNORE INTO console_jti(jti, exp_s) VALUES(?,?)").bind(v.payload.jti, v.payload.exp).run();
  if (used.meta.changes !== 1) { payInfoMiss(netKey, now); return out(401, { ok: false, code: "replayed", message: "This sign-in was already used. Please try again." }); }
  const e = await env.DB.prepare("SELECT id, org, cap, pack, start_round, config, cancelled_ms, unplayed_ms FROM engagement WHERE id=?").bind(body.eid).first<any>();
  const who = await env.DB.prepare("SELECT org FROM organizer_email WHERE email_hash=?").bind(v.payload.sub).first<{ org: string }>();
  if (!e || !who || !e.org || who.org !== e.org) return out(404, { ok: false, code: "not_found", message: "That game could not be found." });
  const pack = packFor(Number(e.cap)), paid = Number(e.pack) > 0, closed = !!(e.cancelled_ms || e.unplayed_ms);
  const off = consolePayOff(env), reason = off ? "payment_off" : closed ? "closed" : paid ? "already_paid" : !pack ? "too_big" : null; // too_big: more people than the biggest pack; it needs a custom arrangement, not a console payment
  let name = body.eid; try { name = JSON.parse(e.config || "{}").name || name; } catch { /* keep the id */ }
  return out(200, { ok: true, eid: body.eid, name, startMs: (1692803367 + (Number(e.start_round) - 1) * 3) * 1000, cap: Number(e.cap), paid, payable: reason === null, item: !off && pack ? String(pack) : null, reason });
}

/** payInfo: the biggest body the route reads (bytes). The assertion plus the game id are a few hundred bytes. */
export const PAYINFO_BODY_MAX = 4096;
/** payInfo: how many requests that could not be checked (no valid signature, bad body, a repeat) one network may send in a minute before it is told to wait. */
export const PAYINFO_MISSES_PER_MINUTE = 20;
const TOO_BIG = Symbol("too-big");
/** Reads a JSON object from the request but never more than `max` bytes: it stops reading at the limit instead of loading the whole body. Null = not JSON (or not an object). */
async function readJsonLimited(req: Request, max: number): Promise<any | null | typeof TOO_BIG> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return TOO_BIG;
  let text = "";
  if (req.body) {
    const reader = req.body.getReader(), dec = new TextDecoder(); let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.byteLength;
      if (got > max) { try { await reader.cancel(); } catch { /* already closed */ } return TOO_BIG; }
      text += dec.decode(value, { stream: true });
    }
    text += dec.decode();
  }
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}
/** A small count per Worker instance (no database write, so a flood of bad calls cannot burn the game's daily write budget): bad requests per network per minute. */
const payInfoMisses = new Map<string, { w: number; n: number }>();
export const resetPayInfoMisses = () => payInfoMisses.clear();
const payInfoOver = (k: string, now: number): boolean => { const r = payInfoMisses.get(k); return !!r && r.w === Math.floor(now / 60_000) && r.n >= PAYINFO_MISSES_PER_MINUTE; };
function payInfoMiss(k: string, now: number): void {
  const w = Math.floor(now / 60_000), r = payInfoMisses.get(k);
  if (payInfoMisses.size > 5000) payInfoMisses.clear();
  if (!r || r.w !== w) payInfoMisses.set(k, { w, n: 1 }); else r.n++;
}

/** How long an order may sit in the bridge's "marking" state before it is treated as stuck. A live call finishes in well under a second. */
export const MARKING_STUCK_MS = 30_000;
/**
 * The bridge (copied, not edited) leaves an order row in "marking" when `markPaid` fails with a one-off error, and then answers every retry of that order id with 409 "in progress", for ever.
 * Here, before the bridge runs, a row that has been "marking" for over 30 seconds is cleared. The retry then goes through the bridge's full checks again (signature, audience, purpose, age, one use)
 * and runs `markPaid` again, which is safe to repeat (see `consoleMarkPaid`). A row that is "paid" is never touched, so once per order id still holds. Nothing here trusts the request: it only
 * removes a stale marker that the bridge would put back.
 */
export async function releaseStaleMarking(req: Request, env: ConsoleEnv, now: number): Promise<void> {
  try {
    const body: any = await req.json();
    const ref = body && typeof body.orderRef === "string" && /^[A-Za-z0-9_-]{4,100}$/.test(body.orderRef) ? body.orderRef : "";
    if (!ref) return;
    await env.DB.prepare("DELETE FROM console_paid WHERE order_ref=? AND state='marking' AND at_ms<?").bind(ref, now - MARKING_STUCK_MS).run();
  } catch { /* not JSON, or the table is not there: the bridge answers as it always did */ }
}

/** The old pay routes of THIS game, besides the ones the bridge already knows (its LEGACY_PAY_ROUTES). Razorpay's webhook is NOT here on purpose. */
export const BINGO_PAY_ROUTES: RegExp[] = [/^\/api\/(checkout|proforma)$/, /^\/api\/payments\/(test|paytest|verify)(\/|$)/, /^\/api\/paylink\//, /^\/api\/z\/[^/]+\/(paylink|credit|apply-credit|pay-with-credit)(\/|$)/, /^\/api\/org\/credit(\/|$)/];

/** With PAY_VIA_CONSOLE=1 a request for an old pay page or route is turned away. A page gets the bridge's redirect to the console; a program gets a short refusal it can show. Null = not a pay route (or the flag is off). */
export function legacyPayGate(req: Request, env: ConsoleEnv): Response | null {
  const r = legacyPayRedirect(req, { flag: env.PAY_VIA_CONSOLE, consoleOrigin: consoleOrigin(env), extra: BINGO_PAY_ROUTES });
  if (!r) return null;
  const u = new URL(req.url), e = u.searchParams.get("e") || (u.pathname.match(/^\/api\/z\/([^/]+)\//) || [])[1] || "";
  const to = consoleOrigin(env) + "/" + (/^[A-Za-z0-9_-]{1,64}$/.test(e) ? "?game=bingo&eid=" + encodeURIComponent(e) : ""); // a page sends the person to THEIR game's payment in the console, not to the console's front door
  if (!u.pathname.startsWith("/api/")) return new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
  return new Response(JSON.stringify({ error: "Payment is made in your console now. Please open your console and press Pay.", code: "pay-in-console", console: to }), { status: 410, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

/** The pages (and routes) where this game used to have its own sign-in. With LOGIN_VIA_CONSOLE=1 they send the person to the one sign-in (home) and the console. */
export const LOGIN_PAGES = /^\/signin(\.html)?$/;
export const LOGIN_API = /^\/api\/(start|auth\/(email|verify|google|link))$/;
export function loginGate(req: Request, env: ConsoleEnv): Response | null {
  if (env.LOGIN_VIA_CONSOLE !== "1") return null;
  const path = new URL(req.url).pathname.replace(/\/+$/, "") || "/";
  if (LOGIN_PAGES.test(path)) return new Response(null, { status: 302, headers: { location: homeOrigin(env) + "/", "cache-control": "no-store" } });
  if (LOGIN_API.test(path)) return new Response(JSON.stringify({ error: "Please sign in at home.corporatetambola.com. Your console is at console.corporatetambola.com.", code: "login-at-home", home: homeOrigin(env) + "/", console: consoleOrigin(env) + "/" }), { status: 409, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  return null;
}
