// THE BRIDGE: the one piece of code every game shares to talk to the master console. Written once here, copied byte for byte into each game (tools/vendor-bridge.mjs).
// It never reads a game's tables itself: everything game-specific goes through the Adapter that each game writes (a thin file next to its worker).
// Rules that cannot be bent:
//  * DARK: with no CONSOLE_PUBKEYS every /api/console/* request is handed back (null) to the game, which answers its normal 404.
//  * The console only proves WHO the person is. The game decides the role from its own tables (organizer account, game_role). The 'hint' in an assertion is ignored.
//  * Every assertion is for this game's address, for the right purpose, short-lived, and used once.
import type { D1 } from "./d1";
import { normEmail } from "./email";
import { parseKeyList, verifyAssertion, type Act, type Payload } from "./assertion";
import { ensureBridgeSchema } from "./schema";

export const BRIDGE_VERSION = 1; // the contract number (contract/VERSION)
export const BRIDGE_SCHEMA_NUMBER = 3; // the build of the bridge itself; the Versions page warns when a game is behind. 3 = D-23 (23 Dec 2026): invitation allowances (table console_invite_count), hand-off checks, pay flag gate, eraseRoles. WO-08b (24 Dec 2026) changes inside build 3, which no game has taken yet: a failed invitation is taken back completely; invitation addresses are plain ASCII with one trailing dot dropped
export const KEY_LIFE_MS = 2 * 3600_000;
export const HANDOFF_KEY_MS = 16 * 3600_000;
export const HANDOFF_LINK_MS = 60_000;
/** the address word a hand-off carries when it is for "Start a new game": no game exists yet, and the key made for it belongs to no single game */
export const NEW_EID = "_new_";

export type GameId = "tambola" | "bingo" | "tictactoe" | "snakesladders" | "luckbychance" | "luckydraw";
export type KeyKind = "master" | "host" | "cohost";
export interface KeyAuth { org: string | null; kind: string; eid: string | null; createdBy?: string | null }
export interface RoleRow { roleId: string; eid: string; role: "host" | "cohost"; state: "invited" | "accepted" | "ended"; invitedBy: string | null }

/** how long a "being saved" mark blocks another try (milliseconds) */
export const MARK_LEASE_MS = 30_000;
export interface Adapter<Env = any> {
  game: GameId;
  gameName: string;
  gameVersion: string;
  nowMs(): number;
  origin(env: Env): string; // this game's own address: what 'aud' must be
  pubkeys(env: Env): string | undefined; // CONSOLE_PUBKEYS
  db(env: Env): D1;
  // identity, from the game's own tables
  organizerOf(env: Env, emailHash: string): Promise<{ org: string } | null>;
  createOrganizer(env: Env, email: string, emailHash: string): Promise<{ org: string }>;
  mintKey(env: Env, o: { kind: KeyKind; org: string; eid: string | null; expiresMs: number; createdBy: string }): Promise<string>; // always label 'console'
  revokeKeys(env: Env, createdBy: string): Promise<void>;
  authOfKey(env: Env, key: string, nowMs: number): Promise<KeyAuth | null>; // the game's existing key check
  engagement(env: Env, eid: string): Promise<{ org: string; name: string; ended: boolean } | null>;
  // lists
  listGames(env: Env, a: { org: string | null; roles: RoleRow[]; cursor: string | null; limit: number }): Promise<{ games: any[]; next: string | null }>;
  billing(env: Env, a: { org: string | null; roles: RoleRow[]; cursor: string | null; fromMs: number | null; toMs: number | null }): Promise<{ rows: any[]; credit: any | null; next: string | null }>;
  invitedCards(env: Env, emailHash: string): Promise<any[]>;
  purgePerson(env: Env, emailHash: string): Promise<number>;
  live(env: Env): Promise<{ playing: number; startingWithin60: number; tournamentsRunning?: number; story?: string; counts?: { joined?: number; waiting?: number; done?: number; total?: number } }>;
  capabilities(env: Env): Promise<{ sizes: any[]; freeDemoCap: number; currencies: string[]; features: Record<string, boolean>; limits: { drafts: number }; options?: Record<string, unknown> }>;
  // mail and sealing
  /** WO-08b: seal() and sendRoleInvite() may throw (a mail outage, a missing key): the bridge then takes the whole invitation back (role row removed, all allowances given back) and answers 503 "unavailable"; nothing of the thrown error is passed on. */
  // RULE (WO-08b audit M2): sendRoleInvite must throw ONLY when the mail was NOT handed to the mail provider; after a successful hand-over it must not throw (catch a late time-out or a failed log write inside the game). The bridge's give-back after a throw (op invite in handleConsole) is safe only under this rule. WO-29, WO-31 and WO-32 must check each game's function against it.
  sendRoleInvite(env: Env, o: { to: string; eid: string; role: "host" | "cohost"; gameName: string }): Promise<void>;
  seal(env: Env, text: string): Promise<string>;
  unseal(env: Env, sealed: string): Promise<string>;
  /** The console says a Moneypenny order for this game is paid (act 'paid'). The game checks, from its own tables, that the game exists, belongs to the organizer `sub`, is unpaid (or already paid by this order) and that `item` is its size; it then marks the game PAID and answers. To refuse it throws an Error with `definite = true` (nothing was changed). Without this method the route answers 404. */
  /** Read-only: is this game the organizer's own (the account of `sub`, as ORGANIZER, not a host), what size is it, is it already paid. The console asks this before any pay step. */
  payInfo?(env: Env, o: { eid: string; sub: string }): Promise<{ owner: boolean; item: string | null; paid: boolean }>;
  markPaid?(env: Env, o: { eid: string; sub: string; item: string; orderRef: string; nowMs: number }): Promise<void>;
  previewUrl?(env: Env, o: { eid: string; nowMs: number }): Promise<{ url: string; expiresMs: number } | null>;
  /** D-23: the game's own pay switch (its PAY_VIA_CONSOLE value, as text). /api/console/payable and /api/console/paid answer only when it is exactly "1"; a game without this method, or with any other value, gets the ordinary 404 (closed unless switched on). */
  payFlag?(env: Env): string | undefined;
  /** D-23: optional per-game override of the role-invitation allowances (INVITE_LIMITS). Only whole numbers from 1 to 1000 are taken; anything else keeps the default. */
  inviteLimits?(env: Env): Partial<InviteLimits> | undefined;
}

/** D-23 (owner answer A, 23 Dec 2026): a role invitation sends an e-mail to an address someone typed, so every invitation uses up allowances.
 *  The numbers are a DRAFT waiting for the owner's words (NEEDS-OWNER-WORDS): they are the ones the Bingo 1.7.0 audit rounds used. A game may set its own with Adapter.inviteLimits.
 *  activePerRole: Hosts (or Co-hosts) invited or accepted on one game at the same time. perGame: invitations one game may ever send.
 *  perOrganizerDay: invitations one organizer account may send per day (UTC). perRecipientDay: invitations one mailbox may receive per day (UTC), aliases counted as one mailbox. */
export interface InviteLimits { activePerRole: number; perGame: number; perOrganizerDay: number; perRecipientDay: number }
export const INVITE_LIMITS: Readonly<InviteLimits> = Object.freeze({ activePerRole: 5, perGame: 20, perOrganizerDay: 30, perRecipientDay: 3 });
const limitsOf = (o: Partial<InviteLimits> | undefined): InviteLimits => {
  const out: InviteLimits = { ...INVITE_LIMITS };
  for (const k of Object.keys(out) as (keyof InviteLimits)[]) { const v = o?.[k]; if (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 1000) out[k] = v as number; } // a bad value never opens the gate wider than a real number
  return out;
};
/** WO-08b (audit M2 of PR 40): the ONE form an invitation address may take. The address is read the way every address in the console is read (normEmail: full-width look-alikes become plain, spaces go, lower case),
 *  then exactly ONE trailing dot of the domain is dropped ("demo1@demo-test.invalid." is the same mailbox as "demo1@demo-test.invalid"), then it must be plain printable ASCII and nothing else:
 *  the name part holds letters, digits and . _ % + - (1 to 64 characters); the domain holds letters, digits and hyphens in parts split by single dots (no empty part, no part that starts or ends with a hyphen, a last part of at least 2 characters).
 *  Anything else (a hidden or direction character, a soft hyphen, a variation selector, a tag or filler character, a control character, a letter of another script, a second dot at the end) answers null: the mail would go to an address that only LOOKS like the one shown,
 *  and it would count as a different address with its own allowance and its own duplicate check. The answer is the one form that is counted, hashed, compared, sealed and mailed. */
const INVITE_NAME_RE = /^[a-z0-9._%+-]{1,64}$/;
const INVITE_DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/;
export function inviteAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = normEmail(raw);
  const at = e.indexOf("@");
  if (e.length > 400 || at < 1 || at !== e.lastIndexOf("@")) return null;
  const name = e.slice(0, at);
  let domain = e.slice(at + 1);
  if (domain.endsWith(".")) domain = domain.slice(0, -1); // exactly one: a second dot is left in place and refused below
  if (domain.length > 255 || !INVITE_NAME_RE.test(name) || !INVITE_DOMAIN_RE.test(domain)) return null;
  return name + "@" + domain;
}
/** The mailbox as the per-recipient allowance sees it: no +tag, and for Gmail no dots and googlemail = gmail, so the aliases of one mailbox share one allowance. Used for the counter only; the invitation itself goes to the address in its one form (inviteAddress).
 *  WO-08b: one trailing dot of the domain is dropped here too, so a dotted domain can never switch the Gmail rule off. */
export function inviteMailbox(email: string): string {
  const k = normEmail(email); const at = k.lastIndexOf("@"); if (at < 1) return k;
  let u = k.slice(0, at), d = k.slice(at + 1);
  if (d.endsWith(".")) d = d.slice(0, -1);
  u = u.split("+")[0] as string;
  if (d === "googlemail.com") d = "gmail.com";
  if (d === "gmail.com") u = u.replace(/\./g, "");
  return u + "@" + d;
}
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const CORS: Record<string, string> = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, x-organizer, x-console-step", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-max-age": "86400" };
const H = { "content-type": "application/json", "cache-control": "no-store", ...CORS };
const ok = (body: Record<string, unknown>) => new Response(JSON.stringify({ ok: true, ...body }), { status: 200, headers: H });
const err = (status: number, error: string, message: string, extra: Record<string, string> = {}) => new Response(JSON.stringify({ ok: false, error, message, ...extra }), { status, headers: H });
const ASSERT_MSG: Record<string, [number, string, string]> = {
  bad_assertion: [401, "bad_assertion", "This sign-in could not be checked. Please sign in again."],
  expired: [401, "expired", "This sign-in has run out. Please try again."],
  wrong_audience: [401, "wrong_audience", "This sign-in was made for another game."],
  unknown_kid: [401, "unknown_kid", "This sign-in was made with a key this game does not know."],
  wrong_act: [401, "wrong_act", "This sign-in is for something else."],
};
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const randHex = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256hex = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/;
const EID_RE = /^[A-Za-z0-9_-]{4,40}$/;
const emailHashOf = (email: string) => sha256hex("email|" + normEmail(email));

/** 'a***@acme.com' - enough for the organizer to recognise the person, not the address */
export const emailHint = (email: string) => { const [u, d] = email.split("@"); return (u?.[0] ?? "?") + "***@" + (d ?? ""); };

/** the rule every game applies in can()/mayPay()/history: a key tied to one game is good for that game only */
export const keyFitsGame = (a: { eid?: string | null }, eid: string | null | undefined) => a.eid == null || (eid != null && a.eid === eid);
/** account-wide routes (history, team, keys, credit list ...) are not for a key that is tied to one game */
export const keyIsAccountWide = (a: { eid?: string | null }) => a.eid == null;

/** returns the answer, or null when the request is none of the bridge's business (including when the bridge is dark) */
export async function handleConsole<Env>(ad: Adapter<Env>, req: Request, env: Env): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  if (!path.startsWith("/api/console/")) return null;
  const keys = parseKeyList(ad.pubkeys(env));
  if (!keys.length) return null; // DARK
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const db = ad.db(env), nowMs = ad.nowMs(), nowS = Math.floor(nowMs / 1000), aud = ad.origin(env);
  await ensureBridgeSchema(db);
  const body = req.method === "POST" ? await req.json().catch(() => null) : null;

  /** verify an assertion, check its purpose and use it up */
  const assertion = async (token: unknown, act: Act, eid?: string): Promise<{ pl: Payload } | { res: Response }> => {
    const v = await verifyAssertion(token, { keys, aud, nowS, act });
    if (!v.ok) { const m = ASSERT_MSG[v.error] as [number, string, string]; return { res: err(m[0], m[1], m[2]) }; }
    if (eid !== undefined && v.payload.eid !== eid) return { res: err(401, "wrong_act", "This sign-in is for another game.") };
    const used = await db.prepare("INSERT OR IGNORE INTO console_jti(jti, exp_s) VALUES(?,?)").bind(v.payload.jti, v.payload.exp).run();
    if (used.meta.changes !== 1) return { res: err(401, "replayed", "This sign-in was already used. Please try again.") };
    await db.prepare("DELETE FROM console_jti WHERE exp_s<?").bind(nowS - 3600).run(); // keep the table small
    return { pl: v.payload };
  };
  const keyOf = async () => { const k = req.headers.get("x-organizer"); return k ? ad.authOfKey(env, k, nowMs) : null; };
  const rolesOf = async (sub: string): Promise<RoleRow[]> => (await db.prepare("SELECT role_id, eid, role, state, invited_by FROM game_role WHERE email_hash=? ORDER BY invited_ms").bind(sub).all<any>()).results.map((r) => ({ roleId: r.role_id, eid: r.eid, role: r.role, state: r.state, invitedBy: r.invited_by }));
  /** may this key act on this game? Organizer of the owning account, or a key tied to exactly this game */
  const mayUse = async (a: KeyAuth | null, eid: string) => {
    if (!a || !a.org || !["master", "host", "cohost"].includes(a.kind)) return null; // never the owner's platform key, never an AI key
    const e = await ad.engagement(env, eid);
    if (!e || e.org !== a.org) return null;
    return keyFitsGame(a, eid) ? e : null;
  };
  const step = async (sa: string, eid: string): Promise<{ pl: Payload } | { res: Response }> => {
    const h = req.headers.get("x-console-step");
    if (!h) return { res: err(403, "step_up_required", "Please confirm with your sign-in once more.") };
    const r = await assertion(h, "stepup", eid);
    if ("res" in r) return r;
    if (r.pl.sa !== sa) return { res: err(403, "step_up_required", "That confirmation is for a different action.") };
    return r;
  };

  if (req.method === "GET" && path === "/api/console/capabilities") {
    const c = await ad.capabilities(env);
    return ok({ bridge: BRIDGE_VERSION, schema: BRIDGE_SCHEMA_NUMBER, game: ad.game, gameName: ad.gameName, gameVersion: ad.gameVersion, origin: aud, kids: keys.map((k) => k.kid), ...c });
  }
  if (req.method === "GET" && path === "/api/console/live") return ok({ game: ad.game, ...(await ad.live(env)) });

  if (req.method === "POST" && path === "/api/console/session") {
    if (!body || typeof body.assertion !== "string") return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, "session"); if ("res" in r) return r.res;
    const sub = r.pl.sub;
    let acct = await ad.organizerOf(env, sub), created = false;
    if (!acct && body.create === true && r.pl.em && (await emailHashOf(r.pl.em)) === sub && EMAIL_RE.test(r.pl.em)) { acct = await ad.createOrganizer(env, r.pl.em, sub); created = true; } // the mailbox was proven by the console just now
    const organizer = acct ? { key: await ad.mintKey(env, { kind: "master", org: acct.org, eid: null, expiresMs: nowMs + KEY_LIFE_MS, createdBy: "c:" + sub }), expiresMs: nowMs + KEY_LIFE_MS, label: "console" as const } : null;
    const scoped = [];
    for (const rr of await rolesOf(sub)) {
      if (rr.state !== "accepted") continue;
      const e = await ad.engagement(env, rr.eid);
      if (!e || e.ended) continue;
      scoped.push({ eid: rr.eid, role: rr.role, key: await ad.mintKey(env, { kind: rr.role, org: e.org, eid: rr.eid, expiresMs: nowMs + KEY_LIFE_MS, createdBy: "r:" + rr.roleId }), expiresMs: nowMs + KEY_LIFE_MS });
    }
    return ok({ created, organizer, scoped });
  }

  if (req.method === "POST" && (path === "/api/console/games" || path === "/api/console/billing")) {
    const act: Act = path.endsWith("games") ? "games" : "billing";
    if (!body || typeof body.assertion !== "string") return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, act); if ("res" in r) return r.res;
    const acct = await ad.organizerOf(env, r.pl.sub), roles = await rolesOf(r.pl.sub);
    const cursor = typeof body.cursor === "string" ? body.cursor : null;
    if (act === "games") { const out = await ad.listGames(env, { org: acct?.org ?? null, roles, cursor, limit: Math.min(Math.max(Number(body.limit) || 50, 1), 100) }); return ok({ games: out.games, next: out.next }); }
    const out = await ad.billing(env, { org: acct?.org ?? null, roles, cursor, fromMs: Number.isFinite(body.fromMs) ? body.fromMs : null, toMs: Number.isFinite(body.toMs) ? body.toMs : null });
    return ok({ rows: out.rows, credit: out.credit, next: out.next });
  }

  if (req.method === "POST" && path === "/api/console/invited") {
    if (!body || typeof body.assertion !== "string") return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, "invited"); if ("res" in r) return r.res;
    return ok({ cards: await ad.invitedCards(env, r.pl.sub) });
  }

  if (req.method === "POST" && path === "/api/console/purge-email") {
    if (!body || typeof body.assertion !== "string") return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, "purge"); if ("res" in r) return r.res;
    let n = await ad.purgePerson(env, r.pl.sub);
    for (const rr of await rolesOf(r.pl.sub)) await revoke(ad, env, "r:" + rr.roleId);
    await revoke(ad, env, "c:" + r.pl.sub); // and every key the console made for this person
    const rolesErased = (await db.prepare("DELETE FROM game_role WHERE email_hash=?").bind(r.pl.sub).run()).meta.changes;
    return ok({ removed: n + rolesErased, rolesErased });
  }

  if (req.method === "POST" && path === "/api/console/role") {
    if (!body || typeof body.op !== "string" || typeof body.eid !== "string" || !EID_RE.test(body.eid)) return err(400, "invalid", "The request is not complete.");
    const eid: string = body.eid;
    if (body.op === "accept" || body.op === "decline") {
      const r = await assertion(body.assertion, "role", eid); if ("res" in r) return r.res;
      const row = await db.prepare("SELECT role_id, role, email_hash, state FROM game_role WHERE role_id=? AND eid=?").bind(String(body.roleId), eid).first<any>();
      if (!row) return err(404, "not_found", "That invitation does not exist any more.");
      if (row.email_hash !== r.pl.sub) return err(403, "not_yours", "This invitation was sent to a different e-mail address.");
      const e = await ad.engagement(env, eid);
      if (!e || e.ended) return err(409, "too_late", "That game is over.");
      if (body.op === "decline") { await db.prepare("DELETE FROM game_role WHERE role_id=?").bind(row.role_id).run(); return ok({}); }
      await db.prepare("UPDATE game_role SET state='accepted', accepted_ms=? WHERE role_id=? AND state='invited'").bind(nowMs, row.role_id).run();
      const key = await ad.mintKey(env, { kind: row.role, org: e.org, eid, expiresMs: nowMs + KEY_LIFE_MS, createdBy: "r:" + row.role_id });
      return ok({ scoped: { eid, role: row.role, key, expiresMs: nowMs + KEY_LIFE_MS } });
    }
    const a = await keyOf(); const e = await mayUse(a, eid);
    if (!e || !a || a.kind !== "master") return err(403, "forbidden", "Only the Organizer can change who helps with this game.");
    if (body.op === "list") {
      const rows = (await db.prepare("SELECT role_id, role, state, email_sealed FROM game_role WHERE eid=? AND state IN ('invited','accepted') ORDER BY invited_ms").bind(eid).all<any>()).results;
      return ok({ roles: await Promise.all(rows.map(async (x) => ({ roleId: x.role_id, role: x.role, state: x.state, emailHint: x.email_sealed ? emailHint(await ad.unseal(env, x.email_sealed)) : "***" }))) });
    }
    if (body.op === "invite") {
      const s = await step("role-add", eid); if ("res" in s) return s.res;
      const who = await ad.organizerOf(env, s.pl.sub);
      if (!who || who.org !== a.org) return err(403, "forbidden", "That confirmation belongs to someone else.");
      const email = typeof body.email === "string" ? inviteAddress(body.email) : null; // D-23 / WO-08b: plain printable ASCII only, one trailing dot of the domain dropped (see inviteAddress); a hidden character would make a second "different" address for the same mailbox
      if (!["host", "cohost"].includes(body.role) || !email) return err(400, "invalid", "Please give a role and a valid e-mail address.");
      if (e.ended) return err(409, "too_late", "That game is over.");
      const eh = await emailHashOf(email);
      if (await db.prepare("SELECT 1 x FROM game_role WHERE eid=? AND email_hash=? AND state IN ('invited','accepted')").bind(eid, eh).first()) return err(409, "conflict", "That person is already on this game.");
      // D-23 allowances. They are taken only HERE: after the Organizer key, the game of that account, the step-up proof (now used up), the role and the address were all checked,
      // so a stranger's or a broken request can never use up or lock out someone else's allowance. Each one is taken with one atomic statement, so requests sent at the same moment cannot all pass.
      const L = limitsOf(ad.inviteLimits?.(env)), day = dayOf(nowMs), role: "host" | "cohost" = body.role;
      await db.prepare("DELETE FROM console_invite_count WHERE day IS NOT NULL AND day<?").bind(day).run(); // yesterday's daily counters are no longer needed
      const taken: string[] = [];
      /** gives every allowance taken so far back, once: a key is taken off the list before it is given back, so a second call never gives one back twice. It never throws: an allowance that cannot be given back stays used (the safe side). */
      const giveBack = async () => { while (taken.length) { const k = taken.pop() as string; try { await bumpInvite(db, k, null, -1); } catch { /* stays used */ } } };
      let madeRole: string | null = null; // the role row of THIS invitation, named just before it is written
      /** WO-08b (audit M1 of PR 40): any failure after the allowances were taken (the game's seal or its mail throws) takes this invitation back completely: its role row goes (so a retry for the same address is possible), then all allowances.
       *  If the role row cannot be removed it stays and so do the allowances (the row is an invitation that exists); it never throws. */
      const undoInvite = async () => {
        if (madeRole) { try { await db.prepare("DELETE FROM game_role WHERE role_id=? AND eid=? AND state='invited'").bind(madeRole, eid).run(); } catch { return; } }
        await giveBack();
      };
      try {
        const allowances: Array<[string, string | null, number, string]> = [
          ["g/" + eid, null, L.perGame, "This game has sent as many invitations as it may."],
          ["o/" + day + "/" + a.org, day, L.perOrganizerDay, "You have sent as many invitations as are allowed today. Please try again tomorrow."],
          ["r/" + day + "/" + (await sha256hex("email|" + inviteMailbox(email))), day, L.perRecipientDay, "That e-mail address has been invited as many times as are allowed today. Please try again tomorrow."],
        ];
        for (const [k, d, max, msg] of allowances) {
          const n = await bumpInvite(db, k, d, 1); taken.push(k);
          if (n > max) { await giveBack(); return err(429, "rate_limited", msg); }
        }
        const roleId = randHex(5), sealed = await ad.seal(env, email);
        madeRole = roleId; // from here on a failure removes the row too (a delete of a row that was never written does nothing)
        // one statement: no second live row for the same person, and no more live Hosts (or Co-hosts) than allowed, even when two invitations arrive together
        const ins = await db.prepare("INSERT INTO game_role(role_id,eid,role,email_hash,email_sealed,state,invited_ms,invited_by) SELECT ?,?,?,?,?,'invited',?,? WHERE NOT EXISTS (SELECT 1 FROM game_role WHERE eid=? AND email_hash=? AND state IN ('invited','accepted')) AND (SELECT COUNT(*) FROM game_role WHERE eid=? AND role=? AND state IN ('invited','accepted'))<?")
          .bind(roleId, eid, role, eh, sealed, nowMs, a.org, eid, eh, eid, role, L.activePerRole).run();
        if (ins.meta.changes !== 1) {
          await giveBack();
          if (await db.prepare("SELECT 1 x FROM game_role WHERE eid=? AND email_hash=? AND state IN ('invited','accepted')").bind(eid, eh).first()) return err(409, "conflict", "That person is already on this game.");
          return err(429, "rate_limited", `This game already has ${L.activePerRole} ${role === "cohost" ? "Co-hosts" : "Hosts"}. Remove one first.`);
        }
        // RULE (WO-08b audit M2): a throw from sendRoleInvite is read as "no mail left", so the catch below removes the row and gives all three allowances back. The game's function must therefore never throw after the mail was handed to the provider (see the Adapter comment and docs/CONTRACT_V1.md 8(e)).
        await ad.sendRoleInvite(env, { to: email, eid, role: body.role, gameName: e.name }); // goes ONLY to the address in its one form
        return ok({ roleId });
      } catch {
        await undoInvite(); // the answer carries nothing of the game's own error (no stack, no detail, no secret)
        return err(503, "unavailable", "The invitation could not be sent just now, and it did not count against your limits. Please try again in a moment.");
      }
    }
    if (body.op === "remove") {
      const s = await step("role-remove", eid); if ("res" in s) return s.res;
      const who = await ad.organizerOf(env, s.pl.sub);
      if (!who || who.org !== a.org) return err(403, "forbidden", "That confirmation belongs to someone else.");
      const gone = await db.prepare("DELETE FROM game_role WHERE role_id=? AND eid=?").bind(String(body.roleId), eid).run();
      if (gone.meta.changes !== 1) return err(404, "not_found", "That person is not on this game.");
      await revoke(ad, env, "r:" + String(body.roleId)); // their key stops working at the very next request
      return ok({});
    }
    return err(400, "invalid", "That action is not known.");
  }

  if (req.method === "POST" && path === "/api/console/handoff") {
    const isNew = !!body && body.target === "new"; // "Start a new game": no game exists yet, so no eid; only the Organizer may ask
    if (!body || !(isNew ? body.eid === undefined : typeof body.eid === "string" && EID_RE.test(body.eid) && body.eid !== NEW_EID) || !["organizer", "host", "big", "tournament", "pay", "publish", "new"].includes(body.target) || (body.free !== undefined && !(isNew && body.free === true))) return err(400, "invalid", "The request is not complete.");
    const a = await keyOf();
    let org: string | undefined;
    if (isNew) { if (a && a.kind === "master" && a.org && !a.eid) org = a.org; }
    let game: { org: string; ended: boolean } | null = null;
    if (!isNew) { game = await mayUse(a, body.eid); org = game?.org; }
    if (!org || !a) return err(403, "forbidden", isNew ? "Only the organizer can start a new game." : "You do not have a role in this game.");
    // D-23: only a key the console made (it names the person "c:<person>" or the role "r:<role>") may make a hand-off link. A key with no maker was once filed under "c:<account>",
    // a group that belongs to nobody: Sign out could never end it. Such a key, and an old one already filed that way, is refused.
    if (!a.createdBy || !/^[cr]:./.test(a.createdBy) || a.createdBy === "c:" + a.org) return err(403, "forbidden", "Please open this game again from your console.");
    // D-23: a game that is over is not handed off. Its Organizer may still open the organizer page (results); Hosts, Co-hosts and every other page are refused.
    if (game?.ended && (a.kind !== "master" || body.target !== "organizer")) return err(409, "too_late", "That game is over.");
    const eid = isNew ? NEW_EID : body.eid;
    const kind: KeyKind = a.kind === "master" ? "master" : a.kind === "host" ? "host" : "cohost";
    const t = randHex(24);
    await db.prepare("INSERT INTO console_handoff(token_hash,eid,kind,org,created_by,expires_ms) VALUES(?,?,?,?,?,?)").bind(await sha256hex("handoff|" + t), eid, kind, org, a.createdBy, nowMs + HANDOFF_LINK_MS).run();
    await db.prepare("DELETE FROM console_handoff WHERE expires_ms<?").bind(nowMs - 3600_000).run(); // keep the table small
    return ok({ url: `${aud}/signin.html?t=${t}&go=console&e=${eid}${isNew ? (body.free === true ? "&free=1" : "") : "&to=" + body.target}`, expiresMs: nowMs + HANDOFF_LINK_MS }); // the page asked for travels in the address, so the game opens that page and not always the organizer screen
  }
  if (req.method === "POST" && path === "/api/console/handoff/redeem") {
    if (!body || typeof body.t !== "string" || !/^[0-9a-f]{48}$/.test(body.t)) return err(401, "expired", "This link has run out. Please open the game again from your console.");
    const th = await sha256hex("handoff|" + body.t);
    const row = await db.prepare("SELECT eid, kind, org, created_by, expires_ms FROM console_handoff WHERE token_hash=?").bind(th).first<any>();
    const used = row ? await db.prepare("DELETE FROM console_handoff WHERE token_hash=?").bind(th).run() : null; // single use
    if (!row || !used || used.meta.changes !== 1 || row.expires_ms < nowMs) return err(401, "expired", "This link has run out. Please open the game again from your console.");
    if (row.eid !== NEW_EID) { // D-23: the game may have ended in the minute since the link was made; the same rule as when it was made
      const g = await ad.engagement(env, row.eid);
      if (!g || g.org !== row.org) return err(401, "expired", "This link has run out. Please open the game again from your console.");
      if (g.ended && row.kind !== "master") return err(409, "too_late", "That game is over.");
    }
    const life = row.eid === NEW_EID ? KEY_LIFE_MS : HANDOFF_KEY_MS; // a key for "start a new game" belongs to no single game yet, so it lives only as long as an ordinary console key
    const key = await ad.mintKey(env, { kind: row.kind, org: row.org, eid: row.eid === NEW_EID ? null : row.eid, expiresMs: nowMs + life, createdBy: row.created_by });
    return ok({ key, kind: row.kind, eid: row.eid, expiresMs: nowMs + life });
  }

  if (req.method === "POST" && path === "/api/console/signout") { // 'Sign out': every console key made for this person in this game stops at once (the console calls it for each key it holds)
    const a = await keyOf();
    if (!a || !a.createdBy || !/^[cr]:/.test(a.createdBy)) return err(403, "forbidden", "Only a key made by the console can be ended here.");
    await revoke(ad, env, a.createdBy);
    return ok({});
  }

  if (req.method === "POST" && path === "/api/console/payable") { // read-only: does this person own this game as its organizer, and what size is it
    if (!ad.payInfo || ad.payFlag?.(env) !== "1") return err(404, "not_found", "This game does not take a paid notice yet."); // D-23: closed unless the game's own pay switch is on
    if (!body || typeof body.assertion !== "string" || typeof body.eid !== "string" || !EID_RE.test(body.eid)) return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, "payable", body.eid); if ("res" in r) return r.res;
    const i = await ad.payInfo(env, { eid: body.eid, sub: r.pl.sub });
    return ok({ owner: i.owner === true, item: i.owner ? i.item : null, paid: i.owner === true && i.paid === true });
  }

  if (req.method === "POST" && path === "/api/console/paid") { // the console tells the game: this game is paid. Once per order id; the game then unlocks its start.
    if (!ad.markPaid || ad.payFlag?.(env) !== "1") return err(404, "not_found", "This game does not take a paid notice yet."); // D-23: closed unless the game's own pay switch is on (a 404 is not a refusal: the console keeps the order and repeats it)
    if (!body || typeof body.assertion !== "string" || typeof body.item !== "string" || !/^[A-Za-z0-9_.-]{1,40}$/.test(body.item) || typeof body.orderRef !== "string" || !/^[A-Za-z0-9_-]{4,100}$/.test(body.orderRef) || typeof body.eid !== "string" || !EID_RE.test(body.eid)) return err(400, "invalid", "The request is not complete.");
    const r = await assertion(body.assertion, "paid", body.eid); if ("res" in r) return r.res;
    const row = await db.prepare("SELECT eid, state FROM console_paid WHERE order_ref=?").bind(body.orderRef).first<any>();
    if (row) {
      if (row.eid !== body.eid) return err(409, "conflict", "That payment belongs to another game.");
      if (row.state === "paid") return ok({ repeat: true, eid: body.eid });
      // 'marking' is a short lease: while it is fresh another try is told to wait; once it is older than MARK_LEASE_MS the next try takes it over (one winner) and marks again. The game's markPaid is idempotent, so a game that did mark before failing is simply told 'paid' again. Only 'paid' is final.
      const took = await db.prepare("UPDATE console_paid SET at_ms=? WHERE order_ref=? AND state='marking' AND at_ms<=?").bind(nowMs, body.orderRef, nowMs - MARK_LEASE_MS).run();
      if (took.meta.changes !== 1) return err(409, "in_progress", "This payment is being saved. Please try again in a moment.");
    } else {
      const ins = await db.prepare("INSERT OR IGNORE INTO console_paid(order_ref,eid,state,at_ms) VALUES(?,?,'marking',?)").bind(body.orderRef, body.eid, nowMs).run();
      if (ins.meta.changes !== 1) return err(409, "in_progress", "This payment is being saved. Please try again in a moment.");
    }
    try { await ad.markPaid(env, { eid: body.eid, sub: r.pl.sub, item: body.item, orderRef: body.orderRef, nowMs }); }
    catch (e: any) {
      if (e && e.definite === true) { await db.prepare("DELETE FROM console_paid WHERE order_ref=? AND state='marking'").bind(body.orderRef).run(); return err(409, "game_refused", String(e.message || "This game cannot take that payment."), { definite: "true" }); }
      return err(503, "unclear", "The game could not save the payment yet. It will be tried again."); // row stays 'marking'; the console repeats the same order id
    }
    await db.prepare("UPDATE console_paid SET state='paid', at_ms=? WHERE order_ref=?").bind(nowMs, body.orderRef).run();
    return ok({ repeat: false, eid: body.eid });
  }

  if (req.method === "POST" && path === "/api/console/preview") {
    if (!ad.previewUrl) return err(404, "not_found", "This game does not offer the participant's screen view yet.");
    if (!body || typeof body.eid !== "string" || !EID_RE.test(body.eid)) return err(400, "invalid", "The request is not complete.");
    const a = await keyOf();
    if (!(await mayUse(a, body.eid))) return err(403, "forbidden", "You do not have a role in this game.");
    const p = await ad.previewUrl(env, { eid: body.eid, nowMs });
    return p ? ok(p) : err(404, "not_found", "This game does not offer the participant's screen view yet.");
  }

  return err(404, "not_found", "There is nothing at this address.");
}

/** end every key of a group AND any hand-off link that group has made but nobody has opened yet (an unopened link must not outlive the key that made it) */
async function revoke<Env>(ad: Adapter<Env>, env: Env, group: string): Promise<void> {
  await ad.revokeKeys(env, group);
  await ad.db(env).prepare("DELETE FROM console_handoff WHERE created_by=?").bind(group).run();
}

/** D-23: one atomic step on an invitation counter (insert or add, never below 0), answering the new count. A counter back at 0 leaves no row behind. */
async function bumpInvite(db: D1, k: string, day: string | null, by: 1 | -1): Promise<number> {
  const r = await db.prepare("INSERT INTO console_invite_count(k,n,day) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=MAX(n+?,0) RETURNING n").bind(k, by === 1 ? 1 : 0, day, by).first<{ n: number }>();
  const n = Number(r?.n ?? 0);
  if (n === 0) await db.prepare("DELETE FROM console_invite_count WHERE k=? AND n=0").bind(k).run();
  return n;
}

/** D-23 (ties to D-15): call when a game's personal data is erased. Every Host / Co-host key of the game stops, and the role rows (which hold the sealed e-mail address),
 *  any unopened hand-off link of the game and the game's invitation counter are deleted with it. Answers the number of role rows deleted. */
export async function eraseRoles<Env>(ad: Adapter<Env>, env: Env, eid: string): Promise<number> {
  const db = ad.db(env);
  await ensureBridgeSchema(db);
  await endRoles(ad, env, eid);
  const gone = (await db.prepare("DELETE FROM game_role WHERE eid=?").bind(eid).run()).meta.changes;
  await db.prepare("DELETE FROM console_handoff WHERE eid=?").bind(eid).run();
  await db.prepare("DELETE FROM console_invite_count WHERE k=?").bind("g/" + eid).run();
  return gone;
}

/** call when a game ends: every Host / Co-host key of that game stops, the role rows stay as history until the game is erased (eraseRoles) or the person's e-mail is purged */
export async function endRoles<Env>(ad: Adapter<Env>, env: Env, eid: string): Promise<number> {
  const db = ad.db(env);
  const rows = (await db.prepare("SELECT role_id FROM game_role WHERE eid=? AND state<>'ended'").bind(eid).all<any>()).results;
  for (const r of rows) await revoke(ad, env, "r:" + r.role_id);
  await db.prepare("UPDATE game_role SET state='ended' WHERE eid=? AND state<>'ended'").bind(eid).run();
  return rows.length;
}

/** Go-live D3: the one payment screen is the console's. With the flag PAY_VIA_CONSOLE = "1" a game's own payment screen and its own pay / credit routes answer 302 to the console (nothing is deleted: the data stays, the old code stays behind the flag).
 *  A game passes `extra` for any route of its own that starts a payment. Razorpay's own notice to the game is NOT in the list (money already paid must still be recorded). Returns null when the request is none of this business. */
export const LEGACY_PAY_ROUTES: RegExp[] = [/^\/(pay|paylink|paytest)\.html$/, /^\/api\/z\/[^/]+\/(paylink|order|verify|pay|credit|apply-credit)(\/|$)/, /^\/api\/(order|verify|credit)(\/|$)/];
export function legacyPayRedirect(req: Request, o: { flag: string | undefined; consoleOrigin: string; extra?: RegExp[] }): Response | null {
  if (o.flag !== "1") return null;
  const path = new URL(req.url).pathname.replace(/\/+$/, "") || "/";
  if (![...LEGACY_PAY_ROUTES, ...(o.extra ?? [])].some((r) => r.test(path))) return null;
  return new Response(null, { status: 302, headers: { location: o.consoleOrigin.replace(/\/$/, "") + "/", "cache-control": "no-store" } });
}
