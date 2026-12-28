// Project: CORP_TAMBOLA | v1.10.3 | 28 Dec 2026 | Purpose: the rules for games made from the release time (apps/edge/src/owner28.ts). Real Worker code against an in-memory D1.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { T, W, call, create, dev, j, one, organizer, publish, reset, restore, uid } from "./param-harness";
import { ID_CONSENT_VERSION, OWNER28_FROM_MS, owner28On } from "../src/owner28";

const g = globalThis as { __OWNER28_OFF?: boolean };
const NOW = T; // the test clock; a game is made "new" by moving its created_ms to the release time
const kh = (k: string): Record<string, string> => ({ "x-organizer": k });
beforeEach(() => { reset(); g.__OWNER28_OFF = false; });
afterEach(() => { g.__OWNER28_OFF = true; restore(); });

async function newGame() {
  const o = await organizer(), id = uid("N28");
  const r = await create(o.key, id, { cap: 20, whoCanJoin: "list", verify: "id" });
  expect(r.status).toBe(200);
  W.raw.prepare("UPDATE engagement SET created_ms=? WHERE id=?").run(OWNER28_FROM_MS + 60_000, id);
  expect((await publish(o.key, id)).status).toBe(200);
  return { ...o, id };
}

test("the release time is 28 Dec 2026, 20:00 IST, and older games are untouched", () => {
  expect(OWNER28_FROM_MS).toBe(Date.parse("2026-12-28T20:00:00+05:30"));
  expect(owner28On({ created_ms: OWNER28_FROM_MS - 1 })).toBe(false);
  expect(owner28On({ created_ms: OWNER28_FROM_MS })).toBe(true);
});

describe("a new game", () => {
  test("asks for an ID only: a listed ID goes in with nothing else; an unlisted one types a name and a location and waits", async () => {
    const o = await newGame();
    expect((await call("POST", `/api/z/${o.id}/people`, { people: [{ empId: "A1101" }] }, kh(o.key), NOW)).status).toBe(200);
    expect((await call("POST", `/api/z/${o.id}/join`, { empId: "A1101", device: dev(1) }, {}, NOW)).status).toBe(200);
    const no = await call("POST", `/api/z/${o.id}/join`, { empId: "Z9", device: dev(2) }, {}, NOW);
    expect(no.status).toBe(400); expect((await j(no)).code).toBe("need-name-location");
    const w = await call("POST", `/api/z/${o.id}/join`, { empId: "Z9", name: "Asha", location: "Pune", phone: "9876543210", device: dev(2) }, {}, NOW);
    expect(w.status).toBe(403); expect((await j(w)).code).toBe("waiting");
    const list = await j(await call("GET", `/api/z/${o.id}/waiting`, undefined, kh(o.key), NOW));
    expect(list.waiting[0].name).toBe("Asha"); expect(list.waiting[0].loc).toBe("Pune"); expect(list.waiting[0].last4).toBe("");
  });
  test("nobody can change a winner", async () => {
    const o = await newGame();
    const r = await call("POST", `/api/z/${o.id}/override`, { round: 1, pattern: "line", ordinal: 1, seat: null }, kh(o.key), NOW);
    expect(r.status).toBe(403); expect((await j(r)).code).toBe("winner-fixed");
  });
  test("settings refuse an open game and mobile numbers", async () => {
    const o = await newGame();
    for (const [body, code] of [[{ whoCanJoin: "anyone" }, "invite-only"], [{ verify: "mobile" }, "id-only"]] as const) {
      const r = await call("PATCH", `/api/z/${o.id}/settings`, body, kh(o.key), NOW);
      expect(r.status).toBe(400); expect((await j(r)).code).toBe(code);
    }
    expect(one("SELECT closed FROM engagement WHERE id=?", o.id)!.closed).toBe(1);
  });
  test("the ID wording has its own consent version", () => { expect(ID_CONSENT_VERSION).toBe("2026-12-28-id"); });
});

describe("Sign out ends the sign-in on the server", () => {
  test("the Organizer's key stops working after Sign out; an unknown key changes nothing", async () => {
    const o = await organizer();
    expect((await call("GET", "/api/history", undefined, kh(o.key), NOW)).status).toBe(200);
    expect((await j(await call("POST", "/api/signout", undefined, kh(o.key), NOW))).cancelled).toBe(true);
    expect((await call("GET", "/api/history", undefined, kh(o.key), NOW)).status).toBeGreaterThanOrEqual(401);
    expect((await j(await call("POST", "/api/signout", undefined, kh("cbk_nothing"), NOW))).cancelled).toBe(false);
  });
});
