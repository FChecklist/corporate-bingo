#!/usr/bin/env node
// Fake players that behave like real phones, for a live Corporate Bingo test.  Node 20+, no npm packages needed (undici only if HTTPS_PROXY is set).
//
//   node play.mjs <gameId> <from> <to> [tag]
//
// joins employee IDs TSTB<from>..TSTB<to> (4 digits, e.g. TSTB0001), each with its OWN device id, and then runs the REAL phone loop: the shipped
// zgame.js bundle (window.ZG.PhoneRuntime, the very code the phone page runs) is loaded in Node and driven once every ~3 s per player. That code does
// everything a phone does: reads /info, joins, polls /control, fetches the public beacon (real BLS check), fetches /seats, works out the card marks and
// the winners with the real PrizeEngine, POSTs /claims for completed patterns, POSTs /vote with its results (winners are only recorded when 3+ distinct
// phones post the same result), reads /results. At the end every player POSTs /over. Nothing is re-implemented here, so results agree with real phones.
//
// Options (flags or environment):  --base URL (BASE, default https://bingo.corporatetambola.com)   --tick ms (3000)   --stagger ms between joins (400)
//   --light F  fraction of players that do NOT work out winners themselves and so never vote (default 0 up to 150 players, else 0.8; they follow /results)
//   --grace s  keep playing this long after everybody ended, waiting for the server to record the winners (90)   --max-min N  hard stop (240)
//   --conc N   most calls in flight at once (120)   --pub DIR  where zgame.js + consent-text.json are (default: ./pub, then ../../apps/web/public)
//   --fake-beacon SEED  the local simulator's fake beacon (tools/sim2) instead of drand: only for http://localhost tests
//   HTTPS_PROXY / https_proxy  go through this proxy (needs `undici`, found next to this file, in ./node_modules, UNDICI_PATH, or in ../../node_modules)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url));
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const sha = (s) => createHash("sha256").update(s).digest("hex");

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2), pos = [], flag = {};
for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith("--")) { const k = argv[i].slice(2); const v = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : "1"; flag[k] = v; } else pos.push(argv[i]); }
const [GAME, A, B, TAG = "t"] = pos, FROM = Number(A), TO = Number(B);
if (!GAME || !Number.isInteger(FROM) || !Number.isInteger(TO) || TO < FROM || FROM < 0 || TO > 9999) { console.error("usage: node play.mjs <gameId> <from> <to> [tag]   (IDs TSTB<from>..<to>, 4 digits, 0..9999)"); process.exit(2); }
const BASE = String(flag.base || process.env.BASE || "https://bingo.corporatetambola.com").replace(/\/+$/, "");
const TICK = Number(flag.tick || 3000), STAGGER = Number(flag.stagger ?? 400), GRACE = Number(flag.grace ?? 90) * 1000, MAXMS = Number(flag["max-min"] || 240) * 60_000, CONC = Number(flag.conc || 120);
const N = TO - FROM + 1, LIGHT = flag.light !== undefined ? Number(flag.light) : N > 150 ? 0.8 : 0, FAKE = flag["fake-beacon"] || "";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(BASE);

// ---------------------------------------------------------------- network (HTTPS_PROXY honoured, as in the Housie kit)
let ufetch = globalThis.fetch, via = "direct";
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy || "";
if (PROXY && !LOCAL && !FAKE) {
  let undici = null;
  const tryDirs = [process.env.UNDICI_PATH, HERE, process.cwd(), join(HERE, "../.."), join(HERE, "../../../h250/kit"), "C:/work/g3/h250/kit"].filter(Boolean);
  for (const d of tryDirs) { try { undici = createRequire(join(resolve(d), "x.js"))("undici"); break; } catch { /* next */ } }
  if (!undici) { try { undici = await import("undici"); } catch { /* none */ } }
  if (!undici) { console.error("HTTPS_PROXY is set but the 'undici' package was not found. Install it next to this file (npm i undici) or set UNDICI_PATH to a folder that has node_modules/undici."); process.exit(2); }
  const agent = new undici.ProxyAgent({ uri: PROXY, connections: 512 });
  undici.setGlobalDispatcher(agent);
  ufetch = (u, i) => undici.fetch(u, { ...(i || {}), dispatcher: agent });
  globalThis.fetch = ufetch; via = "proxy " + PROXY.replace(/\/\/[^@/]*@/, "//***@");
}

// ---------------------------------------------------------------- load the real phone code (zgame.js) in this process
const findFile = (name) => { for (const d of [flag.pub, process.env.PUB, join(HERE, "pub"), join(HERE, "../../apps/web/public"), join(HERE, "../../pages/public")].filter(Boolean)) { const f = join(d, name); if (existsSync(f)) return f; } return null; };
const ZFILE = findFile("zgame.js"), CFILE = findFile("consent-text.json") || (existsSync(join(HERE, "../../apps/edge/src/consent-text.json")) ? join(HERE, "../../apps/edge/src/consent-text.json") : null);
if (!ZFILE || !CFILE) { console.error(`cannot find ${!ZFILE ? "zgame.js" : "consent-text.json"}: put them in ${join(HERE, "pub")} (copy apps/web/public/zgame.js and apps/edge/src/consent-text.json) or pass --pub DIR`); process.exit(2); }
const zsrc = readFileSync(ZFILE, "utf8"), CONSENT = JSON.parse(readFileSync(CFILE, "utf8"));
globalThis.window = globalThis; globalThis.self = globalThis;
const lsm = new Map(); globalThis.localStorage = { getItem: (k) => lsm.get(k) ?? null, setItem: (k, v) => lsm.set(k, String(v)), removeItem: (k) => lsm.delete(k) };
if (/^https?:/.test(BASE)) globalThis.location = new URL(BASE); // the real phone code then adds our own site as its last beacon route, as in a browser
vm.runInThisContext(zsrc, { filename: "zgame.js" });
const ZG = globalThis.ZG;
if (!ZG || !ZG.PhoneRuntime) { console.error("zgame.js did not define ZG.PhoneRuntime"); process.exit(2); }

// ---------------------------------------------------------------- the beacon: one shared cache for every player of this process, every round still checked by the real code
const bstat = { fetched: 0, hits: 0, failed: 0 };
let fetcher, verify;
if (FAKE) { // local simulator only: deterministic fake beacon of tools/sim2 (real BLS signatures cannot be forged)
  const fb = await import(pathToFileURL(join(HERE, "../sim2/lib/beacon.mjs")).href);
  const f = fb.fakeFetcher(() => Date.now(), FAKE), v = fb.fakeVerify(FAKE);
  fetcher = f; verify = v;
} else {
  const cache = new Map();
  const refStore = new ZG.RoundStore({}), memo = new Map(); // the real signature check, once per round for the whole process (every phone would get the same answer)
  verify = (x) => { const k = x.round + ":" + x.signature + ":" + x.randomness; let v = memo.get(k); if (v === undefined) { v = !!refStore.verify(x); memo.set(k, v); } return v; };
  fetcher = async (url, init) => {
    const latest = /\/latest$/.test(url) || /\/public$/.test(url); let hit = cache.get(url);
    const own = new Promise((_, rej) => { const sg = init?.signal; const ab = () => rej(Object.assign(new Error("aborted"), { name: "AbortError" })); if (sg) { if (sg.aborted) ab(); else sg.addEventListener("abort", ab, { once: true }); } });
    own.catch(() => {});
    if (!hit || (latest && Date.now() - hit.t >= 2000)) {
      const p = (async () => { const r = await ufetch(url, { signal: AbortSignal.timeout(8000) }); const body = r.ok ? await r.json() : null; return { ok: r.ok, status: r.status, json: async () => body }; })();
      hit = { t: Date.now(), p }; cache.set(url, hit); bstat.fetched++;
      p.then((x) => { if (!x.ok && cache.get(url) === hit) cache.delete(url); }).catch(() => { bstat.failed++; if (cache.get(url) === hit) cache.delete(url); }); // only a good answer is kept
    } else bstat.hits++;
    return Promise.race([hit.p, own]);
  };
}

// ---------------------------------------------------------------- calls to the game server: counted, limited, and slowed down together when the server says 429 / 503
const S = { calls: 0, c5xx: 0, c429: 0, c503: 0, net: 0, claimCalls: 0, claimsOk: 0, voteCalls: 0, votesOk: 0, voteItems: 0, votesAccepted: 0, votesCounted: 0, overOk: 0, overCounted: 0, joinCalls: 0, backoffs: 0 };
let gateUntil = 0, penalty = 0, inflight = 0; const waitQ = [];
const slot = async () => { if (inflight < CONC) { inflight++; return; } await new Promise((r) => waitQ.push(r)); };
const release = () => { const n = waitQ.shift(); if (n) n(); else inflight--; };
const hurt = (retryAfterSec) => { S.backoffs++; penalty = Math.min(60_000, Math.max(retryAfterSec ? retryAfterSec * 1000 : 0, penalty ? penalty * 2 : 2000)); gateUntil = Math.max(gateUntil, Date.now() + penalty * (0.6 + Math.random() * 0.8)); };
const heal = () => { if (penalty) { penalty = penalty < 800 ? 0 : Math.round(penalty * 0.85); } };
const headers = (ip) => ({ "content-type": "application/json", ...(LOCAL && ip ? { "x-sim-ip": ip } : {}) }); // live: Cloudflare sets the address itself

async function apiCall(p, method, path, body) {
  const wait = gateUntil - Date.now(); if (wait > 0) await sleep(wait + rnd(300));
  if (/\/join$/.test(path) && body) body = { ...body, consent: { v: CONSENT.version, boxes: Object.keys(CONSENT.K4) } };
  await slot(); let r, status = 0, j = {};
  try {
    r = await ufetch(BASE + path, { method, headers: headers(p.ip), body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(30_000) });
    status = r.status; try { j = await r.json(); } catch { /* not json */ }
  } catch (e) { S.calls++; S.net++; p.last = { status: 0, code: "network" }; p.errors.push(`net ${method} ${path.replace(/[A-Z0-9-]{6,}/g, ":id").slice(0, 40)} ${(e && e.cause && (e.cause.code || e.cause.message)) || (e && e.message) || ""}`.slice(0, 120)); throw new Error("offline"); }
  finally { release(); }
  S.calls++; p.last = { status, code: j.code || null };
  if (status >= 500) S.c5xx++; if (status === 429) S.c429++; if (status === 503) S.c503++;
  if (status === 429 || status === 503 || status === 502 || status === 504) hurt(Number(r.headers.get("retry-after")) || 0); else if (status < 400) heal();
  if (/\/claims$/.test(path)) { S.claimCalls++; if (r.ok) { S.claimsOk++; p.claimsSent++; } }
  if (/\/vote$/.test(path)) { S.voteCalls++; if (r.ok) { S.votesOk++; p.votesSent++; S.voteItems += (body?.results?.length || 0); S.votesAccepted += j.accepted || 0; S.votesCounted += j.counted || 0; p.voteReplies.push({ counted: j.counted, accepted: j.accepted, need: j.need }); } }
  if (!r.ok) { if (status >= 400) p.errors.push(`${status} ${method} ${path.replace(/[A-Z0-9-]{6,}/g, ":id").replace(/\?.*/, "")} ${j.code || j.error || ""}`.slice(0, 120)); throw Object.assign(new Error(j.error || "http " + status), { status, code: j.code, body: j }); }
  return j;
}
const getJson = async (url) => { const r = await ufetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw Object.assign(new Error("http " + r.status), { status: r.status }); return r.json(); };

// ---------------------------------------------------------------- one fake player
const players = [];
const KEYS = (x) => `${x.round ?? 1}:${x.pattern}:${x.ordinal}`;
class Player {
  constructor(i, idx) {
    this.num = i; this.idx = idx; this.empId = "TSTB" + String(i).padStart(4, "0"); this.name = "Test Player " + i; this.phone = "98" + String(10_000_000 + i).slice(-8);
    this.ip = `10.20.${(idx >> 8) & 255}.${(idx & 255) + 1}`; this.state = "new"; this.errors = []; this.last = { status: 0, code: null }; this.claimsSent = 0; this.votesSent = 0; this.voteReplies = []; this.joinTries = 0; this.stopped = false; this.light = LIGHT > 0 && rnd(1000) / 1000 < LIGHT;
    this.store = new Map(); this.store.set("cbz:device", sha(`livephones|${GAME}|${this.empId}`).slice(0, 32)); // this player's own device id, always the same for this ID: a restarted run gets the same card back
    const store = { get: (k) => (this.store.has(k) ? this.store.get(k) : null), set: (k, v) => this.store.set(k, v) };
    this.rt = new ZG.PhoneRuntime(GAME, { api: (m, p2, b) => apiCall(this, m, p2, b), getPublic: getJson, beacon: { fetcher }, verify, mono: () => performance.now(), store });
    if (this.light) this.rt.syncEngines = () => {}; // a light phone does not work out every winner itself: it follows /results (and so never votes)
  }
  get phase() { return this.state === "playing" ? this.rt.phase : this.state; }
  async start() {
    await sleep(this.idx * STAGGER + rnd(300));
    // open the link
    for (let k = 0; !this.stopped; k++) {
      await this.rt.boot();
      if (this.rt.phase === "join" || this.rt.phase === "play") break;
      if (this.rt.phase === "missing") return this.fail(`game not available: ${this.rt.error}`);
      if (k >= 12) return this.fail("could not open the game: " + this.rt.error);
      await sleep(Math.min(30_000, 2000 * 2 ** Math.min(k, 4)) + rnd(1500));
    }
    // join (what the Join button does): ID + name + location, with this device's id
    if (this.rt.phase === "join") {
      this.state = "joining";
      for (let k = 0; !this.stopped; k++) {
        this.joinTries++; S.joinCalls++;
        if (await this.rt.join(this.phone, this.name, undefined, this.empId, "Test Lab")) break;
        const { status, code } = this.last;
        if (code === "waiting" || code === "invite-full") { this.state = "waiting"; await sleep(10_000 + rnd(8000)); this.state = "joining"; continue; } // asked to the organizer: try again until let in
        if ([0, 429, 500, 502, 503, 504].includes(status) && k < 25) { await sleep(Math.min(60_000, 2000 * 2 ** Math.min(k, 5)) * (0.6 + Math.random() * 0.8)); continue; }
        return this.fail(`join refused: ${status} ${code || ""} ${this.rt.error || ""}`);
      }
    }
    if (this.stopped) return;
    this.state = "playing"; this.joinedAt = Date.now();
    while (!this.stopped) {
      const t0 = Date.now();
      try { await this.rt.tick(); } catch (e) { this.errors.push("tick " + String(e?.message || e).slice(0, 100)); }
      if (this.rt.phase === "ended" && !this.endedAt) this.endedAt = Date.now();
      await sleep(Math.max(100, TICK - (Date.now() - t0)) + rnd(600));
    }
  }
  fail(msg) { this.state = "failed"; this.failMsg = msg; }
  localKeys() { return this.rt.localOk ? new Map((this.rt.allResults || []).filter((x) => x.pattern !== "lucky").map((x) => [KEYS(x), x])) : new Map(); }
  async over() {
    const pid = this.rt.pid; if (!pid || this.stopped2) return; this.stopped2 = true;
    try { const j = await apiCall(this, "POST", `/api/z/${GAME}/over`, { pid, device: this.store.get("cbz:device") }); S.overOk++; if (j.counted !== false) S.overCounted++; this.overReply = j; } catch (e) { this.overReply = { error: String(e.message).slice(0, 80), status: e.status }; }
  }
  row() {
    const v = this.state === "playing" || this.state === "ended" ? this.rt.view() : null;
    return { empId: this.empId, name: this.name, light: this.light, state: this.phase, pid: this.rt.pid, joinTries: this.joinTries, failMsg: this.failMsg || null, numbersSeen: v ? v.log.length : 0, claimsSent: this.claimsSent, votesSent: this.votesSent, lastVoteReply: this.voteReplies.at(-1) || null, over: this.overReply || null,
      won: v ? v.won.map((w) => ({ round: w.round, pattern: w.pattern, ordinal: w.ordinal, idx: w.idx })) : [], results: v ? v.results.map((x) => ({ round: x.round ?? 1, pattern: x.pattern, ordinal: x.ordinal, idx: x.idx, count: x.count })) : [], localWinners: v ? v.localWinners : false, endedByPrizes: v ? v.endedByPrizes : false, errors: this.errors.slice(0, 8), nErrors: this.errors.length };
  }
}

// ---------------------------------------------------------------- run
const out = { game: GAME, tag: TAG, base: BASE, via, from: FROM, to: TO, players: N, light: LIGHT, bundle: { file: ZFILE, sha8: sha(zsrc).slice(0, 8) }, started: new Date().toISOString() };
let serverResults = [], lastResultsErr = null, finished = false;
const t0 = Date.now(), hhmmss = () => new Date().toISOString().slice(11, 19);
const pull = async () => { try { serverResults = (await getJson(`${BASE}/api/z/${GAME}/results`)).results || serverResults; lastResultsErr = null; } catch (e) { lastResultsErr = String(e.message); } };
const counts = () => { const m = {}; for (const p of players) m[p.phase] = (m[p.phase] || 0) + 1; return m; };
const expectedKeys = () => { const s = new Set(); for (const p of players) for (const k of p.localKeys().keys()) s.add(k); return s; };
const numbersMax = () => Math.max(0, ...players.filter((p) => p.state === "playing").map((p) => p.rt.view().log.length));
const line = (tag2 = "") => { const c = counts(); return `[${TAG}] ${hhmmss()} ${tag2}players ${N} phases ${JSON.stringify(c)} numbers ${numbersMax()}/${75} calls ${S.calls} 5xx ${S.c5xx} 429 ${S.c429} 503 ${S.c503} net ${S.net} claims ${S.claimsOk} votes ${S.votesOk} (items ${S.voteItems}, accepted ${S.votesAccepted}) winners-recorded ${serverResults.length}/${expectedKeys().size}${penalty ? " backoff " + Math.round(penalty / 1000) + "s" : ""}`; };
const save = () => {
  const expected = expectedKeys(), srv = new Map(serverResults.map((x) => [KEYS(x), x]));
  const missing = [...expected].filter((k) => !srv.has(k)), mismatch = [];
  for (const p of players) for (const [k, x] of p.localKeys()) { const s = srv.get(k); if (s && (s.idx !== x.idx || s.count !== (x.winners?.length ?? x.count))) mismatch.push(`${p.empId} ${k}: phone idx ${x.idx} count ${x.winners?.length ?? x.count}, server idx ${s.idx} count ${s.count}`); }
  out.updated = new Date().toISOString(); out.seconds = Math.round((Date.now() - t0) / 1000); out.phases = counts(); out.stats = { ...S, beacon: bstat };
  out.summary = { joined: players.filter((p) => p.rt.pid).length, failed: players.filter((p) => p.state === "failed").length, ended: players.filter((p) => p.rt.phase === "ended").length, expectedResults: expected.size, serverResults: serverResults.length, missingOnServer: missing, disagreements: mismatch.slice(0, 20), resultsError: lastResultsErr };
  out.serverResults = serverResults; out.perPlayer = players.map((p) => p.row());
  writeFileSync(`out-${TAG}.json`, JSON.stringify(out, null, 1));
};
const finish = async (why, code = 0) => {
  if (finished) return; finished = true;
  console.log(`[${TAG}] ${hhmmss()} finishing (${why}): telling the server the game is over`);
  const ended = players.filter((p) => p.rt.pid && p.rt.phase === "ended"); let i = 0;
  await Promise.all(Array.from({ length: Math.min(10, ended.length) }, async () => { while (i < ended.length) await ended[i++].over(); }));
  await pull(); players.forEach((p) => { p.stopped = true; }); save();
  console.log(line()); console.log(`[${TAG}] summary ${JSON.stringify(out.summary).slice(0, 600)}`); console.log(`[${TAG}] DONE`);
  process.exit(code);
};
process.on("SIGINT", () => { finish("interrupted", 130); setTimeout(() => process.exit(130), 15_000).unref(); });

console.log(`[${TAG}] game ${GAME} at ${BASE} (${via}); players TSTB${String(FROM).padStart(4, "0")}..TSTB${String(TO).padStart(4, "0")} (${N}), tick ${TICK} ms, stagger ${STAGGER} ms, light ${LIGHT}${FAKE ? ", FAKE beacon " + FAKE : ""}; phone code ${ZFILE.replace(/\\/g, "/").split("/").slice(-3).join("/")} sha ${out.bundle.sha8}`);
for (let i = FROM; i <= TO; i++) players.push(new Player(i, i - FROM));
players.forEach((p) => p.start().catch((e) => p.fail("crashed: " + (e && e.stack || e).toString().slice(0, 200))));

let lastLine = 0, allEndedAt = 0;
setInterval(async () => {
  const now = Date.now();
  if (now - t0 > MAXMS) return finish("time limit", 3);
  const live = players.filter((p) => p.state !== "failed");
  if (!live.length && players.every((p) => p.state === "failed")) { save(); console.log(line("ALL FAILED ")); players.slice(0, 5).forEach((p) => console.log("  ", p.empId, p.failMsg)); return finish("nobody could join", 1); }
  const settled = live.length > 0 && live.every((p) => p.rt.pid && p.rt.phase === "ended");
  if (settled && !allEndedAt) { allEndedAt = now; console.log(`[${TAG}] ${hhmmss()} every joined phone has ended; waiting up to ${GRACE / 1000}s for the server to record the winners`); }
  if (now - lastLine >= 30_000) { lastLine = now; await pull(); save(); console.log(line()); }
  if (allEndedAt) { await pull(); const need = expectedKeys().size; if ((need > 0 && serverResults.length >= need && now - allEndedAt > 8000) || now - allEndedAt > GRACE) return finish(serverResults.length >= need ? "winners recorded" : "grace time over"); }
}, 2000);
