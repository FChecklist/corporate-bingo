// G-01: delete through the real Worker, then read the certificate; a second delete makes no second one.
import { expect, setDefaultTimeout, test } from "bun:test";
import { newWorld, roundAt, T } from "./harness";

setDefaultTimeout(60_000);
test("deleting participant data gives one certificate, organiser only, with no names or numbers", async () => {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
  const eid = "EG01002";
  expect((await w.api("POST", "/api/z", { id: eid, name: "Diwali party", startRound: roundAt(T) + 1200, callSeconds: 12, cap: 10, verify: "id" }, s.token)).status).toBe(200);
  expect((await w.api("GET", `/api/z/${eid}/certificate`, undefined, s.token)).status).toBe(200);
  expect((await w.api("POST", `/api/z/${eid}/erase`, {}, s.token)).status).toBe(200);
  expect((await w.api("POST", `/api/z/${eid}/erase`, {}, s.token)).status).toBe(200);
  const r = await w.json(await w.api("GET", `/api/z/${eid}/certificate`, undefined, s.token));
  expect(r.certificate.entries.length).toBe(1);
  expect(r.text).toContain("Deletion certificate");
  expect(r.text).not.toContain("boss@acme.com");
  expect((await w.api("GET", `/api/z/${eid}/certificate`)).status).toBeGreaterThanOrEqual(401);
});
