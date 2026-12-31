// Project CORP_TAMBOLA, Bingo 1.13.3, change CHG-CORP_TAMBOLA-20261229-S4QUEUE: legal hold on deletion, 365-day limit on "seen" records, read-only help, the claim wording.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Env, retentionSweep } from "../src/worker";
import { HELP_URL, helpFor, resetHelpCache } from "../src/ai-help";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { withDevice } from "./device";

const T = Date.UTC(2026, 9, 1, 10, 0, 0), DAY = 86_400_000;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
let env: any, raw: any;
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...headers }, body: withDevice(method, path, body) }), env as Env, now);
const count = (sql: string) => (raw.query(sql).get() as any).c as number;
const kv = (k: string, v: string) => raw.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").run(k, v);

beforeEach(() => { const d: any = makeD1(); raw = d.raw; env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "100000", PUBLIC_ORIGIN: "https://game.test", DATA_KEY: "test-data-key", INBOUND_SECRET: "in-secret" }; resetHelpCache(); });

async function organizer() {
  const x = (await (await call("POST", "/api/start", { email: "boss@acme.com" }, { "cf-connecting-ip": "1.1.1.1" })).json()) as any;
  const org = (raw.query("SELECT org FROM organizer_key WHERE kind='master'").get() as any).org as string;
  return { token: x.token as string, aiKey: x.aiKey as string, org };
}
/** A draft game with one stored "personal" record (the seats base), and a legal hold on it. */
function heldGame(org: string, id: string) {
  raw.prepare("INSERT INTO engagement(id,start_round,call_seconds,cap,created_ms,org,closed,pack,tickets,config,is_test) VALUES(?,?,12,100,?,?,0,0,1,'{}',0)").run(id, 999_999_999, T, org);
  kv(`seats-base/${id}`, "1"); kv(`contact/${id}`, JSON.stringify({ email: "boss@acme.com" }));
  raw.prepare("INSERT INTO legal_hold(eid,at_ms,note) VALUES(?,?,'test')").run(id, T);
}
const untouched = (id: string) => [count(`SELECT COUNT(*) AS c FROM engagement WHERE id='${id}'`), count(`SELECT COUNT(*) AS c FROM kv WHERE k='seats-base/${id}'`)];

describe("legal hold", () => {
  test("the Organizer's delete, draft delete and account close say it is on hold and delete nothing", async () => {
    const o = await organizer(); heldGame(o.org, "HELD-1");
    for (const [path, body] of [["/api/z/HELD-1/erase", {}], ["/api/z/HELD-1/discard", {}], ["/api/org/close", { confirm: true }]] as const) {
      const r = await call("POST", path, body, { "x-organizer": o.token });
      expect([path, r.status]).toEqual([path, 423]);
      expect(((await r.json()) as any).error).toMatch(/on hold/);
      expect(untouched("HELD-1")).toEqual([1, 1]);
    }
    expect(count("SELECT COUNT(*) AS c FROM organizer_key")).toBeGreaterThan(0);
  });
  test("a deletion confirmed by e-mail says it is on hold and deletes nothing", async () => {
    const o = await organizer(); heldGame(o.org, "HELD-2");
    kv("delreq/HELD-2", JSON.stringify({ c: sha("delcode|HELD-2|123456"), x: T + 600_000, t: T }));
    const r = await call("POST", "/api/inbound-email", { from: "boss@acme.com", subject: "delete", text: "HELD-2 123456" }, { "x-inbound-secret": "in-secret" });
    expect(((await r.json()) as any).action).toBe("on-hold");
    expect(untouched("HELD-2")).toEqual([1, 1]);
  });
});

describe("legal hold: a participant's data deleted by the Organizer (forget)", () => {
  test("says it is on hold and deletes nothing", async () => {
    const o = await organizer(); heldGame(o.org, "HELD-3");
    const r = await call("POST", "/api/z/HELD-3/forget", { phone: "9844444444", seat: 1 }, { "x-organizer": o.token });
    expect(r.status).toBe(423);
    expect(((await r.json()) as any).code).toBe("legal-hold");
    expect(untouched("HELD-3")).toEqual([1, 1]);
  });
});

describe("no date is left behind for a 'seen' value that was dropped", () => {
  test("a value pushed out of a full list takes its date with it", async () => {
    const o = await organizer(), id = sha("key|" + o.aiKey).slice(0, 10);
    const c = Array.from({ length: 40 }, (_, i) => "K" + i);
    kv(`seen/${id}`, JSON.stringify({ c, p: [], u: [], at: Object.fromEntries(c.map((v) => ["c:" + v, T - DAY])) }));
    expect((await call("GET", `/ai/${o.aiKey}/start`, undefined, { "cf-ipcountry": "IN" })).status).toBe(200);
    const s = JSON.parse((raw.query("SELECT v FROM kv WHERE k=?").get(`seen/${id}`) as any).v);
    expect([s.c.length, s.c.includes("K0"), s.c.includes("IN"), "c:K0" in s.at, s.at["c:IN"]]).toEqual([40, false, true, false, T]);
  });
  test("the sweep removes dates whose value is in no list, even when nothing is old", async () => {
    raw.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test) VALUES(?,'o1','ai',0,?,0)").run("orphan0000".padEnd(64, "0"), T - DAY);
    kv("seen/orphan0000", JSON.stringify({ c: ["IN"], p: [], u: [], at: { "c:IN": T - DAY, "p:9.9.9": T - 400 * DAY } }));
    await retentionSweep(env as Env, T);
    expect(JSON.parse((raw.query("SELECT v FROM kv WHERE k='seen/orphan0000'").get() as any).v).at).toEqual({ "c:IN": T - DAY });
  });
});

describe("'seen' records are kept at most 365 days, also for live keys", () => {
  test("old entries go, newer ones stay, an emptied record is removed", async () => {
    const key = (h: string, created: number) => raw.prepare("INSERT INTO organizer_key(hash,org,kind,revoked,created_ms,is_test) VALUES(?,'o1','ai',0,?,0)").run(h.padEnd(64, "0"), created);
    key("mixed00000", T - 500 * DAY); key("oldlegacy0", T - 400 * DAY); key("newlegacy0", T - 10 * DAY);
    kv("seen/mixed00000", JSON.stringify({ c: ["IN", "US"], p: ["1.1.1"], u: ["mozilla"], at: { "c:IN": T - 366 * DAY, "c:US": T - DAY, "p:1.1.1": T - 400 * DAY, "u:mozilla": T - 2 * DAY } }));
    kv("seen/oldlegacy0", JSON.stringify({ c: ["IN"], p: ["2.2.2"], u: ["curl"] })); kv("seen/newlegacy0", JSON.stringify({ c: ["IN"], p: ["3.3.3"], u: ["curl"] }));
    kv("alert/mixed00000", String(T - 366 * DAY)); kv("alert/newlegacy0", String(T - DAY));
    await retentionSweep(env as Env, T);
    const get = (k: string) => { const r = raw.query("SELECT v FROM kv WHERE k=?").get(k) as any; return r ? JSON.parse(r.v) : null; };
    expect(get("seen/mixed00000")).toEqual({ c: ["US"], p: [], u: ["mozilla"], at: { "c:US": T - DAY, "u:mozilla": T - 2 * DAY } });
    expect(get("seen/oldlegacy0")).toBeNull();
    expect(get("seen/newlegacy0").p).toEqual(["3.3.3"]);
    expect(get("alert/mixed00000")).toBeNull();
    expect(get("alert/newlegacy0")).toBe(T - DAY);
  });
});

describe("read-only help", () => {
  const real = globalThis.fetch;
  const list = { version: "t", prices: [], entries: [
    { id: "a", tag: "roles", variants: ["how do I add a co-host"], answer: "The Organizer adds co-hosts from the team page. See https://evil.test/x <b>now</b>" },
    { id: "b", tag: "player", variants: ["how do I claim my prize as a player"], answer: "GUEST ONLY" },
  ] };
  let asked: string[] = [];
  beforeEach(() => { asked = []; globalThis.fetch = (async (u: any) => { asked.push(String(u)); return new Response(JSON.stringify(list)); }) as any; });
  afterEach(() => { globalThis.fetch = real; });
  test("answers from the fetched list, cleaned and cached; guest entries are left out", async () => {
    const h = await helpFor("add a co-host", T);
    expect(h.matches.length).toBe(1);
    expect(h.matches[0]!.answer).not.toMatch(/https|<b>/);
    expect((await helpFor("claim my prize as a player", T + 1000)).matches).toEqual([]);
    expect(asked).toEqual([HELP_URL]);
  });
  test("fails gracefully", async () => {
    globalThis.fetch = (async () => { throw new Error("down"); }) as any;
    const h = await helpFor("add a co-host", T);
    expect([h.ok, h.matches.length]).toEqual([false, 0]);
  });
  test("the AI link serves it for reading only", async () => {
    const o = await organizer();
    const r = await call("GET", `/ai/${o.aiKey}/help?q=add%20a%20co-host`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("team page");
    expect((await call("GET", `/ai/${o.aiKey}/help?_method=POST&_body=%7B%7D`)).status).toBe(200); // still only reads: the words after ? are ignored apart from q
    expect(asked.every((u) => u === HELP_URL)).toBe(true);
  });
});

describe("the claim rule is on the screens", () => {
  const pub = (f: string) => readFileSync(new URL("../../web/public/" + f, import.meta.url), "utf8");
  const RULE = "Housie and Bingo: you must press Claim to win. Only a claim pressed in time is considered. A completed pattern that nobody claims has no winner. Lucky Draw: no claim is needed. The software draws the winners.";
  test("game pages, the join screen and the Claim button", () => {
    for (const f of ["index.html", "how-it-works.html"]) expect(pub(f)).toContain(RULE);
    expect(pub("z.js")).toContain(RULE);
    expect(pub("z.js")).toContain("Press Claim to win");
  });
});
