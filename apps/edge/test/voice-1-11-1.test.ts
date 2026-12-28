// Project CORP_TAMBOLA (Corporate Bingo) 1.11.1, REG-S0432: games made after the release are called in US English; older games keep their voice.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { US_VOICE_FROM_MS, usVoiceOn } from "../src/voice";

const ROOT = join(import.meta.dir, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("US voice for new Bingo games", () => {
  test("only a game made from the release time on gets it", () => {
    expect(usVoiceOn({ created_ms: US_VOICE_FROM_MS - 1 })).toBe(false);
    expect(usVoiceOn({ created_ms: US_VOICE_FROM_MS })).toBe(true);
    expect(usVoiceOn(null)).toBe(false);
  });
  test("the gate is its own constant, 29 Dec 2026 00:15 IST (not the release time in version.json)", () => {
    expect(US_VOICE_FROM_MS).toBe(Date.parse("2026-12-29T00:15:00+05:30"));
  });
  test("the phone and the room screen follow what the server says", () => {
    expect(read("apps/web/public/audio.js")).toContain('A.us ? "en-US" : "en-IN"');
    expect(read("apps/web/public/z.js")).toContain("TBAudio.us = r.usVoice === true");
    expect(read("apps/web/public/big.js")).toContain("TBAudio.us = S.info.usVoice === true");
  });
});
