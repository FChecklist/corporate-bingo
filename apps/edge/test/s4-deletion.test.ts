// Project CORP_TAMBOLA. Change CHG-CORP_TAMBOLA-20261230-S4ERASE (30 Dec 2026). Deleting participant data:
//   a finished game's report e-mail goes out before a deletion by hand; the deletion is written in the game's log; the deletion e-mail is tried again until it goes.
// FALSIFIED BY: a delete or account closing that succeeds while the report is unsent, no log row, or a failed deletion e-mail that is never sent again.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { withDevice } from "./device";
import { endBoundMs, lifecycleTick, personalDeleteAt, PURGE_AFTER_MS } from "../src/lifecycle";
import { noticePass } from "../src/cancel";
import { makeD1 } from "./d1-sqlite";

const T = Date.UTC(2026, 9, 1, 10, 0, 0), MIN = 60_000, START = T + 3 * 3_600_000;
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;
const realFetch = globalThis.fetch;
let env: any, raw: ReturnType<typeof makeD1>["raw"], mailUp: boolean, sent: { to: string; subject: string }[];

beforeEach(() => {
  const d = makeD1(); raw = d.raw; mailUp = true; sent = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    if (!String(url).startsWith("https://api.resend.com/")) return new Response("{}", { status: 404 });
    if (!mailUp) return new Response("{}", { status: 500 });
    const b = JSON.parse(init.body); sent.push({ to: [b.to].flat()[0], subject: b.subject });
    return new Response(JSON.stringify({ id: "m" + sent.length }));
  };
  env = { DB: d.db, TEST_OPEN_JOIN: "1", ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "https://games.test", OWNER_EMAIL: "owner@platform.test", RESEND_API_KEY: "re_test" };
});
afterEach(() => { globalThis.fetch = realFetch; });

const call = (method: string, path: string, body?: unknown, key?: string, now = T) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(key ? { "x-organizer": key } : {}) }, body: withDevice(method, path, body) }), env as Env, now);
const count = (sql: string) => (raw.prepare(sql).get() as any).c as number;
const people = () => count("SELECT COUNT(*) AS c FROM participant WHERE eid='DEL-1'");
const owed = () => count("SELECT COUNT(*) AS c FROM kv WHERE k='delnotice/DEL-1'");
const notices = () => sent.filter((m) => /personal data has been deleted/.test(m.subject));
const tick = (now: number) => lifecycleTick(env, now);

/** A published, paid game with two people in it; returns the Organizer's key and the game's scheduled end. */
async function playedGame() {
  const s = (await (await call("POST", "/api/start", { email: "boss@acme.com" })).json()) as any;
  const key = s.token as string;
  expect((await call("POST", "/api/z", { id: "DEL-1", startRound: roundAt(START), callSeconds: 9, cap: 30 }, key)).status).toBe(200);
  expect((await call("POST", "/api/z/DEL-1/publish", { email: "boss@acme.com", phone: "9876543210" }, key)).status).toBe(200);
  raw.prepare("UPDATE engagement SET pack=100 WHERE id='DEL-1'").run();
  for (const phone of ["9876500001", "9876500002"]) expect((await call("POST", "/api/z/DEL-1/join", { phone, name: "Guest" })).status).toBe(200);
  const end = await endBoundMs(env, raw.prepare("SELECT * FROM engagement WHERE id='DEL-1'").get() as any);
  return { key, end };
}

describe("a finished game is not deleted before its report e-mail has gone", () => {
  test("the delete button and account closing wait; once the report has gone, the delete works and is logged", async () => {
    const { key, end } = await playedGame();
    mailUp = false;
    for (let i = 1; i <= 4; i++) await tick(end + i * 5 * MIN);
    const no = await call("POST", "/api/z/DEL-1/erase", {}, key, end + 30 * MIN);
    expect(no.status).toBe(409);
    expect(((await no.json()) as any).code).toBe("report-not-sent");
    const close = await call("POST", "/api/org/close", { confirm: true }, key, end + 31 * MIN);
    expect(close.status).toBe(409);
    expect(((await close.json()) as any).code).toBe("report-not-sent");
    expect(people()).toBe(2);
    mailUp = true;
    for (let i = 0; i < 4; i++) await tick(end + (40 + i * 5) * MIN);
    expect((raw.prepare("SELECT report_ms FROM life WHERE eid='DEL-1'").get() as any).report_ms).not.toBeNull();
    const yes = await call("POST", "/api/z/DEL-1/erase", {}, key, end + 70 * MIN);
    expect(yes.status).toBe(200);
    expect(people()).toBe(0);
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE chain='DEL-1' AND event='participant_data_deleted'")).toBe(1);
  });
});

describe("the deletion e-mail is tried again until it goes", () => {
  test("a failed send stays owed, is sent later to the Organizer once, and is not sent again", async () => {
    const { end } = await playedGame();
    mailUp = false;
    const due = personalDeleteAt(end) + 5 * MIN;
    await tick(due);
    expect(people()).toBe(0);
    expect(owed()).toBe(1);
    expect(count("SELECT COUNT(*) AS c FROM audit_log WHERE chain='DEL-1' AND event='participant_data_deleted'")).toBe(1);
    mailUp = true;
    await tick(due + MIN); // too soon for the next try
    expect(notices().length).toBe(0);
    await tick(due + 10 * MIN);
    expect(notices().map((m) => m.to)).toEqual(["boss@acme.com"]);
    expect(owed()).toBe(0);
    await tick(due + 60 * MIN);
    expect(notices().length).toBe(1);
  });
});

describe("an early delete does not switch off the automatic deletion", () => {
  test("people who register after a delete made before the game is over are deleted by the job", async () => {
    const { key, end } = await playedGame();
    expect((await call("POST", "/api/z/DEL-1/erase", {}, key)).status).toBe(200);
    expect(people()).toBe(0);
    expect(count("SELECT COUNT(*) AS c FROM life WHERE eid='DEL-1' AND purged_ms IS NOT NULL")).toBe(0);
    expect((await call("POST", "/api/z/DEL-1/join", { phone: "9876500003", name: "Later" })).status).toBe(200);
    expect(people()).toBe(1);
    await tick(personalDeleteAt(end) + 5 * MIN);
    expect(people()).toBe(0);
  });
  test("a row that appears after a finished game was deleted goes too, once it is as old as the deletion wait", async () => {
    const { key, end } = await playedGame();
    for (let i = 1; i <= 4; i++) await tick(end + i * 5 * MIN);
    expect((await call("POST", "/api/z/DEL-1/erase", {}, key, end + 30 * MIN)).status).toBe(200);
    const late = end + 60 * MIN;
    raw.prepare("INSERT INTO participant(eid,pid,phone_hash,joined_ms) VALUES('DEL-1','late','late-hash',?)").run(late);
    await tick(late + PURGE_AFTER_MS - MIN);
    expect(people()).toBe(1);
    await tick(late + PURGE_AFTER_MS + MIN);
    expect(people()).toBe(0);
  });
});

describe("the deletion e-mail has a limit and is never sent twice at once", () => {
  const tried = () => count("SELECT COUNT(*) AS c FROM outbox WHERE to_addr='boss@acme.com' AND subject LIKE '%personal data has been deleted%'");
  test("after 8 failed tries the note is dropped", async () => {
    const { end } = await playedGame();
    mailUp = false;
    for (let i = 0; i < 9; i++) await tick(personalDeleteAt(end) + 5 * MIN + i * 7 * 60 * MIN);
    expect(tried()).toBe(8);
    expect(owed()).toBe(0);
  });
  test("two jobs running together send one e-mail", async () => {
    const { end } = await playedGame();
    mailUp = false;
    const due = personalDeleteAt(end) + 5 * MIN;
    await tick(due);
    mailUp = true;
    await Promise.all([noticePass(env, due + 10 * MIN), noticePass(env, due + 10 * MIN)]);
    expect(notices().length).toBe(1);
  });
});
