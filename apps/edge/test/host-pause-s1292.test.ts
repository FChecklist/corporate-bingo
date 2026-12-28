// Project CORP_TAMBOLA (Corporate Bingo), version 1.12.0, 29 Dec 2026. REG-S1292: a Host pauses and resumes with their own key, approved by the Organizer.
// Run through the real Worker: who may approve, what the Host key may sign, which games have it, and that open phones follow.
import { beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
setDefaultTimeout(60_000);
import { type Env } from "../src/worker";
import { handle } from "./with-terms";
import { makeD1 } from "./d1-sqlite";
import { HOST_PAUSE_FROM_MS } from "../src/hostpause";
import { nextMessage, pausedAt, publicKeyFromSecret, readPublished, resolveControl, cfgOf, signControlWithSecret, type ControlAction, type KV } from "../../../packages/beacon/src/control";
import { PhoneRuntime } from "../../../packages/beacon/src/phone-runtime";

const NEW = HOST_PAUSE_FROM_MS + 3_600_000, OLD = HOST_PAUSE_FROM_MS - 3_600_000;
const roundAt = (ms: number) => Math.floor((ms / 1000 - 1692803367) / 3) + 1;
const ORG = "11".repeat(32), HOST = "22".repeat(32), HOST2 = "33".repeat(32);
let env: Env; let raw: ReturnType<typeof makeD1>["raw"]; let ip = 0;
const call = (method: string, path: string, body?: unknown, key?: string, now = NEW) =>
  handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", "cf-connecting-ip": "4.4.4.4", ...(key ? { "x-organizer": key } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, now);
const j = async (r: Response) => (await r.json()) as any;
const kv = (): KV => ({ get: async (k) => (raw.query("SELECT v FROM kv WHERE k=?").get(k) as any)?.v ?? null, put: async () => {} });
beforeEach(() => {
  const d = makeD1(); raw = d.raw;
  env = { DB: d.db, ORGANIZER_SECRET: "plat", RUNNER_KEY: "test-runner-key-test-runner-key-test0000", DAILY_WRITE_BUDGET: "100000", PUBLIC_ORIGIN: "http://x", TEST_MODE: "1", DATA_KEY: "a-test-only-key", PHONE_SALT: "salt" } as unknown as Env;
});

/** An Organizer, one Host and one game made at `now`, with the Organizer's key registered. */
const setup = async (now: number, id: string) => {
  const master = (await j(await handle(new Request("http://x/api/start", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `3.3.3.${++ip}` }, body: JSON.stringify({ email: `boss${ip}@acme.com` }) }), env, now))).token as string;
  expect((await call("POST", "/api/z", { id, startRound: roundAt(now) + 2400, callSeconds: 12, cap: 100 }, master, now)).status).toBe(200);
  const host = (await j(await call("POST", "/api/org/host", { label: "Priya", email: "p@acme.com", mobile: "9876500001" }, master, now))).hostKey as string;
  expect((await call("PUT", `/api/z/${id}/control/key`, { publicKey: publicKeyFromSecret(ORG) }, master, now)).status).toBe(200);
  return { master, host };
};
const send = async (id: string, secret: string, action: ControlAction, now: number) => {
  const f = (await readPublished(kv(), id))!;
  return call("POST", `/api/z/${id}/control`, { message: signControlWithSecret(secret, nextMessage(f, roundAt(now), { action, ...(action === "pause" ? { pauseForRounds: 600 } : {}) })) }, undefined, now);
};

describe("REG-S1292: the Host's own pause key", () => {
  test("offered by the Host, approved only by the Organizer, then it pauses and resumes and nothing else", async () => {
    const { master, host } = await setup(NEW, "HP-1");
    expect(await j(await call("GET", "/api/z/HP-1/info", undefined, master))).toMatchObject({ hostPause: true });
    expect(await j(await call("GET", "/api/z/HP-1/info", undefined, host))).toMatchObject({ hostPause: true });
    expect((await j(await call("GET", "/api/z/HP-1/info"))).hostPause).toBeUndefined(); // players are told nothing about keys
    expect((await send("HP-1", HOST, "pause", NEW)).status).toBe(403); // not approved yet
    expect((await call("POST", "/api/z/HP-1/control/hostoffer", { publicKey: publicKeyFromSecret(HOST) }, host)).status).toBe(200);
    expect((await call("PUT", "/api/z/HP-1/control/hostkey", { publicKey: publicKeyFromSecret(HOST) }, host)).status).toBe(403); // a Host cannot approve themself
    const offer = (await j(await call("GET", "/api/z/HP-1/control/hostoffer", undefined, master))).offer.publicKey;
    expect((await call("PUT", "/api/z/HP-1/control/hostkey", { publicKey: offer }, master)).status).toBe(200);
    expect((await send("HP-1", HOST, "stop", NEW)).status).toBe(403); // never ends the game
    expect((await send("HP-1", HOST, "pause", NEW)).status).toBe(200);
    expect((await send("HP-1", HOST, "resume", NEW + 120_000)).status).toBe(200);
    const f = (await readPublished(kv(), "HP-1"))!;
    expect(f.messages.map((m) => [m.action, m.by])).toEqual([["pause", "host"], ["resume", "host"]]);
    const st = resolveControl(cfgOf(f), f.messages);
    expect(st.intervals).toHaveLength(1);
    expect(pausedAt(st, st.intervals[0]!.start)).toBe(true);
    expect(pausedAt(st, st.intervals[0]!.end)).toBe(false);
    // once used, the key stays: a different key would make phones that join later refuse the whole log
    expect((await call("POST", "/api/z/HP-1/control/hostoffer", { publicKey: publicKeyFromSecret(HOST2) }, host)).status).toBe(200);
    const swap = await call("PUT", "/api/z/HP-1/control/hostkey", { publicKey: publicKeyFromSecret(HOST2) }, master);
    expect(swap.status).toBe(409);
    expect((await j(swap)).error).toMatch(/cannot be changed/);
  });

  test("a game made before the release time stays as it was: no Host key can be approved and nothing new is told", async () => {
    const { master } = await setup(OLD, "HP-2");
    expect((await j(await call("GET", "/api/z/HP-2/info", undefined, master, OLD))).hostPause).toBeUndefined();
    const r = await call("PUT", "/api/z/HP-2/control/hostkey", { publicKey: publicKeyFromSecret(HOST) }, master, NEW); // even asked after the release
    expect(r.status).toBe(409);
    expect((await j(r)).error).toBe("A Host key is not available yet.");
    expect((await send("HP-2", HOST, "pause", NEW)).status).toBe(403);
    expect((await send("HP-2", ORG, "pause", NEW)).status).toBe(200); // the Organizer's pause is unchanged
  });

  test("a phone that opened the game before the approval learns the Host key and follows the Host's pause", async () => {
    const { master, host } = await setup(NEW, "HP-3");
    let mono = 0;
    const store = new Map<string, string>();
    const phone = new PhoneRuntime("HP-3", { mono: () => mono, store: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: string) => { store.set(k, v); } }, api: async () => j(await call("GET", "/api/z/HP-3/control")) } as any);
    const poll = async (now: number) => { mono += 100_000; await (phone as any).pollControl(roundAt(now)); };
    await poll(NEW);
    expect(phone.tracker!.cfg.hostKey).toBeUndefined();
    expect((await call("POST", "/api/z/HP-3/control/hostoffer", { publicKey: publicKeyFromSecret(HOST) }, host)).status).toBe(200);
    expect((await call("PUT", "/api/z/HP-3/control/hostkey", { publicKey: publicKeyFromSecret(HOST) }, master)).status).toBe(200);
    expect((await send("HP-3", HOST, "pause", NEW)).status).toBe(200);
    await poll(NEW + 3_000);
    expect(phone.tracker!.log.map((m) => m.action)).toEqual(["pause"]);
    expect(phone.tracker!.state.intervals).toHaveLength(1);
    expect(phone.tracker!.mode(roundAt(NEW + 3_000))).toBe("live");
  });

  const approve = async (id: string, master: string, host: string) => {
    expect((await call("POST", `/api/z/${id}/control/hostoffer`, { publicKey: publicKeyFromSecret(HOST) }, host)).status).toBe(200);
    expect((await call("PUT", `/api/z/${id}/control/hostkey`, { publicKey: publicKeyFromSecret(HOST) }, master)).status).toBe(200);
  };
  /** A message with rounds of the sender's own choosing. */
  const forge = async (id: string, secret: string, action: ControlAction, signed: number, at: number, until?: number) => {
    const f = (await readPublished(kv(), id))!;
    return call("POST", `/api/z/${id}/control`, { message: signControlWithSecret(secret, { engagementId: id, seq: f.messages.length + 1, action, atBeaconRound: at, signedAtRound: signed, ...(until === undefined ? {} : { untilRound: until }) }) }, undefined, NEW);
  };

  test("a Host cannot backdate, post-date or stretch a pause: the store checks its own clock", async () => {
    const { master, host } = await setup(NEW, "HP-4");
    await approve("HP-4", master, host);
    const now = roundAt(NEW), lead = (await readPublished(kv(), "HP-4"))!.leadRounds;
    for (const [signed, at, until] of [
      [now - 600, now - 600 + lead, undefined], // backdated: takes effect in the past
      [now - 600, now + lead, undefined], // signed long ago
      [now, now + lead + 600, undefined], // saved for later
      [now + 600, now + 600 + lead, undefined], // signed in the future
      [now, now + lead, now + lead + 28_000], // a pause of a whole day
    ] as const) {
      const r = await forge("HP-4", HOST, "pause", signed, at, until);
      expect([signed - now, at - now, r.status]).toEqual([signed - now, at - now, 422]);
      expect((await j(r)).error).toMatch(/press it again/);
    }
    expect((await readPublished(kv(), "HP-4"))!.messages).toEqual([]);
    expect((await forge("HP-4", HOST, "pause", now - 2, now - 2 + lead, now - 2 + lead + 600)).status).toBe(200); // a phone a few seconds behind is fine
  });

  test("a removed Host is refused, and what they did earlier still reads on every phone", async () => {
    const { master, host } = await setup(NEW, "HP-5");
    await approve("HP-5", master, host);
    expect((await send("HP-5", HOST, "pause", NEW)).status).toBe(200);
    const id = (await j(await call("GET", "/api/org/team", undefined, master))).hosts[0].id;
    expect((await call("POST", "/api/org/team/retire", { id }, master)).status).toBe(200);
    const r = await send("HP-5", HOST, "resume", NEW + 120_000);
    expect(r.status).toBe(403);
    expect((await j(r)).error).toMatch(/no longer on the team/);
    const f = (await readPublished(kv(), "HP-5"))!;
    expect(f.hostKey).toBe(publicKeyFromSecret(HOST));
    expect(f.messages.map((m) => m.by)).toEqual(["host"]);
    expect((await send("HP-5", ORG, "resume", NEW + 120_000)).status).toBe(200); // the Organizer goes on as before
  });

  test("a Host who opened the game first holds the main key and keeps every button, until removed", async () => {
    const { master, host } = await setup(NEW, "HP-6-0");
    expect((await call("POST", "/api/z", { id: "HP-6", startRound: roundAt(NEW) + 2400, callSeconds: 12, cap: 100 }, master)).status).toBe(200);
    expect((await call("PUT", "/api/z/HP-6/control/key", { publicKey: publicKeyFromSecret(ORG) }, host)).status).toBe(200);
    expect((await send("HP-6", ORG, "pause", NEW)).status).toBe(200);
    expect((await send("HP-6", ORG, "stop", NEW)).status).toBe(200); // End the game, as today
    const id = (await j(await call("GET", "/api/org/team", undefined, master))).hosts[0].id;
    expect((await call("POST", "/api/org/team/retire", { id }, master)).status).toBe(200);
    expect((await send("HP-6", ORG, "resume", NEW + 120_000)).status).toBe(403);
  });
});
