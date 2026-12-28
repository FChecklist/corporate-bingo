// Project CORP_TAMBOLA (Corporate Bingo) 1.10.0, CHG-CORP_TAMBOLA-20261228-BGCLAIM, 28 Dec 2026 (REG-S1298, S1436): the phone page in a press-Claim game.
// The runtime has its own whole-game test; here the real page draws its view: the gold button reads "Claim", its own countdown, and the press reaches the runtime.
import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { CLAIM_PRESS_FROM_MS } from "../../edge/src/claimpress";
import { newWorld, openPage, roundAt, type Page } from "./harness";

setDefaultTimeout(60_000);
let open: Page[] = [];
afterEach(async () => { for (const p of open) await p.close(); open = []; });

async function phone(createdAt: number, claim: object | null) {
  const w = newWorld(); w.world.now = createdAt;
  expect((await w.api("POST", "/api/z", { id: "PG-1", startRound: roundAt(createdAt) + 4000, callSeconds: 9, cap: 50 }, "plat")).status).toBe(200);
  const pid = (await w.json(await w.api("POST", "/api/z/PG-1/join", { phone: "9810000001", name: "P1", device: "a".repeat(32) }))).pid as string;
  const pressed: number[] = [];
  const page = await openPage(w.world, {
    url: "http://localhost/z.html?e=PG-1", html: "z.html", scripts: ["zgame.js", "z.js"],
    afterLoad: (win: any, f: string) => {
      if (f !== "zgame.js") return;
      win.localStorage.setItem("cbz:PG-1:pid", pid); // this phone already holds a card
      const P = win.ZG.PhoneRuntime.prototype, view = P.view;
      P.tick = async function () { this.phase = "play"; this.pid = pid; this.tickets = win.ZG.ticketsFor(this.eid, this.pid, 1); return this.view(); };
      P.view = function () { return { ...view.call(this), claim }; };
      P.claimNow = async () => { pressed.push(1); };
    },
  });
  open.push(page);
  await page.waitFor((t) => t.includes("Your card"));
  return { page, pressed };
}

describe("the phone page", () => {
  test("a player with a claim sees the gold Claim button and their own countdown, and the press is passed on", async () => {
    const { page, pressed } = await phone(CLAIM_PRESS_FROM_MS + 1000, { open: ["line"], secondsLeft: 7, sending: [], checking: [], note: null });
    expect(page.$("#zclaim").textContent).toBe("Claim");
    expect(page.$("#zclaim").className).toContain("zgold");
    expect(page.text()).toContain("Claim now in 7 seconds");
    expect(page.text()).toContain("press the gold Claim button before the next number is called");
    expect(page.text()).not.toContain("press anything");
    page.click("#zclaim");
    expect(pressed.length).toBe(1);
  });
  test("a late press is answered on the page", async () => {
    const { page } = await phone(CLAIM_PRESS_FROM_MS + 1000, { open: [], secondsLeft: null, sending: [], checking: [], note: "Too late: a claim must be pressed before the next number is called." });
    expect(page.$("#zclaim")).toBeNull();
    expect(page.text()).toContain("Too late");
  });
  test("a game from before the release shows the old words and no button", async () => {
    const { page } = await phone(CLAIM_PRESS_FROM_MS - 30 * 86_400_000, null);
    expect(page.$("#zclaim")).toBeNull();
    expect(page.text()).toContain("You do not shout Bingo or press anything.");
  });
});
