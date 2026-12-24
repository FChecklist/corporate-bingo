// WO-31 (D-23): the bridge copy is build 3 and the game does its two duties: the pay gate, and a role erasure that is retried when it fails.
// FALSIFIED BY: payFlag missing or open while the switch is off; a failed role erasure that keeps the participants' rows or is never tried again.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { T, W, one, reset, restore } from "./param-harness";
import { BRIDGE_SCHEMA_NUMBER } from "../src/console-bridge/bridge";
import { ensureBridgeSchema } from "../src/console-bridge/schema";
import { consoleAdapter } from "../src/console-pay";
import { erasePersonal, lifecycleTick } from "../src/lifecycle";

beforeEach(reset);
afterEach(restore);

const addRole = (eid: string) => W.env.DB.prepare("INSERT INTO game_role(role_id,eid,role,email_hash,email_sealed,state,invited_ms) VALUES(?,?,'host','h','sealed','invited',?)").bind("r-" + eid, eid, T).run();

describe("bridge build 3 in Corporate Bingo", () => {
  test("the copy is build 3 and the paid routes open only when the switch is exactly \"1\"", () => {
    expect(BRIDGE_SCHEMA_NUMBER).toBe(3);
    const flag = (v?: string) => consoleAdapter(T).payFlag!({ PAY_VIA_CONSOLE: v } as any);
    expect([flag("1"), flag("0"), flag(""), flag("true"), flag(undefined)]).toEqual(["1", undefined, undefined, undefined, undefined]);
  });

  test("a role erasure that fails does not stop the participants' deletion, leaves a mark, and the next tick finishes it", async () => {
    await ensureBridgeSchema(W.env.DB as any);
    await addRole("GAME-R");
    await W.env.DB.prepare("INSERT INTO kv(k,v) VALUES('present/GAME-R/1','x')").run();
    const real = W.env.DB;
    W.env.DB = new Proxy(real, { get: (t: any, k) => (k === "prepare" ? (sql: string) => { if (sql.startsWith("DELETE FROM game_role")) throw new Error("blip"); return t.prepare(sql); } : typeof t[k] === "function" ? t[k].bind(t) : t[k]) }) as any;
    await erasePersonal(W.env as any, "GAME-R", T, "organizer");
    W.env.DB = real;
    expect(one("SELECT 1 AS x FROM kv WHERE k='present/GAME-R/1'")).toBeFalsy();
    expect(one("SELECT v FROM kv WHERE k='roleerase/GAME-R'").v).toBe(String(T));
    expect(one("SELECT 1 AS x FROM game_role WHERE eid='GAME-R'")).toBeTruthy();
    await lifecycleTick(W.env as any, T + 60_000);
    expect(one("SELECT 1 AS x FROM game_role WHERE eid='GAME-R'")).toBeFalsy();
    expect(one("SELECT 1 AS x FROM kv WHERE k='roleerase/GAME-R'")).toBeFalsy();
  });
});
