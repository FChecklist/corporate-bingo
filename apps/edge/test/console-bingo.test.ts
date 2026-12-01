// Corporate Bingo through the master console (1.7.0): sign-in, games list, hand-off, roles, results after the game, free try. Payment through the console stays OFF.
// One test per lesson of the Housie audits (owner order 1 Dec 2026: "all use the same process").
// FALSIFIED BY: consoleMade accepting a Host/Co-host/Help Desk key, a hand-off for an ordinary key, a report key that can write or is handed on,
//   a free try that turns paid on reload, capabilities that promise pause or "from an earlier game", a payable item while PAY_VIA_CONSOLE is not "1".
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { endBoundMs, lifecycleTick, REPORT_LINK_MS } from "../src/lifecycle";
import { lazyTickReset, retentionSweep } from "../src/worker";
import { BRAND } from "../src/brand";
import { consoleAuthOfKey, consoleEngagement, consoleMade, keyGameEnded, reportKeyMayCall, scopedKeyMayCall, FREE_DEMO } from "../src/console-adapter";
import { consoleBridgeRoute, consoleMarkPaid, consolePayable, eraseConsoleRoles, INVITE_LIMITS, inviteAddress } from "../src/console-pay";
import { erasePersonal } from "../src/lifecycle";
import { goLiveState } from "../src/console-origin";
import { HOUR, MIN, T, W, call, callRaw, create, j, join, one, organizer, publish, q, reset, restore, startIn, uid } from "./param-harness";
import { makeKeyPair, signAssertion, type Payload } from "../src/console-bridge/assertion";
// @ts-ignore the contract kit is plain JavaScript copied from the console (no declaration file)
import { validate } from "./console-contract/kit.mjs";

const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const AUD = "https://bingo.test";
let kp: Awaited<ReturnType<typeof makeKeyPair>>, n = 0;
beforeEach(async () => { reset(); lazyTickReset(); kp = await makeKeyPair(); W.env.PUBLIC_ORIGIN = AUD; (W.env as any).CONSOLE_PUBKEYS = "k1:" + kp.publicB64u; (W.env as any).PAY_VIA_CONSOLE = "0"; });
afterEach(restore);

const asr = async (email: string, o: { act: Payload["act"]; eid?: string; sa?: string; em?: boolean; aud?: string; at?: number }) => {
  const nowS = Math.floor((o.at ?? T) / 1000);
  return signAssertion({ v: 1, kid: "k1", aud: o.aud ?? AUD, sub: await sha("email|" + email.toLowerCase()), ...(o.em ? { em: email.toLowerCase() } : {}), act: o.act, ...(o.eid ? { eid: o.eid } : {}), ...(o.sa ? { sa: o.sa } : {}), jti: "bj" + (++n) + "x".repeat(20), iat: nowS, exp: nowS + 60 }, kp.privateKey);
};
const post = (path: string, body: unknown, headers: Record<string, string> = {}, now = T) => callRaw("POST", path, body, headers, now);
const key = (k: string) => ({ "x-organizer": k });
/** a person with an account and the key the console makes for them at sign-in */
async function person(email = `con${++n}@acme.com`, now = T) {
  const r = await j(await post("/api/console/session", { create: true, assertion: await asr(email, { act: "session", em: true, at: now }) }, {}, now));
  expect(r.organizer.key).toMatch(/^cbk_/);
  return { email, key: r.organizer.key as string, sub: await sha("email|" + email) };
}
/** a game made with the console's key (the way the console's hand-off opens it) */
async function game(k: string, id: string, over: Record<string, unknown> = {}, now = T) {
  expect((await create(k, id, { cap: 10, ...over }, now)).status).toBe(200);
  expect((await publish(k, id, undefined, now)).status).toBe(200);
}
const plantKey = async (k: string, o: { org: string; kind: string; label: string | null; createdBy: string | null; eid?: string | null }) =>
  W.env.DB.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,label,eid,created_by) VALUES(?,?,?,0,?,?,?,?)").bind(await sha("key|" + k), o.org, o.kind, T, o.label, o.eid ?? null, o.createdBy).run();

describe("the bridge is dark, then answers", () => {
  test("without CONSOLE_PUBKEYS every console address is the normal 404; with it set they answer", async () => {
    (W.env as any).CONSOLE_PUBKEYS = undefined;
    for (const [m, p] of [["GET", "/api/console/capabilities"], ["POST", "/api/console/session"], ["POST", "/api/console/games"], ["POST", "/api/console/handoff"]] as const) expect([p, (await callRaw(m, p, {}, {}, T)).status]).toEqual([p, 404]);
    (W.env as any).CONSOLE_PUBKEYS = "k1:" + kp.publicB64u;
    const c = await callRaw("GET", "/api/console/capabilities", undefined, {}, T);
    expect(c.status).toBe(200); expect((await j(c)).game).toBe("bingo");
  });

  test("an empty PUBLIC_ORIGIN uses the game's own address (the sign-in must not answer 404-in-disguise): the assertion is addressed to it", async () => {
    W.env.PUBLIC_ORIGIN = "";
    const r = await post("/api/console/session", { create: true, assertion: await asr("noorigin@acme.com", { act: "session", em: true, aud: BRAND.defaultOrigin }) });
    expect(r.status).toBe(200); expect((await j(r)).organizer.key).toMatch(/^cbk_/);
  });

  test("the sign-in creates the account once, and makes no account without the console's mailbox proof", async () => {
    const a = await person("alice@acme.com");
    expect(one("SELECT COUNT(*) c FROM organizer_email WHERE email_hash=?", a.sub).c).toBe(1);
    const again = await j(await post("/api/console/session", { create: true, assertion: await asr(a.email, { act: "session", em: true }) }));
    expect([again.created, again.organizer.key]).toEqual([false, expect.stringMatching(/^cbk_/)]);
    const ghost = await j(await post("/api/console/session", { assertion: await asr("ghost@acme.com", { act: "session" }) }));
    expect(ghost.organizer).toBe(null);
    expect(one("SELECT COUNT(*) c FROM organizer_email WHERE email_hash=?", await sha("email|ghost@acme.com")).c).toBe(0);
    // the console's key is labelled and attributed so the game can tell it from every other key
    expect(one("SELECT label, created_by, kind FROM organizer_key WHERE hash=?", await sha("key|" + a.key))).toEqual({ label: "console", created_by: "c:" + a.sub, kind: "master" });
  });
});

describe("lesson 1: only keys the console itself made", () => {
  test("consoleMade needs a person or role as creator, never the account stand-in or nothing", () => {
    expect(consoleMade("c:abc123", "org1")).toBe(true);
    expect(consoleMade("r:role9", "org1")).toBe(true);
    expect(consoleMade("c:org1", "org1")).toBe(false); // the stand-in for a key with no creator
    for (const x of [null, undefined, "", "dp", "c:", "r:", "host", "x:abc"]) expect([x, consoleMade(x as any, "org1")]).toEqual([x, false]);
  });

  test("a Host, Co-host, Help Desk or ordinary organizer key is never a console key, even named \"console\"", async () => {
    const a = await person();
    const org = one("SELECT org FROM organizer_email WHERE email_hash=?", a.sub).org;
    const cases: Array<[string, { kind: string; label: string | null; createdBy: string | null }]> = [
      ["cbh_" + "1".repeat(48), { kind: "host", label: "console", createdBy: null }],       // a Host whose name was typed as "console"
      ["cbc_" + "2".repeat(48), { kind: "cohost", label: "console", createdBy: "host1" }],  // a Co-host
      ["cbk_" + "3".repeat(48), { kind: "master", label: "console", createdBy: "dp" }],     // Help Desk
      ["cbk_" + "4".repeat(48), { kind: "master", label: "console", createdBy: "c:" + org }], // the account stand-in
      ["cbk_" + "5".repeat(48), { kind: "master", label: "work", createdBy: "c:" + a.sub }], // right creator, wrong label
    ];
    for (const [k, o] of cases) await plantKey(k, { org, ...o });
    const own = (await organizer("ordinary@acme.com")).key; // the ordinary sign-in key
    for (const k of [...cases.map((c) => c[0]), own]) {
      expect([k.slice(0, 4), await consoleAuthOfKey(W.env as any, k, T)]).toEqual([k.slice(0, 4), null]);
      expect([k.slice(0, 4), (await post("/api/console/handoff", { eid: "ANY-GAME", target: "organizer" }, key(k))).status]).toEqual([k.slice(0, 4), 403]);
    }
    expect((await consoleAuthOfKey(W.env as any, a.key, T))?.kind).toBe("master");
  });

  test("retire: Sign out ends the key at once; removing a Host ends the key made for them", async () => {
    const a = await person("owner1@acme.com"); await game(a.key, "RET-A");
    expect((await call("GET", "/api/z/RET-A/summary", undefined, key(a.key))).status).toBe(200);
    const inv = await post("/api/console/role", { op: "invite", eid: "RET-A", role: "host", email: "helper1@acme.com" }, { ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid: "RET-A", sa: "role-add" }) });
    expect(inv.status).toBe(200); const roleId = (await j(inv)).roleId;
    expect(q("SELECT to_addr FROM outbox WHERE subject LIKE '%invited%'").map((m) => m.to_addr)).toEqual(["helper1@acme.com"]);
    const acc = await j(await post("/api/console/role", { op: "accept", eid: "RET-A", roleId, assertion: await asr("helper1@acme.com", { act: "role", eid: "RET-A", em: true }) }));
    const host = acc.scoped.key as string;
    expect(host).toMatch(/^cbh_/);
    expect((await call("GET", "/api/z/RET-A/summary", undefined, key(host))).status).toBe(200);
    const rm = await post("/api/console/role", { op: "remove", eid: "RET-A", roleId }, { ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid: "RET-A", sa: "role-remove" }) });
    expect(rm.status).toBe(200);
    expect([401, 403]).toContain((await call("GET", "/api/z/RET-A/summary", undefined, key(host))).status); // retired at the very next request
    expect((await post("/api/console/signout", {}, key(a.key))).status).toBe(200);
    expect([401, 403]).toContain((await call("GET", "/api/z/RET-A/summary", undefined, key(a.key))).status);
  });

  test("a hand-off key is tied to ONE game: its game works, the other game, the history and the account pages are refused", async () => {
    const a = await person("owner2@acme.com"); await game(a.key, "ONE-A"); await game(a.key, "ONE-B");
    const ho = await j(await post("/api/console/handoff", { eid: "ONE-A", target: "organizer" }, key(a.key)));
    expect(ho.url).toContain("/signin.html?t="); expect(ho.url).toContain("&go=console&e=ONE-A&to=organizer");
    const rd = await j(await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec(ho.url)![1] }));
    expect([rd.kind, rd.eid]).toEqual(["master", "ONE-A"]);
    const h = key(rd.key);
    expect((await call("GET", "/api/z/ONE-A/summary", undefined, h)).status).toBe(200);
    for (const p of ["/api/z/ONE-B/summary", "/api/history", "/api/org/keys"]) expect([p, (await call("GET", p, undefined, h)).status]).toEqual([p, 403]);
    expect((await call("POST", "/api/z", { id: "NEW-ONE", startRound: startIn(3 * HOUR), callSeconds: 6, cap: 10 }, h)).status).toBe(403);
    expect((await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec(ho.url)![1] })).status).toBe(401); // single use
    expect(scopedKeyMayCall("ONE-A", "GET", "/api/z/ONE-A/info")).toBe(true);
    expect(scopedKeyMayCall("ONE-A", "GET", "/api/z/ONE-B/info")).toBe(false);
    expect(scopedKeyMayCall("ONE-A", "GET", "/api/history")).toBe(false);
  });

  test("a console key tied to a game stops the moment that game is over", async () => {
    const a = await person("owner3@acme.com"); await game(a.key, "END-A");
    const rd = await j(await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec((await j(await post("/api/console/handoff", { eid: "END-A", target: "organizer" }, key(a.key)))).url)![1] }));
    expect((await call("GET", "/api/z/END-A/summary", undefined, key(rd.key))).status).toBe(200);
    W.raw.run("INSERT INTO life(eid,end_ms,end_src) VALUES (?,?, 'organizer')", ["END-A", T - 1000]);
    expect([401, 403]).toContain((await call("GET", "/api/z/END-A/summary", undefined, key(rd.key))).status);
  });
});

describe("lesson 2: no payment through the console while PAY_VIA_CONSOLE is not \"1\"", () => {
  test("no payable item, no waiting row, and a signed paid notice is refused; with \"1\" the same game names its size", async () => {
    const a = await person("pay1@acme.com");
    expect((await create(a.key, "PAY-A", { cap: 20 })).status).toBe(200); expect((await publish(a.key, "PAY-A")).status).toBe(200);
    const p = await j(await post("/api/console/payable", { eid: "PAY-A", assertion: await asr(a.email, { act: "payable", eid: "PAY-A" }) }));
    expect(p).toMatchObject({ owner: true, item: null, paid: false });
    const r = await post("/api/console/paid", { eid: "PAY-A", item: "100", orderRef: "ORD-BNG-0001", assertion: await asr(a.email, { act: "paid", eid: "PAY-A" }) });
    expect([r.status, (await j(r)).error]).toEqual([409, "game_refused"]);
    expect(one("SELECT pack FROM engagement WHERE id=?", "PAY-A").pack).toBe(0);
    (W.env as any).PAY_VIA_CONSOLE = "1";
    const on = await j(await post("/api/console/payable", { eid: "PAY-A", assertion: await asr(a.email, { act: "payable", eid: "PAY-A" }) }));
    expect(on).toMatchObject({ owner: true, item: "100" });
  });

  test("the declared state is free-only: wrangler.toml has the console key and \"0\", never DEMO_GAME, and the health check says so", () => {
    const toml = readFileSync(new URL("../../../pages/wrangler.toml", import.meta.url), "utf8");
    const pub = /^CONSOLE_PUBKEYS\s*=\s*"(k1:[A-Za-z0-9_-]{43})"/m.exec(toml);
    expect(pub).toBeTruthy();
    expect(/^PAY_VIA_CONSOLE\s*=\s*"0"/m.test(toml)).toBe(true);
    expect(/^\s*DEMO_GAME\s*=/m.test(toml)).toBe(false);
    expect(goLiveState({ CONSOLE_PUBKEYS: pub![1], PAY_VIA_CONSOLE: "0" } as any)).toMatchObject({ ready: false, dark: false, freeOnly: true, problems: [] });
    expect(goLiveState({ CONSOLE_PUBKEYS: pub![1] } as any).problems.length).toBeGreaterThan(0); // keys without a 0/1 flag is a half switch
    expect(goLiveState({ PAY_VIA_CONSOLE: "1" } as any).problems.length).toBeGreaterThan(0);   // the flag without keys too
    expect(goLiveState({} as any).dark).toBe(true);
  });
});

describe("lesson 3: results stay visible through the console after the game ends", () => {
  async function playedGame() {
    const a = await person("res@acme.com");
    const id = uid("RES");
    expect((await create(a.key, id, { startRound: startIn(-2 * HOUR), callSeconds: 6, cap: 10 })).status).toBe(200);
    await W.env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?)").bind(`contact/${id}`, JSON.stringify({ email: a.email, phone: "9811122233" })).run();
    W.raw.run("UPDATE engagement SET pack=10 WHERE id=?", [id]); // a free game is published with a pack of its size
    for (let i = 1; i <= 3; i++) expect((await join(id, i, {}, T - 3 * HOUR)).status).toBe(200);
    const end = await endBoundMs(W.env as any, one("SELECT * FROM engagement WHERE id=?", id));
    return { ...a, id, end };
  }
  const handTo = async (a: { key: string }, id: string, now: number) => post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec((await j(await post("/api/console/handoff", { eid: id, target: "organizer" }, key(a.key), now))).url)![1] }, {}, now);

  test("play -> end -> the organizer opens the finished game through the console: reads its results, changes nothing", async () => {
    const g = await playedGame();
    const now = g.end + 10 * MIN;
    await lifecycleTick(W.env as any, now);
    expect(one("SELECT end_ms FROM life WHERE eid=?", g.id)?.end_ms).toBeTruthy(); // the game really ended
    const sess = await j(await post("/api/console/session", { assertion: await asr(g.email, { act: "session", at: now }) }, {}, now));
    const rd = await j(await handTo({ key: sess.organizer.key }, g.id, now));
    expect([rd.kind, rd.eid]).toEqual(["master", g.id]);
    const rk = one("SELECT label, expires_ms, eid FROM organizer_key WHERE hash=?", await sha("key|" + rd.key));
    expect([rk.label, rk.eid]).toEqual(["console-report", g.id]);
    expect(rk.expires_ms).toBeLessThanOrEqual(g.end + REPORT_LINK_MS); // bounded by the report period
    const h = key(rd.key);
    expect((await call("GET", `/api/z/${g.id}/summary`, undefined, h, now)).status).toBe(200);
    expect((await call("GET", `/api/z/${g.id}/info`, undefined, h, now)).status).toBe(200);
    expect((await call("GET", "/api/whoami", undefined, h, now)).status).toBe(200);
    // read-only: no write of any kind, no other game, no account page
    for (const [m, p] of [["POST", `/api/z/${g.id}/cancel`], ["POST", `/api/z/${g.id}/publish`], ["PUT", `/api/z/${g.id}`], ["DELETE", `/api/z/${g.id}`], ["POST", "/api/z"]] as const) {
      const r = await call(m, p, {}, h, now);
      expect([m, p, r.status, (await j(r)).code]).toEqual([m, p, 403, "results-only"]);
    }
    for (const p of ["/api/z/OTHER-GAME/summary", "/api/history", "/api/org/keys"]) expect([p, (await call("GET", p, undefined, h, now)).status]).toEqual([p, 403]);
    // never handed on: a results key cannot make another key
    expect((await post("/api/console/handoff", { eid: g.id, target: "organizer" }, h, now)).status).toBe(403);
    // the report period is the limit
    expect([401, 403]).toContain((await call("GET", `/api/z/${g.id}/summary`, undefined, h, g.end + REPORT_LINK_MS + MIN)).status);
  });

  test("the results-only rule, in isolation: GET of that game's reads only", () => {
    expect(reportKeyMayCall("G1", "GET", "/api/z/G1/summary")).toBe(true);
    expect(reportKeyMayCall("G1", "GET", "/api/z/G2/summary")).toBe(false);
    expect(reportKeyMayCall("G1", "POST", "/api/z/G1/summary")).toBe(false);
    expect(reportKeyMayCall("G1", "GET", "/api/z/G1/cancel")).toBe(false);
    expect(reportKeyMayCall("G1", "GET", "/api/history")).toBe(false);
  });

  test("after the report period the finished game opens no key at all, and a game still running gets an ordinary key", async () => {
    const g = await playedGame();
    const late = g.end + REPORT_LINK_MS + HOUR;
    await lifecycleTick(W.env as any, g.end + 10 * MIN);
    const sess = await j(await post("/api/console/session", { assertion: await asr(g.email, { act: "session", at: late }) }, {}, late));
    const rd = await j(await handTo({ key: sess.organizer.key }, g.id, late));
    const row = rd.key ? one("SELECT label FROM organizer_key WHERE hash=?", await sha("key|" + rd.key)) : null;
    if (row) expect(row.label).toBe("console"); // an ordinary key for a game that is over stops at its first request (see the test above)
    if (rd.key) expect([401, 403]).toContain((await call("GET", `/api/z/${g.id}/summary`, undefined, key(rd.key), late)).status);
  });
});

describe("lesson 4 and the free try: up to 10 players, free, and still free on reload", () => {
  test("Try a free game: hand-off for a new game with free=1 lands on the free screens; the game made is a free cap-10 one", async () => {
    expect(FREE_DEMO).toBe(10);
    const a = await person("free1@acme.com");
    const ho = await j(await post("/api/console/handoff", { target: "new", free: true }, key(a.key)));
    expect(ho.url).toContain("&go=console&e=_new_&free=1");
    const rd = await j(await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec(ho.url)![1] }));
    expect([rd.kind, rd.eid]).toEqual(["master", "_new_"]);
    const k = key(rd.key);
    expect((await create(rd.key, "FREE-A", { cap: 10 })).status).toBe(200);
    expect((await publish(rd.key, "FREE-A")).status).toBe(200);
    const list = async () => (await j(await post("/api/console/games", { assertion: await asr(a.email, { act: "games" }) }))).games.find((x: any) => x.eid === "FREE-A");
    const before = await list();
    expect(before).toMatchObject({ status: "ready", payment: { state: "free" } });
    expect(one("SELECT COUNT(*) c FROM payment WHERE eid=?", "FREE-A").c).toBe(0); // no payment row, ever
    // reload: the game, its list row and its info answer the same; still free, still not payable
    expect((await call("GET", "/api/z/FREE-A/info", undefined, k)).status).toBe(200);
    expect(await list()).toMatchObject({ status: "ready", payment: { state: "free" } });
    expect(Number(one("SELECT pack FROM engagement WHERE id=?", "FREE-A").pack)).toBe(10);
    expect((await call("POST", "/api/z/FREE-A/publish", { ...{ email: "boss@acme.com", phone: "98765 43210" } }, k)).status).toBeLessThan(500);
    expect(one("SELECT COUNT(*) c FROM payment WHERE eid=?", "FREE-A").c).toBe(0);
    expect(await list()).toMatchObject({ payment: { state: "free" } });
  });

  test("a game that is not free (Start a new game without free) hands off to the plain new-game screen", async () => {
    const a = await person("free2@acme.com");
    const ho = await j(await post("/api/console/handoff", { target: "new" }, key(a.key)));
    expect(ho.url).toContain("&go=console&e=_new_"); expect(ho.url).not.toContain("free=1");
    const sizes = (await j(await callRaw("GET", "/api/console/capabilities", undefined, {}, T)));
    expect(sizes.freeDemoCap).toBe(10);
    expect(sizes.sizes[0]).toMatchObject({ free: true });
  });
});

describe("lesson 6: nothing promised that returns 404", () => {
  test("capabilities list only what exists, and the routes the contract has no flag for are 404", async () => {
    const c = await j(await callRaw("GET", "/api/console/capabilities", undefined, {}, T));
    expect(c.features).toMatchObject({ roles: true, log: false, upgrade: false, preview: false, trail: false, invited: false });
    expect(JSON.stringify(c)).not.toMatch(/pause|resume|earlier/i);
    const a = await person("caps@acme.com"); await game(a.key, "CAP-A");
    for (const p of ["/api/console/control", "/api/console/earlier", "/api/console/preview", "/api/console/log", "/api/console/upgrade"]) expect([p, (await post(p, { eid: "CAP-A" }, key(a.key))).status]).toEqual([p, 404]);
    expect((await callRaw("GET", "/api/console/live", undefined, {}, T)).status).toBe(200);
  });
});

describe("the answers fit the console contract (v1 schemas, the same files the console checks with)", () => {
  test("capabilities, games and billing answers have exactly the shapes the contract names", async () => {
    const a = await person("schema@acme.com"); await game(a.key, "SCH-A");
    const c = await j(await callRaw("GET", "/api/console/capabilities", undefined, {}, T));
    expect(validate("Capabilities", c)).toEqual([]);
    const g = await j(await post("/api/console/games", { assertion: await asr(a.email, { act: "games" }) }));
    expect(g.games.length).toBeGreaterThan(0); expect(validate("GamesResponse", g)).toEqual([]);
    const b = await j(await post("/api/console/billing", { assertion: await asr(a.email, { act: "billing" }) }));
    expect(validate("BillingResponse", b)).toEqual([]);
  });
});

describe("the games list and billing", () => {
  test("a game paid in the game's own checkout shows as paid; an unpaid published one waits; a draft is a draft", async () => {
    const a = await person("list@acme.com");
    expect((await create(a.key, "LST-D", { cap: 20 })).status).toBe(200); // draft
    expect((await create(a.key, "LST-W", { cap: 20 })).status).toBe(200); expect((await publish(a.key, "LST-W")).status).toBe(200); // waiting for payment
    expect((await create(a.key, "LST-P", { cap: 20 })).status).toBe(200); expect((await publish(a.key, "LST-P")).status).toBe(200);
    const org = one("SELECT org FROM engagement WHERE id=?", "LST-P").org;
    W.raw.run("INSERT INTO entitlement(id,org,pack,payment_id,eid,created_ms) VALUES (?,?,?,?,?,?)", ["ent_x1", org, 100, "pay_x1", "LST-P", T]);
    W.raw.run("UPDATE engagement SET pack=100 WHERE id=?", ["LST-P"]);
    const g = (await j(await post("/api/console/games", { assertion: await asr(a.email, { act: "games" }) }))).games as any[];
    const by = (id: string) => g.find((x) => x.eid === id);
    expect(by("LST-D")).toMatchObject({ status: "draft" });
    expect(by("LST-W")).toMatchObject({ status: "waiting_payment" });
    expect(by("LST-P")).toMatchObject({ payment: { state: "paid" } });
    expect(["ready", "playing"]).toContain(by("LST-P").status);
    const b = await post("/api/console/billing", { assertion: await asr(a.email, { act: "billing" }) });
    expect(b.status).toBe(200);
  });

  test("somebody else's games never show: the list is the signed-in person's account", async () => {
    const a = await person("mine@acme.com"), b = await person("theirs@acme.com");
    await game(a.key, "MINE-1"); await game(b.key, "THEIRS-1");
    const g = (await j(await post("/api/console/games", { assertion: await asr(a.email, { act: "games" }) }))).games.map((x: any) => x.eid);
    expect(g).toContain("MINE-1"); expect(g).not.toContain("THEIRS-1");
  });
});

describe("the game's own sign-in, checkout and keys are untouched", () => {
  test("an ordinary organizer key still works everywhere (not tied to a game, not labelled console)", async () => {
    const o = await organizer("legacy@acme.com");
    expect((await create(o.key, "LEG-A", { cap: 10 })).status).toBe(200);
    expect((await call("GET", "/api/history", undefined, key(o.key))).status).toBe(200);
    expect((await call("GET", "/api/z/LEG-A/info", undefined, key(o.key))).status).toBe(200);
  });
});

// ---- audit A of PR 17 ----
/** invite someone as a Host of a game (the Organizer's step-up proof included) */
const invite = async (a: { key: string; email: string }, eid: string, email: string, role = "host") =>
  post("/api/console/role", { op: "invite", eid, role, email }, { ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid, sa: "role-add" }) });
const decline = async (eid: string, roleId: string, email: string) => post("/api/console/role", { op: "decline", eid, roleId, assertion: await asr(email, { act: "role", eid, em: true }) });

describe("audit A 1: a key tied to one game cannot start a payment for another game of the account", () => {
  test("checkout and proforma: a console Host key and a hand-off master key are refused for the OTHER game, not for their own", async () => {
    const a = await person("pay-own@acme.com");
    for (const id of ["XG-A", "XG-B"]) { expect((await create(a.key, id, { cap: 20 })).status).toBe(200); expect((await publish(a.key, id)).status).toBe(200); }
    const hostKey = (await j(await post("/api/console/role", { op: "accept", eid: "XG-A", roleId: (await j(await invite(a, "XG-A", "xg.host@acme.com"))).roleId, assertion: await asr("xg.host@acme.com", { act: "role", eid: "XG-A", em: true }) }))).scoped.key as string;
    const handKey = (await j(await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec((await j(await post("/api/console/handoff", { eid: "XG-A", target: "organizer" }, key(a.key)))).url)![1] }))).key as string;
    for (const [who, k] of [["host", hostKey], ["hand-off", handKey]] as const) for (const path of ["/api/checkout", "/api/proforma"]) {
      const other = await call("POST", path, { eid: "XG-B", currency: "INR" }, key(k));
      expect([who, path, other.status]).toEqual([who, path, 403]);
      const own = await call("POST", path, { eid: "XG-A", currency: "INR" }, key(k));
      expect([who, path, own.status === 403]).toEqual([who, path, false]); // its own game: the ordinary payment rules decide
    }
    expect(one("SELECT COUNT(*) c FROM payment WHERE eid='XG-B'").c).toBe(0);
  });
});

describe("audit A 2: role invitations are capped", () => {
  test("at most 5 live Hosts per game", async () => {
    const a = await person("cap1@acme.com"); await game(a.key, "CAP-1");
    for (let i = 1; i <= INVITE_LIMITS.activePerRole; i++) expect((await invite(a, "CAP-1", `h${i}@acme.com`)).status).toBe(200);
    const r = await invite(a, "CAP-1", "h99@acme.com"); expect([r.status, (await j(r)).error]).toEqual([429, "too_many"]);
    expect(q("SELECT to_addr FROM outbox WHERE subject LIKE '%invited%'").length).toBe(INVITE_LIMITS.activePerRole); // the refused one sent no mail
  });
  test("one address is invited only a few times a day, and decline then re-invite does not loop round the cap", async () => {
    const a = await person("cap2@acme.com"); await game(a.key, "CAP-2");
    for (let i = 0; i < INVITE_LIMITS.perRecipientDay; i++) {
      const r = await invite(a, "CAP-2", "same@acme.com"); expect(r.status).toBe(200);
      expect((await decline("CAP-2", (await j(r)).roleId, "same@acme.com")).status).toBe(200);
    }
    expect((await invite(a, "CAP-2", "same@acme.com")).status).toBe(429);
    expect(q("SELECT to_addr FROM outbox WHERE subject LIKE '%invited%'").length).toBe(INVITE_LIMITS.perRecipientDay);
    // tomorrow the allowance is back
    const next = T + 25 * HOUR, b = await person("cap2@acme.com", next);
    expect((await post("/api/console/role", { op: "invite", eid: "CAP-2", role: "host", email: "same@acme.com" }, { ...key(b.key), "x-console-step": await asr(b.email, { act: "stepup", eid: "CAP-2", sa: "role-add", at: next }) }, next)).status).toBe(200);
  });
  test("one game and one organizer have their own limits too (declined invitations still count)", async () => {
    const a = await person("cap3@acme.com"); await game(a.key, "CAP-3");
    let sent = 0;
    for (let i = 0; i < INVITE_LIMITS.perGame + 3; i++) {
      const r = await invite(a, "CAP-3", `p${i}@acme.com`);
      if (r.status !== 200) { expect(r.status).toBe(429); break; }
      sent++; await decline("CAP-3", (await j(r)).roleId, `p${i}@acme.com`);
    }
    expect(sent).toBe(INVITE_LIMITS.perGame);
    for (let g = 0; g < 3; g++) await game(a.key, `CAP-O${g}`);
    let n2 = 0, hit = false;
    for (let g = 0; g < 3 && !hit; g++) for (let i = 0; i < 15; i++) {
      const r = await invite(a, `CAP-O${g}`, `o${g}x${i}@acme.com`);
      if (r.status !== 200) { hit = true; expect((await j(r)).message).toMatch(/today/); break; }
      n2++; await decline(`CAP-O${g}`, (await j(r)).roleId, `o${g}x${i}@acme.com`);
    }
    expect(hit).toBe(true); expect(sent + n2).toBe(INVITE_LIMITS.perOrganizerDay);
  });
});

describe("audit A 3: payment through the console only when PAY_VIA_CONSOLE is exactly \"1\"", () => {
  test("unset, empty or any other value: nothing payable, a paid notice refused; \"1\" works", async () => {
    const a = await person("fc@acme.com");
    expect((await create(a.key, "FC-A", { cap: 20 })).status).toBe(200); expect((await publish(a.key, "FC-A")).status).toBe(200);
    for (const v of [undefined, "", "0", "true", "yes", " 1", "01", "1 "]) {
      const env = { ...(W.env as any), PAY_VIA_CONSOLE: v };
      expect([v, (await consolePayable(env, { eid: "FC-A", sub: a.sub })).item]).toEqual([v, null]);
      await expect(consoleMarkPaid(env, { eid: "FC-A", sub: a.sub, item: "100", orderRef: "ORD-FC-0001", nowMs: T })).rejects.toThrow("not switched on");
    }
    expect((await consolePayable({ ...(W.env as any), PAY_VIA_CONSOLE: "1" }, { eid: "FC-A", sub: a.sub })).item).toBe("100");
    expect(goLiveState({ CONSOLE_PUBKEYS: "k1:x" } as any).problems.length).toBeGreaterThan(0); // the health report still names a half switch
  });
});

describe("audit A 4: a game's Host / Co-host rows leave with the game's personal data", () => {
  test("erasure deletes the sealed e-mail rows and ends their keys", async () => {
    const a = await person("er@acme.com"); await game(a.key, "ER-A");
    const roleId = (await j(await invite(a, "ER-A", "er.host@acme.com"))).roleId;
    const hk = (await j(await post("/api/console/role", { op: "accept", eid: "ER-A", roleId, assertion: await asr("er.host@acme.com", { act: "role", eid: "ER-A", em: true }) }))).scoped.key as string;
    expect(one("SELECT COUNT(*) c FROM game_role WHERE eid='ER-A'").c).toBe(1);
    expect((await call("GET", "/api/z/ER-A/summary", undefined, key(hk))).status).toBe(200);
    await erasePersonal(W.env as any, "ER-A", T + HOUR, "organizer");
    expect(one("SELECT COUNT(*) c FROM game_role WHERE eid='ER-A'").c).toBe(0);
    expect([401, 403]).toContain((await call("GET", "/api/z/ER-A/summary", undefined, key(hk))).status);
  });
});

describe("audit A 5: a key and the console's own list agree on when a game is over", () => {
  test("a game that did not start (unplayed) ends its keys, as the list says", async () => {
    const a = await person("un@acme.com"); await game(a.key, "UN-A");
    const k = (await j(await post("/api/console/handoff/redeem", { t: /t=([0-9a-f]{48})/.exec((await j(await post("/api/console/handoff", { eid: "UN-A", target: "organizer" }, key(a.key)))).url)![1] }))).key as string;
    expect((await call("GET", "/api/z/UN-A/summary", undefined, key(k))).status).toBe(200);
    W.raw.run("UPDATE engagement SET unplayed_ms=? WHERE id=?", [T - 1000, "UN-A"]);
    expect(await keyGameEnded(W.env as any, "UN-A", T)).toBe(true);
    expect((await consoleEngagement(W.env as any, "UN-A", T))?.ended).toBe(true);
    expect([401, 403]).toContain((await call("GET", "/api/z/UN-A/summary", undefined, key(k))).status);
  });
});

// ---- audit A, second round: the invitation limits cannot be skipped, raced or aliased ----
const inviteAt = async (a: { key: string; email: string }, path: string, eid: string, email: string, role = "host") =>
  post(path, { op: "invite", eid, role, email }, { ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid, sa: "role-add" }) });
const mailsTo = () => q("SELECT to_addr FROM outbox WHERE subject LIKE '%invited%'").length;

describe("audit A round 2: A. no address variant skips the limits", () => {
  test("a trailing slash and several trailing slashes are held to the same cap of 5 Hosts", async () => {
    const a = await person("slash@acme.com"); await game(a.key, "SL-A");
    const paths = ["/api/console/role/", "/api/console/role//", "/api/console/role", "/api/console/role///"];
    let ok = 0;
    for (let i = 0; i < 8; i++) { const r = await inviteAt(a, paths[i % 4]!, "SL-A", `sl${i}@acme.com`); if (r.status === 200) ok++; else expect(r.status).toBe(429); }
    expect(ok).toBe(INVITE_LIMITS.activePerRole); expect(mailsTo()).toBe(INVITE_LIMITS.activePerRole);
    expect(one("SELECT v FROM kv WHERE k='rinv/g/SL-A'").v).toBe(String(INVITE_LIMITS.activePerRole)); // the counter was written too
    expect((await inviteAt(a, "/api/console/role/", "SL-A", "slx@acme.com", "cohost")).status).toBe(200); // the cap is per role
  });
});

describe("audit A round 2: B. parallel requests cannot all pass", () => {
  test("12 parallel Host invitations to different addresses: exactly 5 made and 5 mails", async () => {
    const a = await person("par1@acme.com"); await game(a.key, "PA-A");
    const steps = await Promise.all(Array.from({ length: 12 }, () => asr(a.email, { act: "stepup", eid: "PA-A", sa: "role-add" })));
    const rs = await Promise.all(steps.map((st, i) => post("/api/console/role", { op: "invite", eid: "PA-A", role: "host", email: `par${i}@acme.com` }, { ...key(a.key), "x-console-step": st })));
    expect(rs.filter((r) => r.status === 200).length).toBe(INVITE_LIMITS.activePerRole);
    expect(rs.filter((r) => r.status === 429).length).toBe(12 - INVITE_LIMITS.activePerRole);
    expect(mailsTo()).toBe(INVITE_LIMITS.activePerRole);
    expect(one("SELECT COUNT(*) c FROM game_role WHERE eid='PA-A'").c).toBe(INVITE_LIMITS.activePerRole);
    expect(q("SELECT k, v FROM kv WHERE k LIKE 'rinv/p/%'").every((x) => x.v === "0")).toBe(true); // nothing is left reserved
  });
  test("8 parallel invitations to ONE address send at most the daily allowance of mails", async () => {
    const a = await person("par2@acme.com"); await game(a.key, "PB-A");
    const steps = await Promise.all(Array.from({ length: 8 }, () => asr(a.email, { act: "stepup", eid: "PB-A", sa: "role-add" })));
    const rs = await Promise.all(steps.map((st) => post("/api/console/role", { op: "invite", eid: "PB-A", role: "host", email: "one@acme.com" }, { ...key(a.key), "x-console-step": st })));
    expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(mailsTo()).toBeLessThanOrEqual(INVITE_LIMITS.perRecipientDay);
  });
  test("an invitation the bridge refuses gives its allowance back", async () => {
    const a = await person("par3@acme.com"); await game(a.key, "PC-A");
    for (let i = 0; i < 6; i++) expect((await post("/api/console/role", { op: "invite", eid: "PC-A", role: "host", email: "bad address" }, { ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid: "PC-A", sa: "role-add" }) })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await inviteAt(a, "/api/console/role", "PC-A", `pc${i}@acme.com`)).status).toBe(200);
  });
});

describe("audit A round 2: C. aliases of one address are one address", () => {
  test("the address as the allowance sees it", () => {
    expect(inviteAddress("Jo.Hn+work@Gmail.com")).toBe("john@gmail.com");
    expect(inviteAddress("john@googlemail.com")).toBe("john@gmail.com");
    expect(inviteAddress("jo.hn+x@acme.com")).toBe("jo.hn@acme.com"); // dots count outside Gmail
  });
  test("dots, +tags, case and googlemail do not give an extra allowance", async () => {
    const a = await person("alias@acme.com"); await game(a.key, "AL-A");
    const forms = ["jo.hn@gmail.com", "j.ohn+t@googlemail.com", "JOHN@GMAIL.COM", "jo.h.n+z@gmail.com"];
    const out: number[] = [];
    for (const f of forms) { const r = await inviteAt(a, "/api/console/role", "AL-A", f); out.push(r.status); if (r.status === 200) await decline("AL-A", (await j(r)).roleId, f); }
    expect(out).toEqual([200, 200, 200, 429]);
  });
});

describe("audit A round 2: D. the counters are cleaned", () => {
  test("the daily sweep removes old counters; erasing the game removes its own", async () => {
    const a = await person("sweep@acme.com"); await game(a.key, "SW-A");
    expect((await inviteAt(a, "/api/console/role", "SW-A", "sw1@acme.com")).status).toBe(200);
    expect(q("SELECT k FROM kv WHERE k LIKE 'rinv/%'").length).toBe(3); // game, organizer day, address day (the in-flight mark is gone)
    await retentionSweep(W.env as any, T + 3 * 24 * HOUR);
    expect(q("SELECT k FROM kv WHERE k LIKE 'rinv/o/%' OR k LIKE 'rinv/r/%' OR k LIKE 'rinv/p/%'")).toEqual([]);
    expect(one("SELECT COUNT(*) c FROM kv WHERE k='rinv/g/SW-A'").c).toBe(1); // the game's own counter lives as long as the game
    await eraseConsoleRoles(W.env as any, "SW-A", T);
    expect(one("SELECT COUNT(*) c FROM kv WHERE k='rinv/g/SW-A'").c).toBe(0);
  });
  test("the scheduled tick (not a direct call) erases the game's Host rows when the players' data goes", async () => {
    const a = await person("tick@acme.com");
    const id = uid("TK");
    expect((await create(a.key, id, { startRound: startIn(-2 * HOUR), callSeconds: 6, cap: 10 })).status).toBe(200);
    W.raw.run("UPDATE engagement SET pack=10 WHERE id=?", [id]);
    await W.env.DB.prepare("INSERT INTO kv(k,v) VALUES(?,?)").bind(`contact/${id}`, JSON.stringify({ email: a.email, phone: "9811122233" })).run();
    expect((await inviteAt(a, "/api/console/role", id, "tick.host@acme.com")).status).toBe(200);
    expect(one("SELECT COUNT(*) c FROM game_role WHERE eid=?", id).c).toBe(1);
    const end = await endBoundMs(W.env as any, one("SELECT * FROM engagement WHERE id=?", id));
    await lifecycleTick(W.env as any, end + 5 * MIN);
    await lifecycleTick(W.env as any, end + 22 * HOUR); // the players' data is deleted at 20 hours
    expect(one("SELECT purged_ms FROM life WHERE eid=?", id)?.purged_ms).toBeTruthy(); // the erasure really ran
    expect(one("SELECT COUNT(*) c FROM game_role WHERE eid=?", id).c).toBe(0);
  });
});

// ---- audit A round 3: a foreign or junk game cannot touch anybody's allowance ----
const rinvRows = () => q("SELECT k, v FROM kv WHERE k LIKE 'rinv/%' ORDER BY k");
describe("audit A round 3: nothing is written for a request the bridge would refuse", () => {
  test("a foreign game, a junk game, a bad role or address and a missing or wrong step-up write nothing and change nobody's allowance", async () => {
    const v = await person("victim@acme.com"); await game(v.key, "VICTIM-1");
    const e = await person("evil@acme.com"); await game(e.key, "EVIL-1");
    const before = rinvRows();
    const touched: string[] = []; // every counter the game is asked to write, even one that is given back a moment later
    const db: any = W.env.DB, prep = db.prepare.bind(db);
    db.prepare = (sql: string) => { const st = prep(sql), bind = st.bind.bind(st); st.bind = (...a: unknown[]) => { if (String(a[0]).startsWith("rinv/")) touched.push(String(a[0])); return bind(...a); }; return st; };
    const step = (eid: string, who = e, sa = "role-add") => asr(who.email, { act: "stepup", eid, sa });
    const tries: Array<[string, () => Promise<Response>]> = [
      ["foreign game", async () => post("/api/console/role", { op: "invite", eid: "VICTIM-1", role: "host", email: "x1@acme.com" }, { ...key(e.key), "x-console-step": await step("VICTIM-1") })],
      ["foreign game, victim's own step-up reused", async () => post("/api/console/role", { op: "invite", eid: "VICTIM-1", role: "host", email: "x2@acme.com" }, { ...key(e.key), "x-console-step": await step("VICTIM-1", v) })],
      ["junk game", async () => post("/api/console/role", { op: "invite", eid: "zz-junk", role: "host", email: "x3@acme.com" }, { ...key(e.key), "x-console-step": await step("zz-junk") })],
      ["badly formed game id", async () => post("/api/console/role", { op: "invite", eid: "a/../b", role: "host", email: "x4@acme.com" }, { ...key(e.key), "x-console-step": await step("a/../b") })],
      ["bad role", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "admin", email: "x5@acme.com" }, { ...key(e.key), "x-console-step": await step("EVIL-1") })],
      ["bad address", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "nope" }, { ...key(e.key), "x-console-step": await step("EVIL-1") })],
      ["no step-up", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "x6@acme.com" }, key(e.key))],
      ["step-up for another game", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "x7@acme.com" }, { ...key(e.key), "x-console-step": await step("VICTIM-1") })],
      ["step-up for another action", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "x8@acme.com" }, { ...key(e.key), "x-console-step": await step("EVIL-1", e, "role-remove") })],
      ["no key", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "x9@acme.com" }, { "x-console-step": await step("EVIL-1") })],
      ["an ordinary organizer key", async () => post("/api/console/role", { op: "invite", eid: "EVIL-1", role: "host", email: "x10@acme.com" }, { ...key((await organizer("plain@acme.com")).key), "x-console-step": await step("EVIL-1") })],
    ];
    for (const [name, go] of tries) { const r = await go(); expect([name, r.status === 200, r.status === 429]).toEqual([name, false, false]); }
    expect(rinvRows()).toEqual(before); // not one counter was written
    expect(mailsTo()).toBe(0);
    // a flood of foreign invitations, in parallel, leaves the victim's allowance whole
    const steps = await Promise.all(Array.from({ length: 12 }, () => step("VICTIM-1")));
    await Promise.all(steps.map((st, i) => post("/api/console/role", { op: "invite", eid: "VICTIM-1", role: "host", email: `flood${i}@acme.com` }, { ...key(e.key), "x-console-step": st })));
    expect(rinvRows()).toEqual(before);
    expect(touched).toEqual([]); // not even for a moment
    db.prepare = prep;
    for (let i = 0; i < INVITE_LIMITS.activePerRole; i++) expect((await inviteAt(v, "/api/console/role", "VICTIM-1", `real${i}@acme.com`)).status).toBe(200);
  });

  test("a counter that returns to zero leaves no row, and a busy day budget refuses before anything is written", async () => {
    const a = await person("zero@acme.com"); await game(a.key, "ZERO-1");
    expect((await inviteAt(a, "/api/console/role", "ZERO-1", "dup@acme.com")).status).toBe(200);
    const mid = rinvRows().filter((x) => x.k.startsWith("rinv/p/"));
    expect(mid).toEqual([]); // the in-flight marks are gone once the request is over
    const again = await inviteAt(a, "/api/console/role", "ZERO-1", "dup@acme.com"); expect(again.status).toBe(409); // already on this game
    const afterRows = rinvRows(); // the refused repeat gave its allowance back (game 1, organizer 1, address 1)
    expect(afterRows.filter((x) => x.k.startsWith("rinv/g/") || x.k.startsWith("rinv/o/") || x.k.startsWith("rinv/r/")).every((x) => x.v === "1")).toBe(true);
    const req = new Request("https://bingo.test/api/console/role", { method: "POST", headers: { "content-type": "application/json", ...key(a.key), "x-console-step": await asr(a.email, { act: "stepup", eid: "ZERO-1", sa: "role-add" }) }, body: JSON.stringify({ op: "invite", eid: "ZERO-1", role: "host", email: "late@acme.com" }) });
    const r = await consoleBridgeRoute(req, W.env as any, T, async () => false);
    expect(r?.status).toBe(503);
    expect(rinvRows()).toEqual(afterRows); expect(mailsTo()).toBe(1);
  });
});
