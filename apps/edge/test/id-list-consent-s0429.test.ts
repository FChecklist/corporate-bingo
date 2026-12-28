// Project CORP_TAMBOLA, 29 Dec 2026. REG-S0429: adding a list of IDs records the sentence that is shown: "I am allowed to use these IDs for this game. The people have been told."
// Games that take names or mobile numbers, and a page that has not shown the ID sentence, keep the old record.
import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
setDefaultTimeout(60_000);
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { handle } from "./with-terms";
import { handle as realHandle } from "../src/worker";
import { CONSENT_VERSION, ID_LIST_CONSENT_VERSION } from "../src/consent";
import TEXT from "../src/consent-text.json";
import { makeD1 } from "./d1-sqlite";

const SENTENCE = "I am allowed to use these IDs for this game. The people have been told.";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const T = Date.UTC(2026, 11, 30, 10, 0, 0);
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;
let env: any; let ip = 0;
const realFetch = globalThis.fetch;
beforeEach(() => {
  const d = makeD1();
  env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "1000000", PUBLIC_ORIGIN: "https://game.test", PHONE_SALT: "salt", DATA_KEY: "a-test-only-key" };
  (globalThis as any).fetch = async () => new Response("{}", { status: 200 });
});
afterEach(() => { globalThis.fetch = realFetch; });
const call = (method: string, path: string, body?: unknown, key?: string, h: typeof handle = handle) =>
  h(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(key ? { "x-organizer": key } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, T);
const setup = async (verify: "id" | "mobile") => {
  const st = (await (await handle(new Request("http://x/api/start", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `8.8.8.${++ip}` }, body: JSON.stringify({ email: `idl${ip}@demo-test.invalid` }) }), env, T)).json()) as any;
  const master = st.token as string;
  expect((await call("POST", "/api/z", { id: "IDL-1", startRound: roundAt(T) + 1200, callSeconds: 12, cap: 100, whoCanJoin: "list" }, master)).status).toBe(200);
  expect((await call("POST", "/api/z/IDL-1/publish", { email: `idl${ip}@demo-test.invalid`, phone: "98765 43210" }, master)).status).toBe(200);
  expect((await call("PATCH", "/api/z/IDL-1/settings", { verify }, master)).status).toBe(200);
  return master;
};
const records = async () => (await env.DB.prepare("SELECT version, text_hash FROM consent_log WHERE kind='K6'").all()).results as { version: string; text_hash: string }[];
const add = (master: string, people: unknown[], v: string) => call("POST", "/api/z/IDL-1/people", { people, consent: { v, boxes: ["A"], notice: true } }, master, realHandle as typeof handle);

describe("REG-S0429: the ID-list agreement", () => {
  test("the page shows exactly the sentence that is hashed, and sends the new version with it", () => {
    const win: any = {};
    const doc = { getElementById: () => ({}), createElement: () => ({}), head: { appendChild() {} } };
    new Function("window", "document", readFileSync(new URL("../../web/public/consent.js", import.meta.url), "utf8"))(win, doc);
    const C = win.CBConsent;
    expect(C.text.K6ID.A).toBe(SENTENCE);
    expect((TEXT as any).K6ID.A).toBe(SENTENCE);
    expect(C.html("K6ID")).toContain(`data-cbc-text="K6ID">${SENTENCE}</p>`);
    expect(C.html("K6ID")).toContain('data-cbc="K6"'); // the add button is wired by the K6 point
    expect(C.payload(null, "K6ID")).toMatchObject({ v: ID_LIST_CONSENT_VERSION, boxes: ["A"] });
    expect(C.payload(null, "K6").v).toBe(CONSENT_VERSION);
    expect(C.text.K6.A).toBe("I am allowed to use these names and numbers for this game. The people have been told."); // old text untouched
  });
  test("an ID game records the ID sentence", async () => {
    const m = await setup("id");
    expect((await add(m, [{ empId: "A-1101" }], ID_LIST_CONSENT_VERSION)).status).toBe(200);
    expect(await records()).toEqual([{ version: ID_LIST_CONSENT_VERSION, text_hash: sha(SENTENCE) }]);
  });
  test("an ID game keeps the old record when the page did not show the ID sentence", async () => {
    const m = await setup("id");
    expect((await add(m, [{ empId: "A-1101" }], CONSENT_VERSION)).status).toBe(200);
    const r = await records();
    expect(r.map((x) => x.version)).toEqual([CONSENT_VERSION]);
    expect(r[0]!.text_hash).not.toBe(sha(SENTENCE));
  });
  test("a game that takes mobile numbers keeps the old wording whatever is sent", async () => {
    const m = await setup("mobile");
    expect((await add(m, [{ name: "Asha", phone: "9810000001" }], ID_LIST_CONSENT_VERSION)).status).toBe(200);
    const r = await records();
    expect(r.map((x) => x.version)).toEqual([CONSENT_VERSION]);
    expect(r[0]!.text_hash).not.toBe(sha(SENTENCE));
  });
});
