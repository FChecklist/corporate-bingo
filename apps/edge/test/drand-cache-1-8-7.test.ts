// 1.8.7: the drand cache read for the claim check must never send more than 90 bound parameters in one statement
// (D1 limits bound parameters per statement; a late-game claim can need over 100 beacon rounds). Uses a fake db that enforces the limit.
import { describe, expect, test } from "bun:test";
import { drandRandomnessMany } from "../src/lifecycle";

function fakeDb(store: Map<string, string>) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) { args = a; return stmt; },
        async all() {
          if (args.length > 90) throw new Error("too many SQL variables: " + args.length);
          const results = args.map((k) => ({ k, v: store.get(String(k)) })).filter((r) => r.v !== undefined);
          return { results };
        },
        async first() { return null; },
        async run() { return { meta: { changes: 1 } }; },
      };
      return stmt;
    },
  };
}

describe("drand cache read", () => {
  test("150 cached rounds are read in chunks and all returned (no statement over 90 parameters)", async () => {
    const store = new Map<string, string>();
    const rounds: number[] = [];
    for (let r = 1000; r < 1150; r++) { rounds.push(r); store.set("drand/" + r, "ab" + r); }
    const out = await drandRandomnessMany(fakeDb(store), rounds);
    expect(out).not.toBeNull();
    expect(out!.size).toBe(150);
    expect(out!.get(1149)).toBe("ab1149");
  });
});
