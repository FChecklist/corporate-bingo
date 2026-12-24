// With payment switched off (PAY_VIA_CONSOLE written and not "1") nothing is payable and no paid notice is taken.
// FALSIFIED BY: consoleMarkPaid or consolePayable or payinfo ignoring PAY_VIA_CONSOLE.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { T, W, callRaw, create, j, one, organizer, publish, reset, restore, uid } from "./param-harness";
import { makeKeyPair, signAssertion, type Payload } from "../src/console-bridge/assertion";
import { consoleMarkPaid, consolePayable } from "../src/console-pay";

const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
let kp: Awaited<ReturnType<typeof makeKeyPair>>, n = 0;
beforeEach(async () => { reset(); kp = await makeKeyPair(); W.env.PUBLIC_ORIGIN = "https://bingo.test"; (W.env as any).CONSOLE_PUBKEYS = "k1:" + kp.publicB64u; (W.env as any).PAY_VIA_CONSOLE = "0"; });
afterEach(restore);

const notice = async (email: string, eid: string, act: Payload["act"]) => {
  const nowS = Math.floor(T / 1000);
  return signAssertion({ v: 1, kid: "k1", aud: "https://bingo.test", sub: await sha("email|" + email), act, eid, jti: "off" + (++n) + "x".repeat(20), iat: nowS, exp: nowS + 60 }, kp.privateKey);
};

describe("payment switched off", () => {
  test("payable and payinfo name no item, the paid notice is refused, the game stays unpaid", async () => {
    const o = await organizer(`off${++n}@acme.com`), id = uid("OFF");
    expect((await create(o.key, id, { cap: 20 })).status).toBe(200);
    expect((await publish(o.key, id)).status).toBe(200);
    const p = await j(await callRaw("POST", "/api/console/payable", { eid: id, assertion: await notice(o.email, id, "payable") }, {}, T));
    expect(p.error).toBe("not_found"); // bridge build 3: the route is closed while the pay switch is off
    const pi = await j(await callRaw("POST", "/api/console/payinfo", { eid: id, assertion: await notice(o.email, id, "games") }, {}, T));
    expect(pi).toMatchObject({ ok: true, payable: false, item: null, reason: "payment_off" });
    const r = await callRaw("POST", "/api/console/paid", { eid: id, item: "100", orderRef: "ORD-OFF-0001", assertion: await notice(o.email, id, "paid") }, {}, T);
    expect([r.status, (await j(r)).error]).toEqual([404, "not_found"]);
    expect(one("SELECT pack FROM engagement WHERE id=?", id).pack).toBe(0);
    const sub = await sha("email|" + o.email);
    for (const flag of ["0", "", "true"]) {
      const env = { ...(W.env as any), PAY_VIA_CONSOLE: flag };
      expect((await consolePayable(env, { eid: id, sub })).item).toBeNull();
      await expect(consoleMarkPaid(env, { eid: id, sub, item: "100", orderRef: "ORD-OFF-0002", nowMs: T })).rejects.toThrow("not switched on");
    }
    expect((await consolePayable({ ...(W.env as any), PAY_VIA_CONSOLE: "1" }, { eid: id, sub })).item).toBe("100");
  });
});
