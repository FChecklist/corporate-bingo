// Project CORP_TAMBOLA. Change CHG-CORP_TAMBOLA-20261229-S4SWEEP: network values in counters are keyed with the server key.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { netHash } from "../src/net-hash";

const env = { DATA_KEY: "test-data-key" };
const plain = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");

describe("network values in counters", () => {
  test("the same address and key give the same value; scope, address and key each change it", async () => {
    const a = await netHash(env, "jip", "203.0.113.7");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await netHash(env, "jip", "203.0.113.7")).toBe(a);
    expect(await netHash(env, "pip", "203.0.113.7")).not.toBe(a);
    expect(await netHash(env, "jip", "203.0.113.8")).not.toBe(a);
    expect(await netHash({ DATA_KEY: "another" }, "jip", "203.0.113.7")).not.toBe(a);
    expect(await netHash({ ...env, VISIT_KEY: "vk" }, "jip", "203.0.113.7")).not.toBe(a);
    expect(a).not.toBe(await plain("jip|203.0.113.7"));
  });
  test("with no server key the value is what it was before, so the limits still count", async () => {
    expect(await netHash({}, "jip", "203.0.113.7")).toBe(await plain("jip|203.0.113.7"));
  });
  test("no source file makes a counter value from a network address without the key", () => {
    const dir = join(import.meta.dir, "..", "src");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts") && !x.endsWith(".gen.ts")))
      expect([f, /sha\("(jip|pip|ip|eip|dreq-ip)\|"/.test(readFileSync(join(dir, f), "utf8"))]).toEqual([f, false]);
  });
});
