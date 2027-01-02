// CORP_TAMBOLA | Corporate Bingo | CHG-CORP_TAMBOLA-20270102-FREEPUB | 2 Jan 2027
// A free game (up to 10 people) must not be told to pay when it is published. A bigger game still is.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { newWorld, openPage, roundAt, T, type Page } from "./harness";

setDefaultTimeout(60_000);
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

async function publishedWords(cap: number) {
  const w = newWorld();
  const s = await w.json(await w.api("POST", "/api/start", { email: "boss@acme.com" }));
  expect((await w.api("POST", "/api/z", { id: "FREE-1", startRound: roundAt(T) + 1200, callSeconds: 9, cap }, s.token)).status).toBe(200);
  const p = await openPage(w.world, { url: "http://localhost/zc?e=FREE-1", html: "zc.html", scripts: "zgame.js control.js zc.js".split(" "), session: { "cbz-org": s.token, "cbz-email": "boss@acme.com", "cbz-phone": "9876543210" } }); open.push(p);
  await p.waitFor((x) => /Hello, and welcome/.test(x), 20_000); p.click('.zc-dot[data-open="7"]');
  await p.waitFor(() => !!p.$("#publishopen"), 20_000); p.click("#publishopen");
  await new Promise((r) => setTimeout(r, 80)); if (p.$("#pubanyway")) p.click("#pubanyway"); // blank prizes are asked about first
  await p.waitFor(() => !!p.$("#pubgo"), 20_000); p.click("#pubgo");
  return p.waitFor((x) => /Published\. Send the link/.test(x), 20_000);
}

describe("what the console says after publishing", () => {
  test("a free game: nothing to pay", async () => {
    const words = await publishedWords(10);
    expect(words).toContain("Free up to 10 people: there is nothing to pay.");
    expect(words).not.toMatch(/pay in step 8|will not begin|pay before the start/i);
  });
  test("a bigger game still says to pay before the start", async () => {
    expect(await publishedWords(100)).toMatch(/Then pay in step 8 before the start time/);
  });
});
