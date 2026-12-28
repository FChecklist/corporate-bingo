// "Create a new game like this one" (docs/ROLES_AND_CONSOLE_SPEC_5.md part B). Organizer and Host, equal rights; never an AI key, never a Co-host.
//   POST /api/z/{id}/clone {startRound?} -> {ok, id, openUrl, copied:[...], peopleCopied:n, needsStart, ...}
// It makes a NEW DRAFT with a new game id and copies the SETTINGS: occasion/name, size, tickets, gap between numbers, rounds, who can join, guest-invite options, Co-host limit, prizes
// (all houses and their texts), brand strip, brand moments, lucky draw. It does NOT copy payment, status, guests, waiting requests or personal links.
// The date and time are NEVER copied. Without `startRound` the draft is parked 30 days ahead and marked "start pending" (kv startpending/<id>): it cannot be published or paid
// until the Organizer picks a time (the console opens on step 1 with the date empty). With `startRound` it is validated like any other time (future, at most 30 days ahead).
// The people list is never copied (REG-S1303): people are added again under "Add your people" (the separate /reuse step). Host and Co-host roles are copied with new links.
import { owner28On } from "./owner28";
import { sealText } from "./pii";
import { newToken, tokenHash, randHex } from "./people";
import { MAX_AHEAD_MS } from "./lifecycle";
import { MAX_DRAFTS } from "./pay";
import { orgIsTest, testFlag } from "./mode";
import type { D1, Env } from "./worker";

const GENESIS = 1692803367;
const roundMs = (r: number) => (GENESIS + (r - 1) * 3) * 1000;
const roundAt = (ms: number) => Math.floor((ms / 1000 - GENESIS) / 3) + 1;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const suffix = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => ALPHA[b % ALPHA.length]).join("");

/** Copies the people list of `fromEid` into `toEid` as fresh, un-joined invitations with new personal links. Returns how many people were copied. */
export async function copyPeople(env: Env, fromEid: string, toEid: string, cap: number, now: number, spend: (n: number) => Promise<boolean>, only?: string[]): Promise<{ copied: number; busy?: boolean }> {
  const db = env.DB;
  const listed = (await db.prepare("SELECT id, ph, pii, inviter FROM person WHERE eid=? AND status<>'removed' AND role IS NULL ORDER BY added_ms, id").bind(fromEid).all<{ id: string; ph: string; pii: string; inviter: string }>()).results ?? [];
  const keep = only ? new Set(only) : null; // pick from the real game list: only these person ids
  const joined = (await db.prepare("SELECT p.phone_hash AS ph, p.pii AS pii FROM participant p WHERE p.eid=? AND p.pii IS NOT NULL AND p.phone_hash NOT IN (SELECT ph FROM person WHERE eid=? AND status<>'removed') AND NOT EXISTS (SELECT 1 FROM seat s WHERE s.eid=p.eid AND s.pid=p.pid AND (s.role IS NOT NULL OR s.blocked=1)) ORDER BY p.joined_ms, p.pid").bind(fromEid, fromEid).all<{ ph: string; pii: string }>()).results ?? [];
  const all = [...(keep ? listed.filter((x: any) => keep.has(x.id)) : listed).map((x) => ({ ph: x.ph, pii: x.pii, inviter: /^(o|h:[0-9a-f]+)$/.test(x.inviter) ? x.inviter : "o" })), ...joined.map((x) => ({ ph: x.ph, pii: x.pii, inviter: "o" }))].slice(0, cap);
  if (!all.length) return { copied: 0 };
  if (!(await spend(all.length * 2))) return { copied: 0, busy: true };
  let copied = 0;
  for (let i = 0; i < all.length; i += 40) {
    const stmts = [];
    for (const x of all.slice(i, i + 40)) {
      const token = newToken();
      stmts.push(db.prepare("INSERT OR IGNORE INTO person(eid,id,ph,pii,inviter,role,status,tok_hash,tok_sealed,approved_by,approved_ms,added_ms) VALUES(?,?,?,?,?,NULL,'invited',?,?,NULL,NULL,?)").bind(toEid, randHex(6), x.ph, x.pii, x.inviter, await tokenHash(token), await sealText(env as any, token), now));
    }
    for (const r of await db.batch(stmts)) copied += r.meta?.changes ?? 0;
  }
  return { copied };
}

/**
 * REG-S1303: the team's roles travel to the new game, always with NEW links; the guest list never does.
 * Why separate from copyPeople: a role row belongs to a Host or Co-host seat, not to the people who were invited to play.
 * `cohostKeys` also makes a new Co-host key for each live Co-host of the old game; the links are returned once, to the person who asked.
 */
export async function copyRoles(env: Env, e: any, toEid: string, now: number, origin: string, cohostKeys: boolean): Promise<{ seats: number; links: { label: string; link: string }[] }> {
  const db = env.DB;
  const rows = (await db.prepare("SELECT ph, pii, inviter, role FROM person WHERE eid=? AND status<>'removed' AND role IS NOT NULL ORDER BY added_ms, id").bind(e.id).all<{ ph: string; pii: string; inviter: string; role: string }>()).results ?? [];
  let seats = 0;
  for (const x of rows) {
    const token = newToken();
    const put = await db.prepare("INSERT OR IGNORE INTO person(eid,id,ph,pii,inviter,role,status,tok_hash,tok_sealed,approved_by,approved_ms,added_ms) VALUES(?,?,?,?,?,?,'invited',?,?,NULL,NULL,?)")
      .bind(toEid, randHex(6), x.ph, x.pii, /^(o|h:[0-9a-f]+)$/.test(x.inviter) ? x.inviter : "o", x.role, await tokenHash(token), await sealText(env as any, token), now).run();
    seats += put.meta?.changes ?? 0;
  }
  const links: { label: string; link: string }[] = [];
  if (!cohostKeys || !e.org) return { seats, links };
  const keys = (await db.prepare("SELECT label, pii, is_test, created_by FROM organizer_key WHERE org=? AND eid=? AND kind='cohost' AND revoked=0 AND expires_ms IS NULL ORDER BY created_ms").bind(e.org, e.id).all<{ label: string | null; pii: string | null; is_test: number; created_by: string | null }>()).results ?? [];
  for (const k of keys) {
    const key = "ctc_" + randHex(24);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("key|" + key))), (b) => b.toString(16).padStart(2, "0")).join("");
    await db.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test,label,eid,pii,created_by) VALUES(?,?,'cohost',0,?,?,?,?,?,?)").bind(hash, e.org, now, k.is_test ?? 0, k.label, toEid, k.pii, k.created_by).run();
    links.push({ label: k.label ?? "Co-host", link: `${origin}/zc.html?e=${encodeURIComponent(toEid)}#cohost=${key}` });
  }
  return { seats, links };
}

/** Why it can happen: Co-host entries are deleted about 20 hours after a game, so an old game often has none left to copy. */
export const NO_COHOSTS_NOTE = "No Co-host was copied: the old game holds none. Add your Co-hosts in the new game.";
/** The clone itself. The caller (worker.ts) has already checked who is asking (Organizer, Host or the platform owner; never an AI key or a Co-host) and that the game exists. */
export async function cloneGame(env: Env, e: any, b: any, now: number, origin: string, spend: (n: number) => Promise<boolean>, json: (o: unknown, s?: number) => Response, opts: { cohostLinks?: boolean } = {}): Promise<Response> {
  const db: D1 = env.DB;
  const org = e.org as string | null;
  let startRound: number | null = null;
  if (b?.startRound !== undefined && b.startRound !== null) {
    if (!Number.isInteger(b.startRound)) return json({ error: "Check the start time." }, 400);
    if (roundMs(b.startRound) <= now) return json({ error: "Pick a start time in the future." }, 400);
    if (roundMs(b.startRound) > now + MAX_AHEAD_MS) return json({ error: "A game that is not paid for yet can be set at most 30 days ahead. Please pick a day within the next 30 days.", code: "too-far" }, 400);
    startRound = b.startRound;
  }
  if (org) {
    const n = (await db.prepare("SELECT COUNT(*) AS c FROM engagement e WHERE e.org=? AND e.pack=0 AND NOT EXISTS (SELECT 1 FROM kv WHERE k='pub/' || e.id)").bind(org).first<{ c: number }>())?.c ?? 0;
    if (n >= MAX_DRAFTS) return json({ error: `You have ${MAX_DRAFTS} unpublished drafts. Publish one, or delete one you do not need (open Your games, then press Delete next to it). An unpublished draft is also forgotten after 30 days.`, code: "draft-limit" }, 409);
  }
  if (!(await spend(6))) return json({ error: "It is very busy right now. Please try again in a few minutes." }, 503);
  const base = String(e.id).replace(/-[A-Z2-9]{4}$/, "").slice(0, 34);
  let id = "", made = false;
  const pending = startRound === null;
  const sr = startRound ?? roundAt(now + MAX_AHEAD_MS - 60_000); // parked inside the 30-day window until a time is chosen
  const test = (await testFlag(env)) === 1 || (await orgIsTest(env, org)) ? 1 : 0;
  // 28 Dec: a copy is a new game, so it follows the new rules even when the old game was open or used mobile numbers
  let closed = e.closed ? 1 : 0, config = e.config;
  if (owner28On({ created_ms: now })) { let c: any = {}; try { c = config ? JSON.parse(config) : {}; } catch { c = {}; } delete c.demo; c.verify = "id"; closed = 1; config = JSON.stringify(c); }
  for (let i = 0; i < 6 && !made; i++) {
    id = `${base}-${suffix()}`;
    const r = await db.prepare("INSERT OR IGNORE INTO engagement(id,start_round,call_seconds,cap,created_ms,org,closed,pack,tickets,config,is_test,cohost_limit) VALUES(?,?,?,?,?,?,?,0,?,?,?,?)")
      .bind(id, sr, String((env as any)?.ONLY_12S ?? "") === "1" ? 12 : e.call_seconds, e.cap, now, org, closed, e.tickets, config, test, e.cohost_limit ?? null).run();
    made = (r.meta?.changes ?? 0) > 0;
  }
  if (!made) return json({ error: "Could not make a new game code. Please try again." }, 503);
  if (pending) await db.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").bind(`startpending/${id}`, String(now)).run();
  // REG-S1303: the people list is never copied (an old client may still send withPeople: it is ignored). Roles are, with new links.
  const peopleCopied = 0;
  const team = await copyRoles(env, e, id, now, origin, opts.cohostLinks === true), cohostLinks = team.links;
  let cfg: any = {}; try { cfg = e.config ? JSON.parse(e.config) : {}; } catch { cfg = {}; }
  const copied = [
    "Occasion and name", "Number of participants", "Cards for each person", "Gap between numbers", "Who can join", "Co-host limit", "How the game starts", ...(team.seats ? ["Team members' own entries in the game (with new links)"] : []), ...(cohostLinks.length ? ["Co-hosts (with new links)"] : []),
    ...(cfg.rounds ? ["Rounds"] : []), ...(cfg.invites ? ["Guest invites"] : []), ...(Array.isArray(cfg.rewards) && cfg.rewards.length ? ["Prizes (all houses and their texts)"] : []),
    ...(cfg.brand ? ["Brand strip"] : []), ...((cfg.breaks?.length || cfg.opening || cfg.closing) ? ["Brand moments and lucky draw"] : []),
  ];
  return json({ ok: true, id, openUrl: `${origin}/zc.html?e=${id}`, copied, peopleCopied, ...(cohostLinks.length ? { cohostLinks } : {}), ...(opts.cohostLinks === true && !cohostLinks.length ? { teamNote: NO_COHOSTS_NOTE } : {}), needsStart: pending, startRound: sr, from: e.id, message: "Your new game is ready to check. Pick the date and time, then publish. This is a new game. Nothing is paid or published yet." });
}

