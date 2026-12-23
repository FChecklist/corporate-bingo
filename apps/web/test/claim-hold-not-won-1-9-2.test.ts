// Project: corporate-bingo (Corporate Bingo). Version 1.9.2. Change: owner decision D-13 (answer A, prepare only), branch fix/decision-claimhold-readers-2026-12-23-bingo. Date: 2026-12-23.
// 1.9.2 (D-13, P1-BINGO-CLAIM, REG-S1697): during the claim pause, a claim that is being checked is not shown as won.
// 1.9.3 (WO-12, audit of PR 41, M1 and M2): the wording says "during the claim pause" (before the pause starts the console still works the win out from the public numbers),
// and the report download is now tested: during the pause the file has the header row only; after it, the win is in the file.
// While a claim hold is in force, the console shows a win the phones have not confirmed yet as "Being confirmed by the phones" (as a lucky draw does),
// leaves it out of the ranking, the "prizes won so far" count and the report download; the big screen shows only confirmed results.
// When the hold is over, the console shows the win exactly as before.
// FALSIFIED BY: console-shows-held-win (zc.js without the `checking` mark), big-screen-shows-unconfirmed-claim.
// The claim pause switch is not touched here: the test world sets CLAIM_HOLD itself, as claim-hold-readers-1-8-6.test.ts does.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { withDevice } from "../../edge/test/device";
import { newWorld, openPage, roundMs, type Page } from "./harness";
import { GRACE_ROUNDS } from "../../../packages/beacon/src/config";
import { publicKeyFromSecret } from "../../../packages/beacon/src/control";
import { setClaimCheckForTests } from "../../edge/src/claim-check";
// Claims here are for storage and the hold only; the claim check has its own tests (claim-check-1-8-7.test.ts). Test-only seam.
setClaimCheckForTests((x) => ({ good: x.claims, bad: [] }));

setDefaultTimeout(120_000);
const KEY = "22".repeat(32), START = 81_000;
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

/** A published game with one player whose Line claim is stored, so a claim hold is open; the clock is put inside the hold. */
async function heldGame(eid: string) {
  const w = newWorld({ CLAIM_HOLD: "1" });
  w.world.now = roundMs(START) - 2 * 3_600_000;
  const token = (await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }))).token as string;
  expect((await w.api("POST", "/api/z", { id: eid, startRound: START - GRACE_ROUNDS, callSeconds: 6, cap: 100 }, token)).status).toBe(200);
  expect((await w.api("POST", `/api/z/${eid}/publish`, { email: "boss@acme.com", phone: "98765 43210" }, token)).status).toBe(200);
  w.world.raw.prepare("UPDATE engagement SET pack=100 WHERE id=?").run(eid);
  expect((await w.api("PUT", `/api/z/${eid}/control/key`, { publicKey: publicKeyFromSecret(KEY) }, token)).status).toBe(200);
  w.world.now = roundMs(START + 40);
  const pid = (await w.json(await w.api("POST", `/api/z/${eid}/join`, JSON.parse(withDevice("POST", `/api/z/${eid}/join`, { phone: "9810000002", name: "P2" }) as string)))).pid as string;
  expect((await w.api("POST", `/api/z/${eid}/claims`, { pid, claims: [{ pattern: "line", idx: 4 }] })).status).toBe(200);
  const body = await w.json(await w.api("GET", `/api/z/${eid}/control`));
  expect(body.holds).toHaveLength(1);
  w.world.now = roundMs(body.holds[0].start + 2); // inside the hold
  const results = await w.json(await w.api("GET", `/api/z/${eid}/results`));
  expect(results.results).toEqual([]); // nothing is confirmed yet: the claim is only being checked
  return { w, token, pid, hold: body.holds[0] as { start: number; end: number } };
}

/** The console, with five numbers out and the player's Line complete at the 5th call (the public numbers are not reachable from a test). */
async function consoleOf(w: any, token: string, eid: string, pid: string) {
  const p = await openPage(w.world, {
    url: `http://localhost/zc?e=${eid}`, html: "zc.html", scripts: ["zgame.js", "control.js", "zc.js"], session: { "cbz-org": token, "cbz-email": "boss@acme.com" },
    afterLoad: (win: any, s: string) => {
      if (s !== "zgame.js") return;
      win.ZG.logFrom = () => [7, 22, 41, 50, 61];
      win.ZG.RoundStore.prototype.fetchLive = win.ZG.RoundStore.prototype.fetchBackfill = async () => {};
      win.ZG.settleAll = (_e: string, pids: string[], _l: number[], _c: unknown, r: number) => (r === 1 && pids.includes(pid) ? [{ pattern: "line", ordinal: 1, idx: 4, pids: [pid], round: 1 }] : []);
    },
  });
  open.push(p);
  await p.waitFor((x) => /Rewards, from the public number log/.test(x) && /call 5/.test(x), 30_000);
  return p;
}

/** Presses "Download report" in the console and returns the text of the file it makes. The file is caught where the page turns it into a link (URL.createObjectURL); the link itself is not followed in a test. */
async function downloadReport(p: Page): Promise<string> {
  const files: any[] = [];
  const U = p.win.URL, made = U.createObjectURL;
  const A = p.win.HTMLAnchorElement.prototype, own = Object.prototype.hasOwnProperty.call(A, "click"), follow = A.click;
  U.createObjectURL = (b: any) => { files.push(b); return "blob:report"; };
  A.click = function () { /* not followed */ };
  try {
    expect(p.$("#csv")).toBeTruthy(); expect(p.$("#csv").disabled).toBe(false);
    p.click("#csv");
    const t0 = Date.now(); while (!files.length) { if (Date.now() - t0 > 10_000) throw new Error("no report file was made"); await new Promise((r) => setTimeout(r, 40)); }
  } finally { U.createObjectURL = made; if (own) A.click = follow; else delete A.click; }
  return String(await files[0].text());
}

describe("during the claim pause, a claim being checked is not shown as won", () => {
  test("console, during the hold: the win says it is being confirmed, and is not ranked, counted or downloadable", async () => {
    const { w, token, pid } = await heldGame("CHW-1");
    const p = await consoleOf(w, token, "CHW-1", pid);
    const t = p.text();
    expect(t).toMatch(/call 5 ?Being confirmed by the phones/);
    expect(t).not.toMatch(/call 5 ?1 participant/);
    expect(t).not.toContain("Ranking: top winners");
    expect(t).toMatch(/invitation ?0 ?prizes won so far/);
  });

  test("console, after the hold: the same win is shown as before", async () => {
    const { w, token, pid, hold } = await heldGame("CHW-2");
    w.world.now = roundMs(hold.end + 1); // the check window is over and the hold has ended
    expect((await w.json(await w.api("GET", "/api/z/CHW-2/control"))).holds.every((h: any) => w.world.now >= roundMs(h.end))).toBe(true);
    const p = await consoleOf(w, token, "CHW-2", pid);
    const t = p.text();
    expect(t).toMatch(/call 5 ?1 participant/);
    expect(t).not.toMatch(/call 5 ?Being confirmed by the phones/);
    expect(t).toMatch(/invitation ?1 ?prizes won so far/);
  });

  // 1.9.3 (audit of PR 41, M2): the report download had no test. Removing `if (!s.checking)` from the download loop in zc.js makes the first test below fail.
  test("console, during the hold: Download report gives a file with the header row only", async () => {
    const { w, token, pid } = await heldGame("CHW-4");
    const p = await consoleOf(w, token, "CHW-4", pid);
    expect(await downloadReport(p)).toBe('"Reward","Call number","Participant"');
  });

  test("console, after the hold: Download report has the win in it (the same press, so the test above is not empty by accident)", async () => {
    const { w, token, pid, hold } = await heldGame("CHW-5");
    w.world.now = roundMs(hold.end + 1);
    const p = await consoleOf(w, token, "CHW-5", pid);
    const lines = (await downloadReport(p)).split("\n");
    expect(lines[0]).toBe('"Reward","Call number","Participant"');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^"[^"]+","5","[^"]+"$/); // the Line won at the 5th call, with the participant
  });

  test("big screen, during the hold: a claim being checked, and no winner shown", async () => {
    const { w } = await heldGame("CHW-3");
    const p = await openPage(w.world, { url: "http://localhost/big?e=CHW-3", html: "big.html", scripts: ["zgame.js", "big.js"], afterLoad: (win: any, s: string) => { if (s === "zgame.js") { win.ZG.logFrom = () => [7, 22, 41, 50, 61]; win.ZG.RoundStore.prototype.fetchLive = win.ZG.RoundStore.prototype.fetchBackfill = async () => {}; } } });
    open.push(p);
    await p.waitFor((x) => x.includes("A claim is being checked"), 20_000);
    expect(p.$(".wins")).toBeNull(); // the big screen lists only results the phones have confirmed
  });
});
