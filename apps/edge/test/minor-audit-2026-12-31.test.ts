// Project CORP_TAMBOLA (Bingo), minor audit items BNG-11, BNG-13 and BNG-14, 31 Dec 2026. Purpose: prove the server guards do what they say.
import { describe, expect, test } from "bun:test";
import { ipGroup } from "../src/ipkey";
import { sameSecret } from "../src/secret-compare";

describe("minor audit items", () => {
  test("BNG-13: two addresses in the same IPv6 /64 are counted as one network", () => {
    expect(ipGroup("2001:db8:1:2::1")).toBe(ipGroup("2001:db8:1:2:ffff:ffff:ffff:ffff"));
    expect(ipGroup("2001:db8:1:2::1")).not.toBe(ipGroup("2001:db8:1:3::1"));
  });
  test("BNG-14: the secret comparison answers the same as plain equality", () => {
    expect(sameSecret("abc", "abc")).toBe(true);
    expect(sameSecret("abc", "abd")).toBe(false);
    expect(sameSecret("abc", "abcd")).toBe(false);
  });
});
