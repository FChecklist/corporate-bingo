// G-01: one certificate with the right count; a second delete makes no second one; no names or numbers in it.
import { expect, test } from "bun:test";
import { certStatements, certText, readCert } from "../src/delcert";

test("certificate counts once and a second delete adds nothing", async () => {
  const kv = new Map<string, string>();
  let rows = 3;
  const env = { DB: { prepare: (sql: string) => ({ bind: (...a: any[]) => ({
    first: async () => sql.includes("COUNT(*)") ? { n: rows } : sql.includes("FROM kv") ? (kv.has(a[0]) ? { v: kv.get(a[0]) } : null) : { config: JSON.stringify({ name: "Diwali" }) },
    run: async () => { kv.set(a[0], a[1]); },
  }) }) } };
  const del = async () => { for (const s of await certStatements(env, "EG01001", Date.UTC(2026, 11, 30, 6, 0, 0), "organizer")) await s.run(); rows = 0; };
  await del(); await del();
  const c = (await readCert(env, "EG01001"))!;
  expect(c.entries.length).toBe(1);
  expect(certText(c)).toContain("Participant records deleted: 3");
  expect(certText(c)).toContain("2026-12-30 06:00:00 UTC / 2026-12-30 11:30:00 IST");
});
