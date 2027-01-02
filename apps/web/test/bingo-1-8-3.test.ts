// 1.8.3 (5 Dec 2026): Bingo's own terms address redirects to the one legal document (owner, 1 Nov 2026), so the Bingo Terms version is shown where consent is shown;
// autoupdate.js clears every old cb-game-* copy except the current one; the service worker is on cb-game-v35.
// FALSIFIED BY: a consent notice without "Corporate Bingo Terms, Version <TERMS_VERSION>"; autoupdate keeping an old cb-game-* cache or deleting the current one; zsw.js and autoupdate.js naming different caches.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { TERMS_VERSION } from "../../edge/src/brand";

const PUB = join(import.meta.dir, "../public");
const rd = (f: string) => readFileSync(join(PUB, f), "utf8");
// The repo root version.json is the one place the release version is written; this test reads it from there.
const ROOT_VERSION_JSON = join(import.meta.dir, "../../../version.json");

describe("fix 1: the Bingo Terms version is shown where consent is shown", () => {
  test("every consent notice shows Corporate Bingo Terms, Version = TERMS_VERSION (2026-12-05), under the unchanged notice line", () => {
    const win: any = new Window({ url: "http://localhost/" });
    new Function("window", "document", rd("consent.js"))(win, win.document);
    expect(TERMS_VERSION).toBe("2026-12-27");
    for (const kind of ["K1", "K2", "K3", "K4", "K5", "K6"]) {
      const host = win.document.createElement("div"); host.innerHTML = win.CBConsent.html(kind); win.document.body.appendChild(host);
      expect([kind, host.querySelector(".cbc-ver")?.textContent]).toEqual([kind, `Corporate Bingo Terms, Version ${TERMS_VERSION}`]);
      expect([kind, host.querySelector(".cbc-note")?.textContent]).toEqual([kind, "By continuing, you agree to the Terms and Conditions, Privacy and Data, and Game rules."]);
    }
    win.close();
  });
});

describe("fix 2 + 7: old cb-game-* copies are cleared, the current one is kept", () => {
  test("zsw.js is on the current cache (cb-game-v69 since 1.13.11) and autoupdate.js keeps exactly that name", () => {
    // Expected name is v49: 1.9.7 moved zsw.js and autoupdate.js to cb-game-v55 together (report.js and every page footer changed; 1.9.6 had moved them to v48).
    expect(/const CACHE = "(cb-game-v\d+)"/.exec(rd("zsw.js"))?.[1]).toBe("cb-game-v70");
    expect(/var GAME_CACHE = "(cb-game-v\d+)"/.exec(rd("autoupdate.js"))?.[1]).toBe("cb-game-v70");
  });
  test("when a new version is live, autoupdate deletes cb-game-v33/v34 (and ct-game-/tb-app-) but keeps the current cb-game-v55 and other caches (v35 cleared since 1.8.4)", async () => {
    // Seeded with v38 (the current cache); v37 was the previous current cache, so the seed now holds the live name and the test can see it kept.
    const store = new Set(["cb-game-v33", "cb-game-v34", "cb-game-v35", "cb-game-v36", "cb-game-v40", "cb-game-v41", "cb-game-v42", "cb-game-v43", "cb-game-v44", "cb-game-v45", "cb-game-v46", "cb-game-v47", "cb-game-v48", "cb-game-v50", "cb-game-v52", "cb-game-v55", "cb-game-v56", "cb-game-v57", "cb-game-v67", "cb-game-v70", "ct-game-v1", "tb-app-v2", "other-cache"]);
    let reloaded = 0, calls = 0;
    const caches = { keys: async () => [...store], delete: async (k: string) => store.delete(k) };
    const fetch = async () => ({ ok: true, json: async () => ({ commit: "c" + ++calls, builtAt: "b", rev: "r" }) });
    const win: any = { caches, addEventListener() {} };
    const doc = { activeElement: null, hidden: false, addEventListener() {}, readyState: "complete" };
    const loc = { pathname: "/zc", reload: () => { reloaded++; } };
    const ss = { getItem: () => "", setItem() {} };
    const src = rd("autoupdate.js").replace(/"__BUILT__"/, JSON.stringify("old|x|"));
    new Function("window", "document", "location", "caches", "fetch", "sessionStorage", "setInterval", src)(win, doc, loc, caches, fetch, ss, () => 0);
    const t0 = Date.now(); while (!reloaded && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 20));
    expect(reloaded).toBe(1);
    // Expected name is v49: 1.9.7 moved zsw.js and autoupdate.js to cb-game-v55 together; older copies (v48 included) are cleared.
    expect([...store].sort()).toEqual(["cb-game-v70", "other-cache"]);
  });
});

describe("1.13.11 version pin (strict)", () => {
  test("version.json ships exactly 1.13.11, dated 2027-01-02, with its release time", () => {
    // Plain words: these are exact matches on the version number, the release date and the release time, not a check that two files agree with each other.
    // If someone changes the release number, date or time, these lines must be changed on purpose, so a silent drift cannot pass.
    const vj = JSON.parse(readFileSync(ROOT_VERSION_JSON, "utf8"));
    expect(vj.version).toBe("1.13.11");
    expect(vj.date).toBe("2027-01-02");
    expect(vj.releasedAtIST).toBe("2027-01-02T12:51:00+05:30");
  });
});
