// Local proof helper: makes a paid, published game on the LOCAL simulator (tools/sim2, http://localhost:8801) that starts in <lead> seconds, and prints its id.
//   node tools/livephones/sim-game.mjs [leadSeconds=10] [cap=100]        (never touches the live site; refuses any other address)
//   node tools/livephones/sim-game.mjs --winners GAMEID                    prints the winner rows the simulator's database holds (settled / winners record / prizes)
import * as H from "../sim2/lib/index.mjs";
import { SIM } from "../sim2/lib/env.mjs";
if (!/localhost/.test(SIM)) throw new Error("local simulator only");
if (process.argv[2] === "--winners") {
  const id = process.argv[3], q = (s, p = [id]) => H.sql(s, p);
  const out = { settled: await q("SELECT round, pattern, ordinal, idx, pids FROM settled WHERE eid=? ORDER BY round, pattern, ordinal"), prizeRows: (await q("SELECT COUNT(*) c FROM prize WHERE eid=?"))[0].c, votes: (await q("SELECT COUNT(*) c FROM rvote WHERE eid=?"))[0].c, participants: (await q("SELECT COUNT(*) c FROM participant WHERE eid=?"))[0].c, overvotes: (await q("SELECT COUNT(*) c FROM overvote WHERE eid=?"))[0].c };
  try { out.winnersTable = await q("SELECT * FROM winners WHERE eid=?"); } catch { /* table name differs */ }
  out.settled = out.settled.map((r) => ({ ...r, pids: JSON.parse(r.pids).length + " winner(s)" }));
  console.log(JSON.stringify(out, null, 1)); process.exit(0);
}
// A Bingo game is by invitation: an ID that is not on the organizer's list only "waits" (join answers 403 code "waiting"). So the game is made with verify "id" and the
// IDs TSTB0001..TSTB<listed> are put on its people list first (100 per call), exactly what the organizer must do on the live site before a live test.
const lead = Number(process.argv[2] ?? 10) * 1000, cap = Number(process.argv[3] ?? 100), listed = Number(process.argv[4] ?? cap);
const org = await H.Organizer.signUp(`sim+lp${Date.now()}@example.com`);
const g = await org.createGame({ leadMs: lead, cfg: { cap, verify: "id" } });
const ids = Array.from({ length: listed }, (_, i) => ({ empId: "TSTB" + String(i + 1).padStart(4, "0"), name: "Test Player " + (i + 1) }));
const added = [];
for (let i = 0; i < ids.length; i += 100) { const r = await org.api("POST", `/api/z/${g.id}/people`, { people: ids.slice(i, i + 100) }); added.push(r.status === 200 ? { added: r.body.added ?? r.body.count ?? "ok", invalid: (r.body.invalid ?? []).length } : { status: r.status, body: JSON.stringify(r.body).slice(0, 200) }); }
const pub = await org.publish(g.id); const pay = await org.pay(g.id);
console.log(JSON.stringify({ id: g.id, startsAt: new Date(g.startMs).toISOString(), firstNumberAt: new Date(g.startMs + 120_000).toISOString(), publish: pub.status, pay: pay.status, cap, listed, added }));
