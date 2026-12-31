/* Corporate Bingo, the organizer console: ONE page with numbered, colourful steps that talk you through the game (see docs/ROLES_AND_CONSOLE_SPEC.md).
   Organizer and Host see ten steps; a Co-host sees three. It works on the owner's own machine; the game itself runs on the phones.
   The page holds the sign-in key only in this tab's session. Choices are tap chips, never drop-down lists. */
(function () {
  const ZG = window.ZG;
  if (new URLSearchParams(location.search).get("flow") === "new") return; // the NEW organizer flow (pack/zc-flow.js) draws this page instead
  const $app = document.getElementById("app");
  const q = new URLSearchParams(location.search);
  const BASE = (q.get("api") || "").replace(/\/$/, "");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ss = { get: (k) => (window.CTK ? window.CTK.get(k) : (() => { try { return sessionStorage.getItem(k); } catch { return null; } })()), set: (k, v) => { if (window.CTK) window.CTK.set(k, v); else { try { sessionStorage.setItem(k, v); } catch {} } } };
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let secret = ss.get("cbz-org") || "";
  { const m = location.hash.match(/^#(?:host|cohost)=(cb[hc]_[0-9a-f]{48})$/); if (m) { secret = m[1]; ss.set("cbz-org", secret); history.replaceState(null, "", location.pathname + location.search); } } // a Host or Co-host link: the key leaves the address bar at once
  { const k = q.get("k"); if (k && /^cb[hca]_[0-9a-f]{48}$/.test(k)) { secret = k; ss.set("cbz-org", secret); q.delete("k"); const rest = q.toString(); history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "")); } }
  let eid = q.get("e") || "";
  const ACT = (q.get("do") || "").toLowerCase(); // a hand-over link from the AI assistant: opens the exact card; the organizer presses the button
  const QUICK = q.get("quick") === "1";
  const NEWGAME = q.get("new") === "1"; // the link on a participant's ticket: "Create a new game as an organizer"
  const NEWDEMO = q.get("demo") === "1"; // from the website: start a demo game (10 people, ₹ 0) right away
  // A demo pass link (zc.html?pass=...): the long secret in it is kept in this browser until the person is signed in, then used once, then forgotten. Nothing about it is shown to anybody else.
  { const pt = (q.get("pass") || "").toLowerCase(); if (/^[0-9a-f]{32}$/.test(pt)) { ls.set("cbz-pass", JSON.stringify({ t: pt, at: Date.now() })); q.delete("pass"); try { const rest = q.toString(); history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "")); } catch { /* the address stays */ } } }
  // A browser AI may open this page in a new tab, and a tab holds the key only for itself: another open tab of the same browser can hand it over (same site, same browser, never stored).
  const bc = typeof BroadcastChannel === "function" ? new BroadcastChannel("cbz-org-key") : null;
  const consoleTab = () => { try { return sessionStorage.getItem("cbz-tab") === "1"; } catch { return false; } }; // a tab the console opened never gives its key to another tab (which would keep it), and asks for none
  const OLD_HOUSES = []; // the shared table (ZG.PRIZE_HOUSES) is the only source of the houses
  const HOUSES = ZG && Array.isArray(ZG.PRIZE_HOUSES) && ZG.PRIZE_HOUSES.length ? ZG.PRIZE_HOUSES : OLD_HOUSES;
  const NAMES = Object.fromEntries(HOUSES.map((h) => [h.id, h.label]));
  const call = async (method, path, body) => {
    let r;
    try { r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", "x-organizer": secret }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { const err = Object.assign(new Error("The service could not be reached. Please check your internet and try again."), { status: 0 }); guided(err, method, path, body); throw err; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const err = Object.assign(new Error(j.error || "http " + r.status), { code: j.code, status: r.status, needPack: j.needPack, payments: j.payments }); guided(err, method, path, body); throw err; }
    return j;
  };
  const STEP_NAMES = ["Date and time", "Number of participants", "Set Prizes", "Set Brand Moments", "Make hosts and co-hosts", "Invite and share links", "Check and publish", "Pay", "Game day", "After the game"];
  /** the guide (guide.js): a failed action explains itself, says what to do, and takes the person to the exact step and box; "Done?" brings them back here */
  function guided(err, method, path, body) {
    if (!window.CTG) return; const where = path.split("?")[0].replace(/\/[A-Za-z0-9_-]{6,}(?=\/|$)/g, "/..."); CTG.wrap(err, { what: method + " " + where });
    if (method === "GET" || err.status === 401) return;
    err.guided = true;
    const open = S.open || 0;
    CTG.watch(err, { retry: () => call(method, path, body), back: open ? { step: open, label: STEP_NAMES[open - 1] || "where you were" } : null }); // the screen's own message is upgraded in place by guide.js; if the screen shows nothing, the guide does
  }
  const S = { kind: "", annNote: "", aiMsg: ss.get("cbz-aimsg") || "", contact: { email: ss.get("cbz-email") || "", phone: ss.get("cbz-phone") || "" }, info: null, people: [], claims: [], control: null, results: [], store: null, log: [], note: "", history: null, busy: false,
    open: 0, sheet: false, q: -1, f: null, sum: null, team: null, teamNote: "", teamLinks: {}, teamWa: {}, myId: "", coh: null, cohErr: "", done: {}, mode: "type", recent: [], acct: false, hostN: 0 };
  const role = () => (S.kind === "cohost" ? "cohost" : S.kind === "host" ? "host" : /^(partner|refer|sales)/.test(S.kind) ? "partner" : "organizer");
  const isOrg = () => role() === "organizer";
  const hostKeyOn = () => !!(S.info && S.info.hostPause); // the Host signs pause and resume with its own key; the server says which games have it
  const RXSW = /[?&]rx=1(?:&|$)/.test(location.search); // the switch for the comic reactions shows only on pages opened with ?rx=1
  const canRun = () => role() === "organizer" || role() === "host"; // the full game console
  const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const pad2 = (n) => String(n).padStart(2, "0");
  const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } })();
  /** How far the organizer's time zone is ahead of UTC at the instant ms (daylight saving included). */
  const tzOffsetMs = (ms) => { try { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)); const g = (k) => Number(p.find((x) => x.type === k).value); return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(ms / 1000) * 1000; } catch { return 0; } };
  /** The UTC instant of a wall-clock time in the organizer's time zone. */
  const localToUtc = (y, mo, d, h, mi) => { const guess = Date.UTC(y, mo - 1, d, h, mi); return guess - tzOffsetMs(guess - tzOffsetMs(guess)); };
  const tzName = () => TZ.replace(/_/g, " ");
  const istNow = () => new Date(Date.now() + tzOffsetMs(Date.now())); // a date whose UTC fields read as the organizer's wall clock
  const istDateStr = (d) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  const dmy = (ms) => new Date(ms).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const money = (n) => "₹ " + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const inIndia = () => /^Asia\/(Kolkata|Calcutta)$/.test(TZ);
  /** The price in both currencies, the one the organizer is likelier to pay in first. */
  const priceText = (s) => (s.priceUsd ? (inIndia() ? money(s.priceInr) + " or " + usd(s.priceUsd) : usd(s.priceUsd) + " or " + money(s.priceInr)) : money(s.priceInr));
  const usd = (n) => "US$ " + Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  /** 1.9.5 (WO-15, owner answer A on D-21): the free game's price in the organizer's money. Outside India it reads US$ 0, never rupees. */
  const zeroPrice = () => (inIndia() ? "₹ 0" : "US$ 0");
  const randId = () => "E" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const copyText = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
  async function latestRound() { const x = await ZG.fetchRound("latest"); return x ? x.round : null; }

  // ---------- the steps ----------
  // [number, title, colour, short hint (shown when the step is open or has nothing to summarise), what the console says when you open it]
  const FULL = [
    [1, "Date and time of the game", "blue", "Pick the occasion, day and time.", "Hello, and welcome. Start with the basics."],
    [2, "Number of participants", "aqua", "How many participants, and how the game runs.", "Good. Now, how many participants, and how should it run?"],
    [3, "Set Prizes", "violet", "Tick the prizes. Pick what each one is.", "Now the fun part: prizes."],
    [4, "Set Brand Moments", "magenta", "Add your message or video. Test it first.", "Want your brand in the breaks?"],
    [5, "Make hosts and co-hosts", "green", "Add Hosts and Co-hosts. Send each link to one person.", "Who is helping you?"],
    [6, "Invite and Share links", "yellow", "Share the link. Add your people.", "Time to bring people in."],
    [7, "Check and publish", "orange", "Check everything. Then publish.", "Almost there. One last look."],
    [8, "Pay", "lime", "Pay once, before the start time.", "Last thing: payment."],
    [9, "Game day", "violet", "Run the game. Message your guests.", "It is game day."],
    [10, "After the game", "red", "Get your report. Delete data if you want.", "That was fun. Here is what is left."],
  ];
  const COH = [
    [1, "Today's game", "blue", "See the game and its payment.", "Hi. Here is the game."],
    [2, "Invite people", "green", "Send your link to your people.", "Bring your people in."],
    [3, "Payment", "orange", "Anyone can pay. Then the game is on.", "One more thing: payment."],
  ];
  const ROLE_NOTE = { organizer: "You made this game. You can do everything.", host: "You have the Organizer's rights for this game. Not the account.", cohost: "You can invite people and pay. Nothing else.", partner: "This is your partner area." };
  const steps = () => (role() === "cohost" ? COH : FULL);
  const doneKey = () => "cbz-prog-" + eid + "-" + role();
  const loadDone = () => { try { S.done = JSON.parse(ls.get(doneKey()) || "{}") || {}; } catch { S.done = {}; } };
  const saveDone = () => ls.set(doneKey(), JSON.stringify(S.done));
  const markDone = (n) => { S.done[n] = 1; saveDone(); };
  /** A step is done when the owner said so, or when the game itself proves it. */
  const isDone = (n) => !!S.done[n] || (role() !== "cohost" && n === 7 && !!S.info && !S.draft) || (role() !== "cohost" && n === 8 && !!S.info && !S.draft && payState().paid) || (role() === "cohost" && n === 3 && payState().paid)
    || (role() !== "cohost" && n <= 6 && !!S.started && !S.draft) // the game has started: steps 1-6 are locked, so they are done whether or not anyone pressed "Save and continue"
    || (role() !== "cohost" && n === 9 && gameEnded()) || (role() !== "cohost" && n === 10 && !!(S.life && (S.life.purged || S.life.reportSent)));
  const nextStep = () => steps().find((s) => !isDone(s[0])) || null;
  /** The game is over: the server's life record says so (the phones agreed it ended early because every prize was won, endSrc "phones"; or the end bound passed: the last of the 75 numbers of the last round, or the organizer's stop), or the report already went out, or this page itself saw the last number of the last round. Never true for a draft, a cancelled game or one that did not start. */
  const gameEnded = () => !!(S.life && (S.life.purged || S.life.reportSent))
    || (!!S.started && !S.draft && !isCancelled() && !didNotStart() && (!!(S.life && (S.life.endSrc === "phones" || (S.life.endMs && S.life.endMs <= Date.now()))) || ((S.log || []).length >= 75 && (S.round || 1) >= ((S.cfg && S.cfg.rounds) || 1))));

  // ---------- who paid ----------
  /** One payment is enough for the game. The server says who paid; until it does, the old signals (published and not unpaid) stand in. */
  function payState() {
    const p = (S.sum && S.sum.payment && typeof S.sum.payment === "object" ? S.sum.payment : null) || (S.coh && S.coh.payment && typeof S.coh.payment === "object" ? S.coh.payment : null);
    if (p && p.status) return { paid: p.status === "paid", confirming: p.status === "confirming", paidBy: p.paidBy || "", paidMs: p.paidMs || 0 };
    if (S.coh && typeof S.coh.payment === "string") return { paid: S.coh.payment === "paid", confirming: S.coh.payment === "confirming", paidBy: "", paidMs: 0 };
    return { paid: !!S.info && !S.draft && !S.unpaid, paidBy: "", paidMs: 0 };
  }
  /** A game for 10 people or fewer is ₹ 0: a real game in every other way, so no screen marks it. */
  const DEMO_CAP = 10;
  var DEMO_GAME = false; // FLAG (OFF): the free demo game, labelled "Demo" on every screen. Flip together with DEMO_GAME in apps/edge/src/demo.ts after the audit.
  const isFree10 = () => { const c = Number((S.info && S.info.cap) || (S.sum && S.sum.limit) || (S.coh && S.coh.cap) || 0); return c > 0 && c <= DEMO_CAP; };
  const payLabel = (p) => (p.paid && isFree10() ? zeroPrice() + " · nothing to pay" : p.paid ? "Paid" : p.confirming ? "Confirming your payment..." : S.draft ? "Draft · not published yet" : "Payment pending for this game");
  const isCancelled = () => !!(S.cancelDone || (S.sum && (S.sum.cancelled || S.sum.status === "cancelled")) || (S.coh && S.coh.cancelled) || (S.info && S.info.cancelled));
  const WHO = { organizer: "Organizer", host: "Host", "co-host": "Co-host", cohost: "Co-host" };

  // ---------- the choices (the form state: it lives here, so a refresh never loses what you are typing) ----------
  // 1.9.5 (WO-15, D-21 A): "Diwali party" is offered only to an organizer in India; elsewhere the list has no Diwali example.
  const OCC = ["Team event", "Holiday party", "All-hands opener", "New-hire welcome", "Customer event", "Friday team break", "Family day", ...(inIndia() ? ["Diwali party"] : []), "Other"];
  const TIMES = [["09:00", "9 am"], ["10:00", "10 am"], ["12:00", "12 pm"], ["13:00", "1 pm"], ["15:00", "3 pm"], ["16:00", "4 pm"], ["18:00", "6 pm"], ["19:00", "7 pm"], ["other", "Other time"]];
  const HS = HOUSES.map((h) => [h.id, h.label, h.how, h.max]); // [id, label, how to win, most winners]
  const maxOf = (k) => (HS.find((h) => h[0] === k) || [0, 0, 0, 5])[3];
  const BUNDLES = { Classic: { line: 1, corners: 1, x: 1, blackout: 1 }, Simple: { line: 1, blackout: 1 }, Rich: { line: 3, corners: 1, x: 1, frame: 1, stamp: 1, blackout: 2 } };
  // [key, label, currency prefix, what to ask]. "Decide later" saves an empty prize; "No prize" saves the words No prize, so the card shows them.
  const PT = [["voucher", "Gift card", "", inIndia() ? "Amount, for example $25 or ₹ 1000" : "Amount, for example $25"], ["hamper", "Gift hamper", "", "What is in it? (optional)"], ["phone", "Smartphone", "", "Which one? (optional)"], ["watch", "Smart watch", "", "Which one? (optional)"], ["earbuds", "Earbuds or headphones", "", "Which one? (optional)"], ["tablet", "Tablet or laptop", "", "Which one? (optional)"], ["holiday", "Holiday or weekend stay", "", "Where?"], ["dinner", "Restaurant gift card", "", "Amount, for example $50"], ["movie", "Movie tickets", "", "How many tickets?"], ["dayoff", "Extra day off", "", ""], ["other", "Something else", "", "Type the prize"], ["later", "Decide later", "", ""], ["none", "No prize", "", ""]];
  const KINDS = [["msg", "Type a message"], ["yt", "YouTube link"], ["vid", "Paste video file link"], ["aud", "Paste audio file link"]];
  const SERVER_KIND = { msg: "speech", yt: "youtube", vid: "file", aud: "file", slides: "slides" };
  const DEFAULT_TITLE = "A message from your organizer";
  const ptOf = (k) => PT.find((p) => p[0] === k);
  /** The words a prize choice becomes on the card. */
  function prizeText(pt, pd) {
    const p = ptOf(pt), d = String(pd || "").trim();
    if (!p || pt === "later") return "";
    if (pt === "none") return "No prize";
    if (pt === "other") return d || "Something else";
    return p[1] + (d ? (p[2] ? ": ₹" + d.replace(/^(Rs\.?|₹)\s*/i, "") : ": " + d) : "");
  }
  /** The other way round: a saved prize text becomes a choice again. */
  function prizeFrom(text) {
    const t = String(text || "").trim();
    if (!t) return { pt: "later", pd: "" };
    if (t === "No prize") return { pt: "none", pd: "" };
    for (const p of PT.filter((x) => !["later", "none", "other"].includes(x[0]))) {
      if (t === p[1]) return { pt: p[0], pd: "" };
      if (t.startsWith(p[1] + ": ")) return { pt: p[0], pd: t.slice(p[1].length + 2).replace(/^(Rs|₹)\s*/, "") };
    }
    return { pt: "other", pd: t };
  }
  const ptext = (pt, pd) => (pt === "later" ? "Decide later" : pt === "none" ? "No prize" : prizeText(pt, pd) || "Not chosen");
  const mediaKind = (u) => (/\.(mp3|m4a|aac|wav|ogg|oga)([?#]|$)/i.test(u) ? "aud" : "vid");
  /** A saved brand moment becomes a row of the form. */
  function momentFrom(b) {
    if (!b) return { k: "msg", v: "", t: "", s: "" };
    const url = b.mediaUrl || "";
    const k = b.kind === "slides" ? "slides" : b.kind === "youtube" ? "yt" : b.kind === "file" ? mediaKind(url) : url ? (/youtu/i.test(url) ? "yt" : mediaKind(url)) : "msg";
    return { k, v: url, t: b.title || "", s: b.seconds ? String(b.seconds) : "", ...(b.after && !b.auto ? { after: b.after } : {}) };
  }
  const momentEmpty = (m) => !(m.t || "").trim() && !(m.v || "").trim();
  /** A row of the form becomes what the server saves. Rows with nothing in them are left out. */
  function momentOut(m, withAfter) {
    if (momentEmpty(m)) return null;
    const kind = SERVER_KIND[m.k] || "speech";
    const b = { kind, title: (m.t || "").trim() || DEFAULT_TITLE };
    if (m.k !== "msg" && (m.v || "").trim()) b.mediaUrl = m.v.trim();
    if (String(m.s || "").trim()) b.seconds = Number(m.s);
    if (withAfter && m.after) b.after = m.after;
    return b;
  }
  const dayOpts = () => { const base = istNow(), out = []; for (let i = 0; i < 5; i++) { const d = new Date(base.getTime() + i * 86400000); out.push([istDateStr(d), i === 0 ? "Today" : i === 1 ? "Tomorrow" : DOW[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()]]); } return out; };
  const whoNow = () => { const w = (S.sum && S.sum.whoCanJoin) || S.whoCanJoin; return w === "anyone" ? "anyone" : "list"; };
  const maxFor = (t) => ({ op: t, mid: 3 * t, cl: t });

  /** Builds the form from what the server holds. */
  function formFromServer() {
    const c = S.cfg || ZG.defaultCfg(), t = c.tickets === 2 ? 2 : 1, inf = S.info || {};
    const blank = S.cloneNew === eid && S.cloneDated !== eid; // a game made like another: the date and time are picked again
    const start = inf.startMs ? new Date(inf.startMs + tzOffsetMs(inf.startMs)) : new Date(Date.now() + 86400000 + tzOffsetMs(Date.now() + 86400000));
    const date = istDateStr(start), time = pad2(start.getUTCHours()) + ":" + pad2(start.getUTCMinutes());
    const nm = (c.name || "").trim();
    const f = { occ: nm ? (OCC.includes(nm) && nm !== "Other" ? nm : "Other") : "Team event", oname: nm && !OCC.includes(nm) ? nm : "", day: blank ? "" : dayOpts().some((d) => d[0] === date) ? date : "other", dayo: blank ? "" : date, time: blank ? "" : TIMES.some((x) => x[0] === time) ? time : "other", timeo: blank ? "" : time,
      cap: String(inf.cap || 250), ver: c.verify === "id" || c.verify === "both" ? c.verify : "mobile", emp: !!c.employeesOnly, idk: c.idKind === "email" ? "email" : "emp", room: !!(inf.roomMode || c.roomMode), tix: String(t), mk: (inf.mark || c.mark) === "tap" ? "tap" : "auto", gj: inf.joinPhone === true || c.join === "phone" ? "phone" : "name", spd: String(inf.callSeconds || 12), cm: inf.callMode === "host" ? "host" : "auto", rnd: String(c.rounds || 1), who: whoNow(),
      inv: !!(c.invites && c.invites.on), per: String((c.invites && c.invites.per) || 4), cats: ((c.invites && c.invites.cats) || ["family", "colleagues"]).slice(), bundle: "", hs: {}, ph: "",
      /* mark and join come from the game's own info: the cfg built from the people list does not carry them */ legacy: { tix: t !== 1, mk: (inf.mark || c.mark) === "tap", spd: inf.callSeconds && Number(inf.callSeconds) !== 12 ? String(inf.callSeconds) : "", gj: inf.joinPhone === true || c.join === "phone" } }; // B01: an older game that uses a non-default choice keeps seeing it; a new game never shows these four choices
    for (const [k] of HS) f.hs[k] = { on: false, n: 1, pt: "later", pd: "", orig: [] };
    for (const l of c.rewards || []) { const k = l.pattern, h = f.hs[k]; if (!h) continue; h.on = true; h.n = Math.max(h.n, l.ordinal); h.orig[l.ordinal - 1] = l.text || ""; }
    for (const [k] of HS) { const h = f.hs[k]; if (h.on) { const a = prizeFrom(h.orig[0]); h.pt = a.pt; h.pd = a.pd; h.same = h.orig.every((x) => (x || "") === (h.orig[0] || "")); h.diff = !h.same; if (h.diff) h.per = Array.from({ length: h.n }, (_, i) => prizeFrom(h.orig[i])); } }
    f.ph = (HS.find(([k]) => f.hs[k].on) || ["blackout"])[0];
    const pad = (arr, n) => { const o = arr.slice(0, n); while (o.length < n) o.push({ k: "msg", v: "", t: "", s: "" }); return o; };
    const lk = (c.breaks || []).filter((b) => b.kind === "lucky"), mk = (c.breaks || []).filter((b) => b.kind !== "lucky");
    f.brand = Object.assign({ name: "", color: "", logo: "" }, inf.brand || (S.sum && S.sum.brand) || {}); f.opN = (c.opening || []).length; f.op = pad((c.opening || []).map(momentFrom), 2);
    f.midN = mk.length; f.mid = pad(mk.map(momentFrom), 6);
    f.clN = (c.closing || []).length; f.cl = pad((c.closing || []).map(momentFrom), 2);
    f.lucky = lk.map((b) => { const a = prizeFrom(b.title === "Lucky draw" ? "" : b.title); return { win: String(b.winners || 3), style: b.style === "scratch" ? "scratch" : "draw", pt: a.pt, pd: a.pd, ...(b.after && !b.auto ? { after: b.after } : {}) }; });
    return f;
  }
  const getP = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), S.f);
  const setP = (path, v) => { const ks = path.split("."), last = ks.pop(); const o = ks.reduce((x, k) => x[k], S.f); o[last] = v; qClear(path); };
  /* 1.8.1 (owner, 5 Dec): every question in steps 1-4 says where it stands. A dark blue "Completed" once it is saved and unchanged;
     a maroon "Please recheck" with one line saying what to fix, only after a Save found it wrong (never before the person has tried). */
  const qTop = (path) => String(path).split(".")[0];
  const Q_EXTRA = { brandcolor: 4 }; // a question with its own mark that is not a saved key of its own (the accent colour is part of "brand")
  const qStep = (top) => Q_EXTRA[top] || [1, 2, 3, 4].find((n) => GROUPS[n].includes(top)) || 0;
  const fieldErr = (field, msg) => Object.assign(new Error(msg), { field }); // field: one question key, or a list of them
  // answers that belong together: changing one takes the cross off the other (the chip and its own typed box; a switch and the questions it shows)
  const Q_LINK = { day: ["dayo"], dayo: ["day"], time: ["timeo"], timeo: ["time"], occ: ["oname"], oname: ["occ"], inv: ["cats", "per"], bundle: ["hs"] };
  const Q_LINK_PATH = { "brand.color": ["brandcolor"] }; // only picking a colour answers "Pick an accent colour" (typing the name does not)
  const Q_PAIR = { day: ["dayo"], dayo: ["day"], time: ["timeo"], timeo: ["time"], occ: ["oname"], oname: ["occ"] }; // one answer in two parts: Completed only while both parts are as saved
  const qClear = (path) => { if (!S.bad) return; const p = String(path), top = qTop(p); for (const k of Object.keys(S.bad)) if (k === top || p === k || p.startsWith(k + ".") || (Q_LINK[top] || []).includes(k) || (Q_LINK_PATH[p] || []).includes(k) || ((top === "day" || top === "dayo") && (k === "time" || k === "timeo") && S.bad[k] === MSG_PAST)) delete S.bad[k]; }; // a new day also answers "that time has already passed" (not an empty time)
  /** Is the question of this key on the screen now? (a cross on a question that is not shown is never counted) */
  const qShown = (k) => {
    const f = S.f || {}; if (k === "oname") return f.occ === "Other"; if (k === "dayo") return f.day === "other"; if (k === "timeo") return f.time === "other"; if (k === "cats" || k === "per") return !!f.inv;
    const m = /^(op|mid|cl)\.(\d+)$/.exec(k); if (m) return Number(m[2]) < (Number(f[m[1] + "N"]) || 0);
    return true;
  };
  const qSame = (k) => { const j = JSON.stringify(S.f[k] === undefined ? null : S.f[k]); return j === JSON.stringify(S.fBase[k] === undefined ? null : S.fBase[k]) || !!(S.saved && S.saved[k] === j); };
  const qDone = (top) => { const n = qStep(top); if (!n || !S.f || !S.fBase || !isDone(n)) return false; const v = S.f[top]; if (v === undefined || v === null || v === "") return false; return qSame(top) && (Q_PAIR[top] || []).filter(qShown).every(qSame); }; // a hidden own box (a chip is chosen) does not count
  /** What the marks of one step say now (a cross, or Completed, for each question): a typed change that alters it redraws the step. */
  const qSig = (top) => { const n = qStep(top); return JSON.stringify([Object.keys(S.bad || {}).sort(), n ? GROUPS[n].map((k) => (qDone(k) ? 1 : 0)) : []]); };
  const qMarkIn = (key) => { if (S.bad && S.bad[key]) return `<span class="zc-qm zc-qm-bad" data-qm="${key}"><span aria-hidden="true">&#10007;</span> Please recheck</span>`; return !String(key).includes(".") && qDone(key) ? `<span class="zc-qm zc-qm-ok" data-qm="${key}"><span aria-hidden="true">&#10003;</span> Completed</span>` : ""; };
  const qMark = (key) => `<span class="zc-qmw" data-qmw="${key}">${qMarkIn(key)}</span>`; // a holder, so a mark can change in place while the person types (no redraw)
  const qWhy = (key) => (S.bad && S.bad[key] ? `<span class="zc-qbad" id="qbad-${String(key).replace(/\./g, "-")}" data-qb="${key}" role="alert">${esc(S.bad[key])}</span>` : "");
  /** While the person types: update every mark, take away a line whose cross has gone, and update the step heading, all in place.
      The box being typed in is never rebuilt or refocused (a rebuilt date or time box would send the next key to the wrong part). */
  function qPatch() {
    document.querySelectorAll("[data-qmw]").forEach((w) => { const h = qMarkIn(w.getAttribute("data-qmw")); if (w.innerHTML !== h) w.innerHTML = h; });
    document.querySelectorAll(".zc-qbad[data-qb]").forEach((q) => { if (!(S.bad && S.bad[q.getAttribute("data-qb")])) q.remove(); });
    document.querySelectorAll("[data-qhead]").forEach((w) => { const h = qHeadIn(Number(w.getAttribute("data-qhead"))); if (w.innerHTML !== h) w.innerHTML = h; });
  }
  const badIn = (n) => Object.keys(S.bad || {}).filter((k) => qStep(qTop(k)) === n && qShown(k)).length;
  const usedMoments = () => { const f = S.f, t = Number(f.tix) || 1, lim = maxFor(t); const n = (rows, N, cap) => rows.slice(0, Math.min(N, cap)).filter((m) => !momentEmpty(m)).length; return n(f.op, f.opN, lim.op) + n(f.mid, f.midN, lim.mid) + f.lucky.length + n(f.cl, f.clN, lim.cl); };

  // ---------- small pieces ----------
  const LBL_KEY = { "f-brand-name": "brand" }; // a label whose box is part of a bigger answer
  const lbl = (id, t) => { const s = String(id), key = LBL_KEY[s] || (s.startsWith("f-") && !s.slice(2).includes("-") ? s.slice(2) : ""); return key && qStep(key) ? `<span class="zc-lblrow"><label class="zc-lbl" for="${id}">${t}</label>${qMark(key)}</span>${qWhy(key)}` : `<label class="zc-lbl" for="${id}">${t}</label>`; };
  const fid = (path) => "f-" + path.replace(/\./g, "-");
  const inp = (path, o = {}) => `<input id="${fid(path)}" class="zc-in" data-fi="${path}"${o.type ? ` type="${o.type}"` : ""}${o.ph ? ` placeholder="${esc(o.ph)}"` : ""}${o.max ? ` maxlength="${o.max}"` : ""}${o.attrs ? " " + o.attrs : ""} value="${esc(getP(path))}">`;
  const chip = (path, v, l, multi) => { const cur = getP(path); const on = multi ? (cur || []).includes(v) : String(cur) === String(v); return `<button type="button" class="zc-chip${on ? " on" : ""}" data-ck="${path}" data-v="${esc(v)}"${multi ? ' data-multi="1"' : ""} aria-pressed="${on}">${esc(l)}</button>`; };
  const gid = (path) => "gl-" + path.replace(/\./g, "-");
  // one small line under every group of tick boxes and under every single tick box: what it is for
  const HINTS = {
    occ: "The kind of event. It becomes the name of your game.", day: "The day guests should be ready.", time: "The time guests should be ready. The first number comes 2 minutes later.",
    cap: "Invited guests count too.", tix: "How many cards each person plays with.", mk: "Both play the same. Only the feel of the card is different.", spd: "A new number comes every 12 seconds.",
    rnd: "How many full games in a row. Each round has new cards and new numbers.", who: "Decides who gets straight in and who waits for your yes.", gj: "What a guest types on the common link.",
    ver: "What a person must type to get in.", idk: "Employee, Associate, Vendor or Member ID or Email ID: one choice for the whole game. The list decides who is in.", emp: "Tick this for a staff-only game: only people on your list can play and nobody can invite anyone.",
    inv: "Each guest sends the invites on WhatsApp. The people they invite can play, but cannot invite anyone else.", per: "The most people one guest can invite.", cats: "The kinds of guests they may invite.",
  };
  const hintOf = (path) => (HINTS[path] ? `<span class="zc-hint2">${HINTS[path]}</span>` : "");
  const grp = (path, label, opts, multi) => `<span class="zc-lblrow"><span class="zc-lbl" id="${gid(path)}">${label}</span>${path.includes(".") ? "" : qMark(path)}</span>${path.includes(".") ? "" : qWhy(path)}<div class="zc-chips" role="group" aria-labelledby="${gid(path)}">${opts.map(([v, l]) => chip(path, v, l, multi)).join("")}</div>${hintOf(path)}`;
  const bchip = (path, label) => { const on = !!getP(path); return `<button type="button" class="zc-chip${on ? " on" : ""}" data-bool="${path}" aria-pressed="${on}">${esc(label)}</button>${hintOf(path)}`; };
  const cont = (n, label) => `<div class="zc-foot"><button class="zc-btn" type="button" data-save="${n}">${label || "Continue"}</button></div>`;
  const save = (n, label) => `<div class="zc-foot"><button class="zc-btn" type="button" data-save="${n}">${label || "Save and continue"}</button></div>`;
  const small = (t, extra) => `<p class="zc-small"${extra ? " " + extra : ""}>${t}</p>`;
  const rowl = (left, right) => `<div class="zc-rowl"><span>${left}</span>${right || ""}</div>`;
  const lockedGame = () => !!S.started && !S.draft && !S.unpaid;
  const lockedNote = () => small("The game has started, so this can no longer be changed.");
  const when = (ms) => dmy(ms).replace(/,/g, "");
  const ist = (ms) => dmy(ms); // a friendly date and time, for example 11 Jan 2027, 3:16 pm
  const dayIst = (ms) => new Date(ms).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  const pl = (n, one, many) => n + " " + (n === 1 ? one : many);

  /** Prize choice: chips for the ten popular prizes, "Decide later" and "No prize", with the input beside the chosen one. */
  function prizePick(ptPath, pdPath) {
    const pt = getP(ptPath), p = ptOf(pt);
    let h = `<div class="zc-chips" role="group" aria-label="What is the prize?">${PT.map((x) => chip(ptPath, x[0], x[1])).join("")}</div>`;
    if (p && p[3]) h += `<div class="zc-inline">${p[2] ? `<span>${p[2]}</span>` : ""}<label class="zc-sr" for="${fid(pdPath)}">${esc(p[3])}</label>${inp(pdPath, { ph: p[3], max: 70 })}</div>`;
    if (pt === "later") h += small("Fine. You will be reminded before you publish.");
    if (pt === "none") h += small("The card shows \"No prize\". The winner is still announced.");
    return h;
  }

  // ---------- step 1: your game ----------
  // OWNER RULE (20 Nov 2026), the invite screen: invite people with ONLY an ID (employee, associate, vendor or customer ID: these are words, not choices). No name, no mobile number, no e-mail.
  // The five lines below are the owner's, word for word: do not reword them. IDs are cleaned the same way everywhere (upload, join, approval, matching): every character that is not a letter or a number is dropped, then capitals.
  // A-1101, A 1101 and A/1101 are ONE ID. An ID that is not on the list waits for the organizer's yes or no. The list and all IDs are auto-deleted within 24 hours after the game ends.
  const ID_INVITE = () => `<div class="zc-box" id="idinvite"><b class="zc-bt">Invite people with just an ID</b><p class="zc-small">No names or personal details are needed.</p><p class="zc-small">Just upload or paste the IDs of the people you want to invite: employee ID, associate ID, vendor ID or customer ID, whichever you use.</p><p class="zc-small">Your invitee opens the game link and enters their ID. If it is on your list, they join and play. If it is not, you get a request to approve or decline.</p><p class="zc-small">An ID is matched to your list. It does not prove who is typing it: anyone who knows a listed ID can use it, so share the link only with the people you invite.</p><p class="zc-small">The list and all IDs are auto-deleted within 24 hours after the game ends. A winner's details are kept 365 days in the winners' record.</p></div>`;
  // OWNER RULE (20 Nov 2026), console voice: the console speaks TO the organizer as "you". Never "I", "my" or "me". The two start questions (this game has one answer to each today; the second answer says how many seconds the organizer chose).
  const START_WORDS = ["The game starts by itself", "The game begins at the time you set. You do nothing."];
  const CALL_WORDS = (secs) => ["Numbers come by themselves", `A new random number appears every ${secs} seconds.`];
  const wordsBox = (id, [t, d]) => `<div class="zc-box" id="${id}"><b class="zc-bt">${esc(t)}</b><p class="zc-small zc-nomargin">${esc(d)}</p></div>`;
  function stepGame() {
    if (!S.f) return small("Loading…");
    if (lockedGame()) return lockedNote() + readBack();
    const f = S.f, min = istDateStr(istNow()), max = istDateStr(new Date(S.info && S.info.moveUntilMs ? S.info.moveUntilMs - 1 : istNow().getTime() + 30 * 86400000)); // an unpaid game: 30 days; a paid one: as far as its credit lasts, 365 days from the payment
    return (S.cloneNew === eid && S.cloneDated !== eid ? `<div class="zc-box" id="newgameread"><b class="zc-bt">This is a new game. Nothing is paid or published yet.</b>${readBack()}</div>` : "") + grp("occ", "What is the occasion?", OCC.map((o) => [o, o]))
      + (f.occ === "Other" ? `<div class="zc-gap">${lbl("f-oname", "Name your game")}${inp("oname", { max: 60, ph: "Name your game" })}</div>` : "")
      + grp("day", `Which day? (your time, ${tzName()})`, dayOpts().concat([["other", "Pick another date"]]))
      + (f.day === "other" ? `<div class="zc-gap">${lbl("f-dayo", "Pick the date")}${inp("dayo", { type: "date", attrs: `min="${min}" max="${max}"` })}</div>` : "")
      + grp("time", "What time does it start?", TIMES)
      + (f.time === "other" ? `<div class="zc-gap">${lbl("f-timeo", "Pick the time")}${inp("timeo", { type: "time", attrs: 'step="300"' })}</div>` : "")
      + `<span class="zc-lbl">How does the game start?</span>` + wordsBox("startwords", START_WORDS)
      + small("Guests can join before. The first number comes 2 minutes after the start.") + save(1);
  }

  // ---------- step 2: how it plays ----------
  // the gap between two numbers: 9 or 12 seconds (an older game that uses 6 or 15 keeps its own value so it never disappears)
  const spdOpts = (cur, own) => { const o = [["12", "12 seconds"]]; for (const x of [own, cur]) { const c = String(x || ""); if (c && c !== "12" && !o.some((y) => y[0] === c)) o.push([c, c + " seconds"]); } o.sort((a, b) => Number(a[0]) - Number(b[0])); return o; }; // B02: a new game runs one number every 12 seconds; an older game keeps the value it has
  /** B01: the four rarely needed choices (cards each, how the card marks, the gap, what a guest types) are hidden, never disabled, unless an older game already uses another value. */
  const NONDEFAULT = { tix: (f) => String(f.tix) !== "1", mk: (f) => f.mk === "tap", spd: (f) => String(f.spd) !== "12", gj: (f) => f.gj === "phone" };
  const quiet = (f, key, html) => ((f.legacy && f.legacy[key]) || NONDEFAULT[key](f) ? html : `<div class="zc-hide" data-hidden="1">${html}</div>`);
  /** B07: above this size the game cannot be paused (packages/beacon/src/control.ts PAUSE_MAX_PARTICIPANTS; a test keeps the two equal). Said on the size chip and in the line under it, before anyone buys. */
  const PAUSE_MAX = 2000;
  const noPauseTag = (n) => (Number(n) > PAUSE_MAX ? ' <small class="zc-nopause">· no Pause</small>' : "");
  const capOptions = () => {
    const packs = (S.packs || []).map((k) => ({ n: k.upTo, price: k.inr })), cur = Number(S.f.cap);
    const list = packs.length ? packs : [100, 250, 500, 1000].map((n) => ({ n, price: 0 }));
    if (cur && cur !== DEMO_CAP && !list.some((p) => p.n === cur)) list.push({ n: cur, price: 0 }), list.sort((a, b) => a.n - b.n);
    return [{ n: DEMO_CAP, price: 0, demo: true }].concat(list.filter((p) => p.n !== DEMO_CAP));
  };
  function stepPlay() {
    if (!S.f) return small("Loading…");
    if (lockedGame()) return lockedNote() + readBack();
    const f = S.f, cats = ZG.INVITE_CATEGORIES || [];
    const caps = capOptions().map((p) => `<button type="button" class="zc-chip${String(f.cap) === String(p.n) ? " on" : ""}" data-ck="cap" data-v="${p.n}" aria-pressed="${String(f.cap) === String(p.n)}"><span>${p.demo ? "Free up to 10 people · " + zeroPrice() : `Up to ${p.n} people`}${noPauseTag(p.n)}</span></button>`).join("");
    const free10 = Number(f.cap) > 0 && Number(f.cap) <= DEMO_CAP;
    const own = `<div class="zc-gap"><label class="zc-lbl" for="f-cap">Or type your own number of participants</label>${qWhy("cap")}${inp("cap", { type: "number", ph: "For example 180", attrs: 'inputmode="numeric" min="1" max="10000" step="1"' })}</div>`;
    return `<span class="zc-lbl zc-sec zc-sub">How many participants</span><span class="zc-lblrow"><span class="zc-lbl" id="gl-cap">How many people at most?</span>${qMark("cap")}</span><div class="zc-chips" role="group" aria-labelledby="gl-cap">${caps}</div>` + own + small(free10 ? "Invited guests count too. A game for 10 people or fewer is " + zeroPrice() + ": nothing to pay." : "Invited guests count too. The price is shown when you pay." + (Number(f.cap) > PAUSE_MAX ? " A game for more than " + PAUSE_MAX.toLocaleString("en-IN") + " people cannot be paused. You can still end it." : ""))
      + quiet(f, "tix", `<span class="zc-lbl zc-sec zc-sub">How the game runs</span>` + grp("tix", "Cards for each person (participant)", [["1", "1 card"], ["2", "2 cards (more chances)"]]))
      + quiet(f, "mk", grp("mk", "How the card marks the numbers", [["auto", "Automatically (squares light up)"], ["tap", "Tap to daub (guests tap the squares)"]])
      + small("Tap to daub is only the feeling of dabbing a card: the software always works out the winners, so a missed tap never loses a prize."))
      + (S.info && S.info.hostCallAllowed ? (Number(f.cap) <= S.info.hostCallMax ? grp("cm", "Who calls the numbers?", [["auto", "Numbers come by themselves"], ["host", "You call the numbers"]]) : `<p class="zc-small" id="callhidden">Games above ${esc(S.info.hostCallMax)} people are called by the game itself.</p>`) : "")
      + (f.cm === "host" && S.info && Number(f.cap) <= S.info.hostCallMax ? small("The Host or the Organizer presses Next number on Game day whenever they want a new number. Nobody can choose which number comes. Guests press Claim before the next number.") : "")
      + `<span class="zc-lbl">How do the numbers come?</span>` + wordsBox("callwords", CALL_WORDS(f.spd || 12)) + quiet(f, "spd", grp("spd", "Seconds between two numbers", spdOpts(f.spd, f.legacy && f.legacy.spd ? f.legacy.spd : "")))
      + `<div class="zc-hide" data-hidden="1">` + grp("rnd", "How many rounds (games in a row)?", [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]))
      + small("One round is one full game of up to 75 numbers (it ends sooner when every prize is awarded). With 2 rounds, guests play two games one after the other. Brand moments and lucky draws run in round 1 only.") + `</div>` // owner rule 2026-10-27: hide, never disable, the rarely used choice: one game is one round (the choice and its server rule stay for old games)
      + `<span class="zc-lbl zc-sec zc-sub">Who is this game for?</span>` + ID_INVITE()
      + `<span class="zc-lblrow"><span class="zc-lbl zc-sec zc-sub">Family and friends</span>${qMark("inv")}</span><div class="zc-chips" id="familyswitch">${bchip("inv", "Each person you invite can bring family or friends")}</div>`
      + (f.inv ? `<div class="zc-box">${grp("per", "How many people can each person invite?", Array.from({ length: (S.info && S.info.maxInvites) || 4 }, (_, i) => [String(i + 1), String(i + 1)]))}${grp("cats", "Who can they invite?", cats.map((k) => [k.id, k.label]), true)}
          <ul class="zc-levels"><li><b>You, Hosts and Co-hosts:</b> invite as many as you like.</li><li><b>Each person you list:</b> up to ${esc(f.per)} people.</li><li><b>A person who was invited:</b> can play, cannot invite.</li></ul></div>` : "")
      + `<span class="zc-lblrow"><span class="zc-lbl zc-sec zc-sub">Where do your people play?</span>${qMark("room")}</span><div class="zc-chips">${bchip("room", "Everyone is in one room: phones stay silent, the big screen says the numbers")}</div>`
      + small(f.room ? "Phones start with their sound off. Open the big number board on the screen in the room and tap it once: it says every number out loud." : "Every phone says the numbers out loud. In one room that is very noisy: choose the option above and let the big screen speak instead.")
      + save(2);
  }

  // ---------- step 3: prizes ----------
  /** Make sure the per-winner prizes list has one entry for each winner (new ones start as a copy of the first). */
  function perFill(h) { h.per = h.per || []; const n = Number(h.n) || 1; while (h.per.length < n) h.per.push({ pt: h.pt, pd: h.pd }); return h.per; }
  function houseBox([k, name, how, max0]) {
    const f = S.f, h = f.hs[k], act = f.ph === k && h.on, max = Math.max(Number(max0) || 1, Number(h.n) || 1);
    const sumry = `${h.n} winner${Number(h.n) === 1 ? "" : "s"} · ${esc(h.diff ? "a prize for each" : ptext(h.pt, h.pd))}`;
    let body = "";
    if (act) {
      body += max > 1 ? grp(`hs.${k}.n`, "How many winners?", Array.from({ length: max }, (_, i) => [String(i + 1), String(i + 1)])) : small("One winner.");
      if (Number(h.n) > 1) body += `<div class="zc-chips zc-gap">${bchip(`hs.${k}.diff`, "A different prize for each winner")}</div>`;
      if (h.diff && Number(h.n) > 1) { const per = perFill(h); body += per.slice(0, Number(h.n)).map((_, i) => `<span class="zc-lbl">Prize for winner ${i + 1}</span>${prizePick(`hs.${k}.per.${i}.pt`, `hs.${k}.per.${i}.pd`)}`).join(""); }
      else body += `<span class="zc-lbl">What is the prize?</span>${prizePick(`hs.${k}.pt`, `hs.${k}.pd`)}`;
    }
    return `<div class="zc-box" data-house="${k}"><div class="zc-split"><label class="zc-check"><input type="checkbox" data-hc="${k}" ${h.on ? "checked" : ""}> ${esc(name)}</label>${h.on && !act ? `<span class="zc-split"><span class="zc-small zc-nomargin">${sumry}</span><button type="button" class="zc-mini" data-ph="${k}" aria-label="Change ${esc(name)}">Change</button></span>` : ""}</div><p class="zc-small zc-how">${esc(how || "")}</p>${body}</div>`;
  }
  function stepPrizes() {
    if (!S.f) return small("Loading…");
    if (lockedGame()) return lockedNote() + readBack();
    return grp("bundle", "Start from", ["Classic", "Simple", "Rich", "You choose"].map((b) => [b, b]))
      + `<span class="zc-lblrow"><span class="zc-lbl">Tick the prizes. Each one says how to win.</span>${qMark("hs")}</span>${qWhy("hs")}` + HS.map(houseBox).join("")
      + small("You give the prizes. Corporate Bingo provides the software.") + save(3);
  }

  // ---------- brand strip on the guest's card (Phase 3): company name, accent colour, a small logo ----------
  const BRAND_COLORS = [["#0B3D91", "Navy"], ["#1B7F5C", "Green"], ["#B3261E", "Red"], ["#6A1B9A", "Purple"], ["#C26A00", "Saffron"], ["#00798C", "Teal"], ["#37474F", "Charcoal"], ["#AD1457", "Pink"]]; // the eight colours the server accepts
  const previewUrl = () => "/preview.html#w=card&e=" + encodeURIComponent(eid);
  const previewButton = () => (canRun() && eid ? `<div class="zc-chips zc-gap"><a class="zc-chip" id="seeguests" href="${esc(previewUrl())}" target="_blank" rel="noopener">See what guests see</a></div>${small("A sample card, marked PREVIEW. Nothing is sent to anyone.")}` : "");
  function brandBox() {
    const b = S.f.brand;
    return `<div class="zc-block" id="brandbox"><h3>Your brand on the card</h3>${small("Shown at the top of every guest's card. All of it is optional.")}${lbl("f-brand-name", "Company name")}${inp("brand.name", { max: 40, ph: "Company name" })}
      <span class="zc-lblrow"><span class="zc-lbl" id="gl-brandcolor">Accent colour</span>${qMark("brandcolor")}</span>${qWhy("brandcolor")}<div class="zc-chips" role="group" aria-labelledby="gl-brandcolor">${BRAND_COLORS.map(([v, l]) => `<button type="button" class="zc-chip${b.color === v ? " on" : ""}" data-ck="brand.color" data-v="${v}" aria-pressed="${b.color === v}"><span class="zc-sw" style="background:${v}" aria-hidden="true"></span>${l}</button>`).join("")}</div>
      ${lbl("brandlogo", "Small logo (optional)")}<input id="brandlogo" class="zc-in" type="file" accept="image/png,image/jpeg,image/webp">${small(LOGO_RULES)}${b.logo ? `<div class="zc-logo"><img src="${esc(b.logo)}" alt="Your logo" width="48" height="48"><button type="button" class="zc-mini zc-danger" id="logorm">Remove logo</button></div>` : ""}${S.logoNote ? `<p class="zc-small zc-warnt" id="logonote" role="status">${esc(S.logoNote)}</p>` : small("It is made small for you, under 30 KB.")}
      ${previewButton()}</div>`;
  }
  // The logo rules (the same numbers as packages/beacon/src/config.ts, which the server enforces)
  const LOGO_RULES = "PNG, JPEG or WebP, up to 5 MB, at least 64 x 64 pixels, square or wide (at most 4 times wider than tall). Best: a square 256 x 256 picture with a white or see-through background. It is shrunk to fit (30 KB, 192 pixels) and shown 30 pixels high on every card, in the browser and in the installed app.";
  /** Shrinks the chosen picture in the browser to a PNG or JPEG data URL of at most 30 KB. Nothing is sent anywhere else. */
  async function fitLogo(file) {
    // read as a data: URL (the page's security policy allows data: images, not blob: ones)
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("bad")); r.readAsDataURL(file); });
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("bad")); i.src = url; });
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height; if (!w0 || !h0) throw new Error("bad");
    if (Math.min(w0, h0) < 64) throw new Error("small");
    if (Math.max(w0, h0) > 4 * Math.min(w0, h0)) throw new Error("thin");
    const bytes = (d) => Math.ceil((d.length - d.indexOf(",") - 1) * 3 / 4);
    for (const side of [192, 144, 112, 80, 56]) {
      const k = Math.min(1, side / Math.max(w0, h0)), W = Math.max(1, Math.round(w0 * k)), H = Math.max(1, Math.round(h0 * k));
      for (const [type, q, white] of [["image/png", undefined, false], ["image/jpeg", 0.85, true], ["image/jpeg", 0.6, true]]) {
        const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); if (white) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); } g.drawImage(img, 0, 0, W, H);
        const d = c.toDataURL(type, q); if (d.startsWith("data:" + type) && bytes(d) <= 30720) return d;
      }
    }
    throw new Error("big");
  }
  // ---------- payment is made in the console only (owner rule, 20 Nov 2026) ----------
  // The game has no payment screen and no payment link of its own: Pay goes to the console, naming this game. There is no "anyone with this link can pay".
  const CONSOLE_PAY_URL = "https://console.corporatetambola.com/";
  /** 1.8.4: the currency the host sees (own remembered choice cb-cur, else the IP pick cb-ipcur, else INR) goes to the console with the game. */
  const payCur = () => (() => { try { const c = localStorage.getItem("cb-cur"); if (c === "INR" || c === "USD") return c; } catch {} try { const m = /(?:^|;\s*)cb-ipcur=(INR|USD)(?:;|$)/.exec(document.cookie || ""); if (m) return m[1]; } catch {} return "INR"; })();
  const payHref = (id) => CONSOLE_PAY_URL + "?game=bingo&eid=" + encodeURIComponent(id) + "&currency=" + payCur();
  function payLinkBlock() { return ""; }
  // ---------- step 4: brand moments ----------
  const ytC = (u) => /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.test(u);
  function linkInfo(u) {
    if (!u) return { ok: true, text: "" };
    if (!/^https:\/\/[^\s<>"'`]+$/i.test(u)) return { ok: false, text: "The link must start with https:// and have no spaces." };
    if (ytC(u)) return { ok: true, text: "YouTube link: plays inside the game. If its owner has switched off showing it elsewhere, it will not play, so press Test it." };
    if (/\.(mp4|webm|m4v|mov|ogv)([?#]|$)/i.test(u)) return { ok: true, text: "Video file: plays inside the game." };
    if (/\.(mp3|m4a|aac|wav|ogg|oga)([?#]|$)/i.test(u)) return { ok: true, text: "Audio file: plays inside the game." };
    return { ok: false, text: "This link opens a new tab and takes guests out of the game. Use a YouTube link or a direct link to a video (.mp4) or audio (.mp3) file." };
  }
  const noteHtml = (path) => { const m = getP(path); if (!m || m.k === "msg") return ""; const r = linkInfo((m.v || "").trim()); return r.text ? `<span class="${r.ok ? "zc-okt" : "zc-badt"}">${esc(r.text)}</span>` : ""; };
  /** One brand moment: what it is (four kinds), the message or link, a title, and a Test it button that shows it exactly as a guest sees it. */
  function momentBox(g, i, title) {
    const m = S.f[g][i], p = `${g}.${i}`;
    const kinds = KINDS.concat(m.k === "slides" ? [["slides", "Slides (set earlier)"]] : []);
    const inputs = m.k === "msg"
      ? `<div class="zc-inline">${`<label class="zc-sr" for="${fid(p + ".t")}">Your message (up to 80 characters)</label>`}${inp(p + ".t", { ph: "Type your message (up to 80 characters)", max: 80 })}</div>`
      : `<div class="zc-inline"><label class="zc-sr" for="${fid(p + ".v")}">${m.k === "yt" ? "The YouTube link" : m.k === "aud" ? "The audio file link" : m.k === "slides" ? "The slides link" : "The video file link"}</label>${inp(p + ".v", { ph: m.k === "yt" ? "Paste the YouTube link" : m.k === "aud" ? "Paste the audio file link" : "Paste the video file link", max: 300 })}<button type="button" class="zc-mini" data-test="${p}">Test it</button></div>
         <p class="zc-small" data-lk="${p}">${noteHtml(p)}</p>${lbl(fid(p + ".t"), "Title guests see")}${inp(p + ".t", { ph: "Title", max: 80 })}`;
    const secs = g === "cl" ? "" : `${lbl(fid(p + ".s"), "How long (seconds, optional)")}${inp(p + ".s", { type: "number", attrs: `min="15" max="${g === "op" ? 120 : 600}" step="3"`, ph: "60" })}`;
    return `<div class="zc-box"><span class="zc-lblrow"><b class="zc-bt">${esc(title)}</b>${qMark(p)}</span>${grp(p + ".k", "What is it?", kinds)}${qWhy(p)}${inputs}${secs}${m.after ? small("Set earlier to play after number " + m.after + ".") : ""}</div>`;
  }
  const countChips = (path, max) => grp(path, "How many?", Array.from({ length: max + 1 }, (_, n) => [String(n), String(n)]));
  function stepBrand() {
    if (!S.f) return small("Loading…");
    if (lockedGame()) return lockedNote() + readBack();
    const f = S.f, t = Number(f.tix) || 1, lim = maxFor(t), u = usedMoments();
    const N = (k) => Math.min(Number(f[k]) || 0, lim[{ opN: "op", midN: "mid", clN: "cl" }[k]]);
    let h = brandBox() + `<p class="zc-small">5 moments for each card. You have ${t} card${t === 1 ? "" : "s"} per person. Used: <b id="bmcount">${u} of ${5 * t}</b>.</p>`;
    if (u > 5 * t) h += `<p class="zc-small zc-badt">That is more than the allowance. Switch some off.</p>`;
    h += `<span class="zc-lbl zc-sec">Before the game starts</span>` + small("Plays while guests wait for the first number.") + countChips("opN", lim.op);
    for (let i = 0; i < N("opN"); i++) h += momentBox("op", i, "Moment " + (i + 1));
    h += `<span class="zc-lbl zc-sec">During the game (placed evenly)</span>` + small("The numbers pause while it is shown.") + countChips("midN", lim.mid);
    for (let i = 0; i < N("midN"); i++) h += momentBox("mid", i, "Moment " + (i + 1));
    f.lucky.forEach((l, i) => { h += `<div class="zc-box"><div class="zc-split"><b class="zc-bt">Lucky draw${f.lucky.length > 1 ? " " + (i + 1) : ""}</b><button type="button" class="zc-mini" data-luckydel="${i}" aria-label="Remove lucky draw ${i + 1}">Remove</button></div>${grp(`lucky.${i}.win`, "How many winners?", [["1", "1"], ["3", "3"], ["5", "5"], ["10", "10"]])}${grp(`lucky.${i}.style`, "How should it look?", [["draw", "A draw"], ["scratch", "A scratch card"]])}<span class="zc-lbl">What is the prize?</span>${prizePick(`lucky.${i}.pt`, `lucky.${i}.pd`)}</div>`; });
    h += `<div class="zc-chips zc-gap"><button type="button" class="zc-chip" data-luckyadd="1">Add a lucky draw</button></div>`;
    h += `<span class="zc-lbl zc-sec">At the end of the game</span>` + small("Plays on the final screen.") + countChips("clN", lim.cl);
    for (let i = 0; i < N("clN"); i++) h += momentBox("cl", i, "Moment " + (i + 1));
    return h + save(4);
  }

  /** The read-back of steps 1 to 4: what is saved, with a Change button for each. */
  function readBack() {
    const f = S.f, c = S.cfg, inf = S.info; if (!f || !c || !inf) return "";
    const name = c.name || (f.occ === "Other" ? f.oname || "Your game" : f.occ);
    const prizes = (c.rewards || []).length, wait = (c.rewards || []).filter((r) => !r.text).length;
    const t = c.tickets, used = (c.opening || []).length + (c.breaks || []).length + (c.closing || []).length;
    const blankDate = S.cloneNew === eid && S.cloneDated !== eid;
    const rows = [["Game", blankDate ? `${name}, date and time still to pick` : `${name}, ${when(inf.startMs)}`, 1], ["People and play", `Up to ${inf.cap}, ${t} card${t === 1 ? "" : "s"}, ${inf.callMode === "host" ? "a Host or the Organizer presses for each number" : `a number every ${inf.callSeconds} seconds`}, ${c.employeesOnly ? "only your employees" : whoNow() === "anyone" ? "anyone with the link" : "only people on a list"}${c.verify === "id" ? ", Employee, Associate, Vendor or Member ID" : c.verify === "both" ? ", mobile number and Employee, Associate, Vendor or Member ID" : ""}`, 2], ["Prizes", `${prizes} prize${prizes === 1 ? "" : "s"}${wait ? ` (${wait} to decide)` : ""}`, 3], ["Brand moments", `${used} of ${5 * t}`, 4]];
    return rows.map((r) => `<div class="zc-rowl"><span><span class="zc-small zc-nomargin">${r[0]}</span><br>${esc(r[1])}</span>${lockedGame() ? "" : `<button type="button" class="zc-mini" data-open="${r[2]}" aria-label="Change ${esc(r[0])}">Change</button>`}</div>`).join("")
      + (wait ? `<p class="zc-small zc-warnt" id="unnamed" role="status"><b>${wait} prize${wait === 1 ? " has" : "s have"} no name yet:</b> ${(c.rewards || []).filter((r) => !r.text).map((r) => esc(lineLabel({ pattern: r.pattern, ordinal: r.ordinal, round: 1 }))).join(", ")}. A winner of ${wait === 1 ? "it" : "one of them"} would see no prize to collect. <button type="button" class="zc-mini" data-open="3" id="namethem">Name them now</button> You can still publish.</p>` : "");
  }

  // ---------- step 5: your team ----------
  const friendly = (e) => (e && e.status === 404 ? "This is not switched on yet. Please try again a little later." : e && e.status === 403 && !(e.message && !/^(forbidden|not allowed\.?)$/i.test(e.message)) ? "Please sign in again with the e-mail address you used." : (e && e.message) || "Something went wrong. Please try again.");
  function roleCards(only) {
    const li = (ok, t) => `<li class="${ok ? "zc-yes" : "zc-no"}"><span aria-hidden="true">${ok ? "&#10003;" : "&#10007;"}</span> <span class="zc-sr">${ok ? "Can: " : "Cannot: "}</span>${t}</li>`;
    const card = (c, name, items) => `<div class="zc-role" style="background:var(--bg-tint-${c});color:var(--text-tint-${c})"><b>${name}</b><ul>${items.join("")}</ul></div>`;
    const all = { organizer: card("blue", "Organizer", [li(1, "Everything in the game"), li(1, "Sign-in keys, e-mail, close account"), li(1, "Add Hosts and Co-hosts"), li(1, "Pay")]),
      host: card("aqua", "Host", [li(1, "Change the game, prizes and brand moments"), li(1, "Publish and run the game day"), li(1, "See the guest list"), li(1, "Add Co-hosts"), li(1, "Pay"), li(0, "The account: keys, e-mail, close account"), li(0, "Add Hosts")]),
      cohost: card("green", "Co-host", [li(1, "Invite people with their own link"), li(1, "See how many they brought"), li(1, "Pay"), li(0, "Change the game"), li(0, "See the guest list or any names"), li(0, "Add anyone")])};
    return `<div class="zc-roles">${only ? all[only] : all.organizer + all.host + all.cohost}</div>`;
  }
  const coLimit = () => Number((S.sum && S.sum.coHostLimit) || 100);
  const emailRule = () => (idGame() ? "Guests need only an ID. No name, mobile number or e-mail address is needed. Only the Organizer and Hosts have an e-mail." : "Guests and Co-hosts need only a name and a mobile number. No e-mail is needed. Only the Organizer and Hosts have an e-mail.");
  const maskPhone = (v) => { const t = String(v || ""); if (/[^0-9\s+\-]/.test(t)) return t; const d = t.replace(/\D/g, ""); return d.length > 4 ? "XXXXXX" + d.slice(-4) : t; };
  function teamRow(p, kind) {
    const link = S.teamLinks[p.id], canRetire = kind === "host" ? isOrg() : canRun();
    const SETUP = { ready: "Ready", "needs-mobile": "Still to add a mobile number", "waiting-for-host": "Waiting for them to open the link", "link-expired": "Their link has expired" };
    const setupLine = kind === "host" && p.setup && SETUP[p.setup] ? `<div class="zc-small zc-nomargin" data-setup="${esc(p.setup)}">${SETUP[p.setup]}</div>` : "";
    const newLink = kind === "host" && isOrg() && p.emailConfirmed === false && (p.setup === "waiting-for-host" || p.setup === "link-expired") ? `<div class="zc-chips zc-gap"><button type="button" class="zc-mini" data-newlink="${esc(p.id)}" data-label="${esc(p.label || "")}">Send a new link</button></div>` : "";
    return `<div class="zc-person"><div class="zc-split"><span><b>${esc(p.label || (kind === "host" ? "Host" : "Co-host"))}</b>${kind === "cohost" && p.brought !== undefined ? ` <span class="zc-small zc-nomargin">brought ${Number(p.brought) || 0}</span>` : ""}${kind === "host" && p.email ? ` <span class="zc-small zc-nomargin">${esc(p.email)}</span>` : ""}${kind === "host" && (p.phoneMasked || p.phone_masked || p.phone || p.mobile) ? ` <span class="zc-small zc-nomargin">mobile ${esc(maskPhone(p.phoneMasked || p.phone_masked || p.phone || p.mobile))}</span>` : ""}${kind === "cohost" && (p.phoneMasked || p.phone_masked || p.phone || p.mobile) ? ` <span class="zc-small zc-nomargin">mobile ${esc(maskPhone(p.phoneMasked || p.phone_masked || p.phone || p.mobile))}</span>` : ""}</span>${canRetire ? `<button type="button" class="zc-mini zc-danger" data-retire="${esc(p.id)}" data-kind="${kind}" aria-label="Remove ${esc(p.label || kind)}">Remove</button>` : ""}</div>
      ${setupLine}${newLink}${link ? `<div class="zc-linkrow"><span class="zlink">${esc(link)}</span><button type="button" class="zc-mini" data-copyteam="${esc(p.id)}">Copy link</button>${S.teamWa[p.id] ? `<a class="zc-mini" data-hostwa="${esc(p.id)}" href="${esc("https://wa.me/" + S.teamWa[p.id].d + "?text=" + encodeURIComponent("Hi " + S.teamWa[p.id].name + ", you are a Host for Corporate Bingo" + (S.cfg && S.cfg.name ? ": " + S.cfg.name : "") + ". Your personal link: " + link))}" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>` : ""}</div>` : small("The personal link is shown only when the person is added. Remove and add again to get a new one.")}</div>`;
  }
  function stepTeam() {
    const T = S.team, max = (T && T.maxHosts) || 5, hosts = (T && T.hosts) || [], co = (T && T.cohosts) || [];
    let h = roleCards() + (S.teamNote ? `<div class="zc-toast" role="status">${esc(S.teamNote)}</div>` : "");
    if (S.passMsg) h += `<div class="zc-toast" role="status" id="passmsg">${esc(S.passMsg)}</div>`; // from a demo pass link
    if (!T && S.teamErr) h += `<p class="zc-small zc-warnt" role="status">${esc(S.teamErr)}</p>`;
    h += `<span class="zc-lbl zc-sec">Your Hosts: ${hosts.length} of ${max}</span>` + hosts.map((p) => teamRow(p, "host")).join("");
    if (isOrg()) h += `<div class="zc-inline"><label class="zc-sr" for="hostlabel">Name of the new Host</label><input id="hostlabel" value="${esc((S.tv || {}).hostlabel || "")}" class="zc-in" maxlength="40" placeholder="Name" autocomplete="off" required><label class="zc-sr" for="hostphone">Mobile number of the new Host</label><input id="hostphone" value="${esc((S.tv || {}).hostphone || "")}" class="zc-in" inputmode="tel" placeholder="Mobile number, 415 555 0132" autocomplete="off"><label class="zc-sr" for="hostemail">E-mail of the new Host</label><input id="hostemail" value="${esc((S.tv || {}).hostemail || "")}" class="zc-in" type="email" maxlength="120" placeholder="E-mail (their link is sent here)" autocomplete="off"><button type="button" class="zc-btn zc-btn-s" id="hostadd"${hosts.length >= max ? " disabled" : ""}>Add a Host</button></div>${hosts.length >= max ? small(`You have the most Hosts allowed (${max}). Remove one to add another.`) : small("A Host needs a name and a mobile number or an e-mail, or both. With an e-mail, their personal link is sent there. With only a mobile number, you send it on WhatsApp.")}`;
    else h += small("Only the Organizer adds Hosts.");
    h += `<span class="zc-lbl zc-sec">Your Co-hosts: ${co.length} (no limit)</span>` + co.map((p) => teamRow(p, "cohost")).join("");
    h += `<div class="zc-inline"><label class="zc-sr" for="cohostlabel">Name of the new Co-host</label><input id="cohostlabel" value="${esc((S.tv || {}).cohostlabel || "")}" class="zc-in" maxlength="40" placeholder="Name" autocomplete="off" required><label class="zc-sr" for="cohostphone">Mobile number of the new Co-host</label><input id="cohostphone" value="${esc((S.tv || {}).cohostphone || "")}" class="zc-in" inputmode="tel" placeholder="Mobile number, 415 555 0132" autocomplete="off" required><button type="button" class="zc-btn zc-btn-s" id="cohostadd">Add a Co-host</button></div>`;
    if (isOrg()) h += `<span class="zc-lbl" id="gl-cohl">Each Co-host can add up to</span><div class="zc-chips" role="group" aria-labelledby="gl-cohl">${[10, 50, 100, 250, 500, 1000].map((n) => `<button type="button" class="zc-chip${coLimit() === n ? " on" : ""}" data-cohl="${n}" aria-pressed="${coLimit() === n}">${n} people</button>`).join("")}</div>${small("This is for each Co-host. You can change it any time.")}`;
    h += `<p class="zc-small" id="emailrule">${emailRule()}</p>`;
    return h + small("Send it to that one person only.") + cont(5);
  }

  // ---------- step 6: invite and share ----------
  const guestLink = () => location.origin + "/z.html?e=" + encodeURIComponent(eid) + (BASE ? "&api=" + encodeURIComponent(BASE) : "");
  const bigLink = () => location.origin + "/big.html?e=" + encodeURIComponent(eid);
  const inviteText = () => `You are invited to play Corporate Bingo${S.cfg && S.cfg.name ? ": " + S.cfg.name : ""}. Join here: ${guestLink()}`;
  const waUrl = (num) => "https://wa.me/" + (num || "") + "?text=" + encodeURIComponent(inviteText());
  const waNumber = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length === 10 ? "91" + d : d; };
  // ---------- My people (docs/ROLES_AND_CONSOLE_SPEC_3.md): one list per inviter ----------
  // A typed number is matched to a list, not proven. The personal link is the strong proof. The server keeps the numbers sealed; this page shows them masked.
  const firstName = (n) => String(n || "").trim().split(/\s+/)[0] || "";
  /** One typed number becomes digits with a country code, or null when it looks wrong. A number typed without a country code is read as Indian (91) or American (1), whichever the organizer picked for the list. */
  const CC = { v: ls.get("cbz-cc") === "91" ? "91" : ls.get("cbz-cc") === "1" ? "1" : (inIndia() ? "91" : "1") };
  function cleanPhone(raw) {
    const cc0 = CC.v;
    if (cc0 === "1") { const t0 = String(raw == null ? "" : raw).trim(); if (!/^(\+|00)/.test(t0)) { let d0 = t0.replace(/\D/g, ""); if (/^1[2-9]\d{9}$/.test(d0)) return d0; if (/^[2-9]\d{9}$/.test(d0)) return "1" + d0; } }
    const t = String(raw == null ? "" : raw).trim(), intl = /^\+/.test(t) || /^00/.test(t);
    let d = t.replace(/\D/g, ""); if (/^00/.test(t)) d = d.slice(2);
    if (intl) return /^91/.test(d) ? (/^91[6-9]\d{9}$/.test(d) ? d : null) : /^[1-9]\d{7,14}$/.test(d) ? d : null;
    if (/^0\d{10}$/.test(d)) d = d.slice(1);
    if (/^[6-9]\d{9}$/.test(d)) return "91" + d;
    if (/^91\d{10}$/.test(d)) return /^91[6-9]\d{9}$/.test(d) ? d : null;
    return /^[1-9]\d{10,14}$/.test(d) ? d : null;
  }
  /** A short number is a card number (a guest who joined with a name has no mobile number); a long one is a mobile number. */
  /* REG-S1320: "#12" is a card number, a long run of digits is a mobile number, anything else is the person's ID */
  const moveBody = (v) => { const t = String(v || "").trim(), n = /^#\s*(\d{1,5})$/.exec(t); if (n) return { seat: Number(n[1]) }; const d = t.replace(/\D/g, "").length; if (/^\+?[\d\s()-]+$/.test(t) && d >= 10) return { phone: t }; if (/^\d+$/.test(t)) return { phone: t, empId: t }; if (/^\+?[\d\s()-]+$/.test(t) && !idOnlyMode()) return { phone: t }; return { empId: t }; };
  const whoBody = (v) => { const d = String(v || "").replace(/\D/g, ""); return d.length > 0 && d.length <= 6 && !/^\+/.test(String(v).trim()) ? { seat: Number(d) } : { phone: v }; };
  const idOnlyMode = () => !!((S.sum && S.sum.idOnly) || (S.cfg && S.cfg.idOnly)); // ID-only joining: no mobile number is asked for anywhere
  const vmode = () => (S.sum && S.sum.verify) || (S.cfg && S.cfg.verify) || "mobile";
  const idLabel = () => idKindNow() === "email" ? "Email ID" : "Employee, Associate, Vendor or Member ID";
  const idKindNow = () => ((S.sum && S.sum.idKind) || (S.cfg && S.cfg.idKind)) === "email" ? "email" : "emp";
  const idGame = () => vmode() === "id" && !idOnlyMode() && idKindNow() !== "email" && !!window.ZIdList; // 20 Nov 2026: an ID game asks for one ID only: no name, no mobile number, no choice of columns. Not while the ID_ONLY switch is on (name, location and ID, the live design) and not for an Email ID game.
  const empOnlyNow = () => !!((S.sum && S.sum.employeesOnly) || (S.cfg && S.cfg.employeesOnly));
  /** The text of a PDF (an Excel sheet saved as PDF), one line per row, columns joined by commas. The reader is vendored under /vendor/pdfjs and loads only when a PDF is chosen. */
  async function pdfText(file) {
    if (file.size > 8 * 1024 * 1024) throw new Error("This PDF is too big (over 8 MB). Please send fewer people at a time.");
    const lib = await import("./vendor/pdfjs/pdf.min.mjs"); lib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", location.href).href;
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, out = [];
    let colX = null;
    for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
      const tc = await (await doc.getPage(n)).getTextContent(), rows = [], merged = [];
      for (const it of tc.items) { if (!it.str || !it.str.trim()) continue; const y = it.transform[5], x = it.transform[4]; let r = rows.find((q) => Math.abs(q.y - y) < 3); if (!r) rows.push((r = { y, cells: [] })); r.cells.push({ x, w: it.width || 0, s: it.str }); }
      rows.sort((a, b) => b.y - a.y);
      for (const r of rows) { r.cells.sort((a, b) => a.x - b.x); const cs = []; for (const c of r.cells) { const last = cs[cs.length - 1]; if (last && c.x - (last.x + last.w) < 3) { last.s += c.s; last.w = c.x + c.w - last.x; } else cs.push({ x: c.x, w: c.w, s: c.s }); } merged.push(cs); }
      // columns follow the header row, so an empty cell stays empty and the next cell does not slide into its column
      if (!colX && merged.length && merged[0].length > 1) colX = merged[0].map((c) => c.x);
      for (const cs of merged) {
        if (colX && cs.length < colX.length) { const arr = colX.map(() => ""); for (const c of cs) { let k = 0; for (let q = 0; q < colX.length; q++) if (c.x >= colX[q] - 4) k = q; arr[k] = (arr[k] ? arr[k] + " " : "") + c.s.trim(); } out.push(arr.map((x) => x.replace(/,/g, " ")).join(",")); }
        else out.push(cs.map((c) => c.s.trim().replace(/,/g, " ")).join(","));
      }
    }
    if (!out.length) throw new Error("This PDF has no text in it. It looks like a photo or a scan. Please save it from Excel (File, Save as, PDF).");
    return out.join("\n");
  }
  // the ID the server will keep, worked out the same way (so the console can find two spellings of one person): an Email ID is NFKC, no spaces, lower case; an Employee, Associate, Vendor or Member ID is NFKC, capitals, A-Z 0-9 only (games made before the new rule: capitals, no spaces)
  const idCleanOn = () => !!((S.sum && S.sum.idClean) || (S.cfg && S.cfg.idClean));
  const idKeyOf = (raw) => { const v = String(raw == null ? "" : raw).normalize("NFKC"); return idKindNow() === "email" ? v.replace(/[\s\u0085\u200B-\u200D\u2028\u2029\u2060\uFEFF]/g, "").toLowerCase() : idCleanOn() ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : v.replace(/\s+/g, "").toUpperCase(); };
  const idProblem = (raw) => { const v = String(raw == null ? "" : raw).normalize("NFKC").trim(); if (!v) return ""; if (idKindNow() === "email") return /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(idKeyOf(v)) ? "" : "Please check your Email ID. It looks incomplete."; if (idCleanOn() && v.indexOf("@") >= 0) return "This looks like an Email ID. This game asks for an Employee, Associate, Vendor or Member ID: letters and numbers only."; return idCleanOn() && idKeyOf(v).length > 30 ? "This Employee, Associate, Vendor or Member ID is too long. An Employee, Associate, Vendor or Member ID may be up to 30 characters once cleaned." : ""; };
  function cleanBatch(rows) {
    const seen = new Set(), good = [], wrong = [], same = []; let dups = Number(rows && rows.repeated) || 0;
    if (idGame()) { // the one ID rule: every character that is not a letter or a number goes, capitals; A-1101, A 1101 and A/1101 are one person. Nothing else is asked or sent.
      for (const r of rows) {
        const c = window.ZIdList.clean(r.empId);
        if (c.blank) continue;
        if (c.bad) { wrong.push({ name: "", raw: String(r.empId || ""), why: c.bad === "email" ? "This looks like an e-mail address. Only IDs are needed." : c.bad === "english" ? "Please use English letters and numbers only." : "This ID is too long. An ID may be up to 30 characters." }); continue; }
        if (seen.has(c.id)) { dups++; continue; }
        seen.add(c.id); good.push({ name: "", phone: "", empId: c.id });
      }
      return { good, dups, wrong, same };
    }
    for (const r of rows) {
      const name = String(r.name || "").trim(), rawId = String(r.empId || ""), bad = idProblem(rawId), emp = bad ? "" : idKeyOf(rawId);
      if (bad) { wrong.push({ name, raw: rawId, why: bad }); continue; }
      if (vmode() === "id" && emp) { // known by ID: a mobile number is welcome but not needed
        const d0 = String(r.phone || "").trim() ? cleanPhone(r.phone) : "";
        if (String(r.phone || "").trim() && !d0) { wrong.push({ name, raw: String(r.phone || ""), why: "The mobile number looks wrong." }); continue; }
        if (seen.has("E" + emp)) { dups++; same.push(rawId.trim() + " (read as " + emp + ")"); continue; }
        seen.add("E" + emp); good.push({ name, phone: d0, empId: emp }); continue;
      }
      const d = cleanPhone(r.phone);
      if (!d) { wrong.push({ name, raw: String(r.phone || ""), ...(vmode() !== "mobile" && !emp ? { why: "A mobile number or an Employee, Associate, Vendor or Member ID is needed." } : {}) }); continue; }
      if (seen.has(d)) { dups++; continue; }
      seen.add(d); good.push({ name, phone: d, ...(emp && vmode() !== "mobile" ? { empId: emp } : {}) });
    }
    return { good, dups, wrong, same };
  }
  const stLabel = (s2) => ({ invited: "Invited", joined: "Joined", waiting: "Waiting", removed: "Removed" }[String(s2 || "invited").toLowerCase()] || "Invited");
  const startedNow = () => (role() === "cohost" ? !!(S.coh && !S.coh.waitingStart && S.coh.startMs && S.coh.startMs <= Date.now()) : !!S.started);
  const canRemove = () => canRun() || !startedNow();
  const commonLink = () => S.pp.common || (role() === "cohost" ? cohInvite() : guestLink());
  const digitsOf = (p) => { const d = String(p.phone || "").replace(/\D/g, ""); if (d.length >= 10) return d.length === 10 ? "91" + d : d; const m = String(p.waLink || "").match(/wa\.me\/(\d{8,15})/); return m ? m[1] : ""; };
  const waText = (p) => `Hi ${firstName(p.name) || "there"}, you are invited to play Corporate Bingo${S.cfg && S.cfg.name ? ": " + S.cfg.name : S.coh && S.coh.name ? ": " + S.coh.name : ""}. Your personal link: ${p.link || commonLink()}`;
  const waHref = (p) => p.waLink || ""; // the server builds it: wa.me/<number>?text=<short message with the personal link>
  const sentKey = () => "cbz-sent-" + eid;
  const markSent = (id) => { S.pp.sent[id] = 1; ls.set(sentKey(), JSON.stringify(S.pp.sent)); };
  const last4Of = (w) => w.last4 || String(w.maskedPhone || w.masked || "").replace(/\D/g, "").slice(-4);
  const canContacts = () => { try { return !!(navigator.contacts && typeof navigator.contacts.select === "function"); } catch { return false; } };
  async function loadPeople() {
    if (S.shield || !eid || !(canRun() || role() === "cohost")) return;
    const P = S.pp; if (P.sentFor !== eid) { P.sentFor = eid; P.me = null; P.meNeed = false; try { P.sent = JSON.parse(ls.get(sentKey()) || "{}") || {}; } catch { P.sent = {}; } }
    try {
      const r = await call("GET", `/api/z/${eid}/people`), all = (r.people || []).slice();
      while (all.length < (Number(r.total) || 0)) { const more = await call("GET", `/api/z/${eid}/people?offset=${all.length}`); if (!(more.people || []).length) break; all.push(...more.people); } // a long list arrives in pages
      P.list = all; P.limit = role() === "cohost" ? Number(r.limit) || 100 : 0; P.used = typeof r.used === "number" ? r.used : null; P.common = r.commonLink || ""; P.canExport = !!r.canExport; P.err = "";
    } catch (e) { P.list = null; P.err = e.status === 404 || e.status === 405 ? "Your people list is not switched on yet. Please try again a little later." : friendly(e); }
    try { const w = await call("GET", `/api/z/${eid}/waiting`); P.waiting = w.waiting || []; P.approved = w.approved || []; } catch { P.waiting = null; }
  }
  /** The caller's own play seat (POST /people/me), made only when they ask for it. */
  async function ensureMe(typed) {
    const P = S.pp; if (P.me && !typed) return P.me;
    const r = await call("POST", `/api/z/${eid}/people/me`, typed ? { phone: typed } : {}); P.me = r.person || null; P.meNeed = false; return P.me;
  }
  const needPeople = () => S.open === 6 && canRun() && !S.shield;
  async function addPeople(raw, keep) {
    const P = S.pp;
    if (!raw.length) { P.sum = idGame() ? "Add at least one ID first." : "Add a name and a number first."; return redraw(); }
    if (!CBConsent.all($app, "K6")) { P.sum = "Please press the button again to go on."; return redraw(); }
    const consent = CBConsent.payload($app, idGame() && CBConsent.text.K6ID ? "K6ID" : "K6"); // an ID list carries the ID sentence the form shows
    const { good, dups, wrong, same } = cleanBatch(raw); let added = good.length, serverDup = 0, sameId = same.slice(), dupNames = [], got = 0, counted = false; const bad = wrong.slice();
    try {
      for (let i = 0; i < good.length; i += 200) {
        const r = await call("POST", `/api/z/${eid}/people`, { consent, people: good.slice(i, i + 200).map((p) => (idGame() ? { empId: p.empId } : { name: p.name, ...(p.phone ? { phone: "+" + p.phone } : {}), ...(p.empId ? { empId: p.empId } : {}) })) });
        serverDup += Number(r.duplicates) || 0; for (const x of r.duplicateRows || []) dupNames.push((x.name ? x.name + " " : "") + "(" + String(x.raw) + ")"); for (const x of r.sameAfterCleaning || []) sameId.push(String(x.raw) + " (read as " + String(x.as) + ")"); if (typeof r.added === "number") { got += r.added; counted = true; }
        for (const x of r.invalid || []) { if (idGame()) { bad.push({ name: "", raw: String(typeof x === "string" ? x : x.raw || ""), why: typeof x === "string" ? "" : x.why || "" }); continue; } const q = parseList(String(typeof x === "string" ? x : x.raw || ""))[0] || { name: "", phone: "" }; bad.push({ name: typeof x === "string" ? q.name : (x.name || q.name), raw: typeof x === "string" ? q.phone : (x.id || q.phone), why: typeof x === "string" ? "" : x.why || "" }); }
      }
      if (counted) added = got;
      const d = dups + serverDup;
      P.sum = (dupNames.length ? "Already on the list: " + dupNames.slice(0, 10).join(", ") + (dupNames.length > 10 ? " and more" : "") + ". " : "") + (sameId.length ? (idKindNow() === "email" ? "Same Email ID after cleaning: " : "Same Employee, Associate, Vendor or Member ID after cleaning: ") + sameId.slice(0, 10).join(", ") + (sameId.length > 10 ? " and more" : "") + ". " : "") + `${added} good, ${d === 1 ? "1 duplicate" : d + " duplicates"} removed, ${bad.length === 1 ? "1 looks wrong" : bad.length + " look wrong"}`;
      P.wrong = keep ? P.wrong.concat(bad) : bad;
    } catch (e) { P.sum = friendly(e); }
    await loadPeople(); redraw();
  }
  function removeBox(p) {
    const nm = esc(p.name || "this person");
    return `<div class="zc-box zc-gap" role="group" aria-label="Remove ${nm}"><p class="zc-small zc-nomargin">${startedNow() ? `Take your time. Their phone will stop. If ${nm} already won, the win stands and the prize is marked not given.` : `${nm} loses their card and their link stops. You can add them again later.`}</p><div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s zc-btn-bad" data-rm="${esc(p.id)}" data-with="0">Only this person</button><button type="button" class="zc-btn zc-btn-s zc-btn-bad" data-rm="${esc(p.id)}" data-with="1">This person and everyone they invited</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" data-rmno="1">Keep them</button></div></div>`;
  }
  function personRow(p) {
    const id = esc(p.id), st = stLabel(p.status), gone = st === "Removed", sent = !!S.pp.sent[p.id], href = waHref(p);
    const extra = [p.role ? "This is your own card (" + (WHO[p.role] || p.role) + ")" : "", p.inviter && canRun() && !p.role ? "Invited through " + p.inviter : "", p.approvedBy ? "Let in by " + p.approvedBy : "", sent && !gone ? "Sent on WhatsApp" : ""].filter(Boolean).map(esc).join(" &middot; ");
    let btns = "";
    if (!gone) {
      btns += p.other ? "" : sent ? `<button type="button" class="zc-mini" data-resend="${id}">Send again</button>` : href ? `<a class="zc-mini" data-wa="${id}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>` : "";
      if (canRemove() && !p.role) btns += `<button type="button" class="zc-mini zc-danger" data-rmask="${id}" aria-label="Remove ${esc(idGame() && p.empId ? p.empId : p.name || "this person")}">Remove</button>`;
    }
    return `<div class="zc-prow" data-pid="${id}"><div class="zc-split"><span><b>${esc(idGame() && p.empId ? p.empId : p.name || "No name")}</b> <span class="zc-small zc-nomargin">${idGame() && p.empId ? "" : esc(p.maskedPhone || "") + (p.empId ? " " + esc(p.empId) : "")}</span></span><span class="zc-stt zc-stt-${st.toLowerCase()}">${st}</span></div>${extra ? `<div class="zc-small zc-nomargin">${extra}</div>` : ""}${btns ? `<div class="zc-chips zc-gap">${btns}</div>` : ""}${S.pp.confirm === p.id && !gone ? removeBox(p) : ""}</div>`;
  }
  function waitingPanel() {
    const P = S.pp, W = P.waiting; if (!W) return "";
    const IO = idOnlyMode();
    const rows = W.map((w) => IO ? `<div class="zc-prow" data-wid="${esc(w.id)}"><div class="zc-split"><span><b>${esc(w.name || w.firstName || "")}</b> <span class="zc-small zc-nomargin">${w.loc ? "&middot; " + esc(w.loc) : ""}${w.empId ? " &middot; " + esc(w.empId) : ""}</span></span></div><div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" data-wid="${esc(w.id)}" data-decide="admit">Confirm</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" data-wid="${esc(w.id)}" data-decide="decline">Not now</button></div></div>` : `<div class="zc-prow" data-wid="${esc(w.id)}"><div class="zc-split"><span>${w.empId && !firstName(w.firstName || w.name) && !last4Of(w) ? `<b>${esc(w.empId)}</b>` : `<b>${esc(firstName(w.firstName || w.name))}</b> <span class="zc-small zc-nomargin">${last4Of(w) ? "&middot;&middot;&middot;&middot; " + esc(last4Of(w)) : ""}${w.empId ? " " + esc(w.empId) : ""}</span>`}${w.loc ? " &middot; " + esc(w.loc) : ""}</span></div><div class="zc-small zc-nomargin">Asking through ${esc(w.via || w.inviter || w.throughName || "the common link")}</div><div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" data-wid="${esc(w.id)}" data-decide="admit">Admit</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" data-wid="${esc(w.id)}" data-decide="decline">Decline</button></div></div>`).join("");
    const done = P.decided.concat((P.approved || []).map((a) => ({ name: firstName(a.firstName || a.name), last4: last4Of(a), empId: a.empId || "", decision: a.decision || "admit", by: a.by || a.approvedBy || "", ms: a.ms || a.approvedMs || 0 }))).slice(0, 8)
      .map((d) => `<div class="zc-small zc-nomargin">${d.empId && !d.name && !d.last4 ? esc(d.empId) : `${esc(d.name)} &middot;&middot;&middot;&middot; ${esc(d.last4)}`}: ${d.decision === "decline" ? "declined" : "let in"} by ${esc(d.by || "someone")}${d.ms ? ", " + esc(dmy(d.ms)) : ""}</div>`).join("");
    const bulk = P.bulk ? `<div class="zc-box" id="bulkask" role="group" aria-label="Please confirm"><p><b>${P.bulk === "admit" ? `Let all ${W.length} ${W.length === 1 ? "person" : "people"} in?` : `Decline all ${W.length} ${W.length === 1 ? "person" : "people"}?`}</b></p>${small(P.bulk === "admit" ? "Everyone waiting is let in, one after the other, until the game is full." : "They are told you could not take them this time.")}<div class="zc-chips"><button type="button" class="zc-btn zc-btn-s${P.bulk === "decline" ? " zc-btn-bad" : ""}" id="bulkyes">${P.bulk === "admit" ? "Yes, let them in" : "Yes, decline them"}</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="bulkno">No, wait</button></div></div>`
      : W.length ? `<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="admitall">${IO ? "Confirm all" : "Approve all"} (${W.length})</button>${IO ? "" : `<button type="button" class="zc-mini" id="declineall">Decline all</button>`}</div>` : "";
    return `<div class="zc-box" id="waitpanel"><b class="zc-bt">People asking to join${W.length ? ": " + W.length : ""}</b>${small("Nobody is left out.")}${bulk}${rows || small(IO ? "Nobody is asking to join right now." : "Nobody is waiting right now.")}${IO && done ? small("Confirmed. This is saved in the game record.") : ""}${P.still ? `<p class="zc-small zc-warnt" id="stillwaiting">${esc(P.still)}</p>` : ""}${done ? `<div class="zc-gap">${done}</div>` : ""}</div>`;
  }
  function addBox() {
    if (idGame()) { // the owner's invite screen: paste a list, or upload a PDF or a CSV. Only IDs; no name, no mobile number, no country.
      const im = [["paste", "Paste a list"], ["pdf", "Upload a PDF"], ["file", "Upload a CSV"]], mm = im.some((x) => x[0] === S.mode) ? S.mode : "paste";
      const ichips = im.map(([k, l]) => `<button type="button" class="zc-chip${mm === k ? " on" : ""}" data-mode="${k}" aria-pressed="${mm === k}">${l}</button>`).join("");
      const ipdf = `<ol class="zc-small zc-steps"><li>Put one ID on each line of your Excel sheet.</li><li>In Excel choose <b>File, Save as, PDF</b>.</li><li>Upload the PDF here. You will see the list before anyone is added.</li></ol>${lbl("gpdf", "Choose your PDF")}<input id="gpdf" class="zc-in" type="file" accept=".pdf,application/pdf" data-needs="K6" disabled aria-disabled="true"><p class="zc-small" id="pdfnote" role="status">${esc(S.pdfNote || "")}</p>${S.pdfRows ? `<div class="zc-box" id="pdfprev"><b class="zc-bt">${pl(S.pdfRows.length, "ID", "IDs")} found in your PDF</b>${S.pdfRows.slice(0, 5).map((r) => `<div class="zc-small zc-nomargin">${esc(r.empId || "")}</div>`).join("")}${S.pdfRows.length > 5 ? `<div class="zc-small zc-nomargin">and ${S.pdfRows.length - 5} more</div>` : ""}<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="pdfgo">Add them</button><button type="button" class="zc-mini" id="pdfno">Not these</button></div></div>` : ""}`;
      const iform = mm === "pdf" ? ipdf : mm === "paste" ? `${lbl("rosterTxt", "Paste one ID on each line")}<textarea id="rosterTxt" class="zc-in zc-ta" rows="5" placeholder="A-1101" autocomplete="off"></textarea><div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="rosterGo" data-needs="K6" disabled aria-disabled="true">Add them</button></div>`
        : `${lbl("gfile", "Choose a CSV file with one ID on each line")}<input id="gfile" class="zc-in" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" data-needs="K6" disabled aria-disabled="true">${small("In Excel, choose Save as CSV first. Any other column (a name, an e-mail address, a mobile number) is ignored and never leaves your screen.")}`;
      return `<div class="zc-chips" role="group" aria-label="How to add IDs">${ichips}</div>${CBConsent.html(CBConsent.text.K6ID ? "K6ID" : "K6")}${iform}${small(window.ZIdList.HINT)}`;
    }
    const modes = (canContacts() ? [["contacts", "From your contacts"]] : []).concat([["pdf", "Upload a PDF"], ["type", "Add a name and number"], ["paste", "Paste from Excel"], ["file", "Upload a CSV"]]);
    const m = modes.some((x) => x[0] === S.mode) ? S.mode : "type";
    const vm = vmode();
    const chips = modes.map(([k, l]) => `<button type="button" class="zc-chip${m === k ? " on" : ""}" data-mode="${k}" aria-pressed="${m === k}">${l}</button>`).join("");
    const tplCols = vm === "mobile" ? "Name, Mobile" : vm === "id" ? "Name, Mobile (optional), " + idLabel() : "Name, Mobile, " + idLabel();
    const pdfForm = `<ol class="zc-small zc-steps"><li>Download the Excel sheet.</li><li>Fill it in (${tplCols}).</li><li>In Excel choose <b>File, Save as, PDF</b>.</li><li>Upload the PDF here. You will see the list before anyone is added.</li></ol><div class="zc-inline"><button type="button" class="zc-btn zc-btn-s" id="gtemplate">Download the Excel sheet</button></div>${lbl("gpdf", "Choose your PDF")}<input id="gpdf" class="zc-in" type="file" accept=".pdf,application/pdf" data-needs="K6" disabled aria-disabled="true"><p class="zc-small" id="pdfnote" role="status">${esc(S.pdfNote || "")}</p>${S.pdfRows ? `<div class="zc-box" id="pdfprev"><b class="zc-bt">${S.pdfRows.length} ${S.pdfRows.length === 1 ? "person" : "people"} found in your PDF</b>${S.pdfRows.slice(0, 5).map((r) => `<div class="zc-small zc-nomargin">${esc(r.name || "No name")} &middot; ${esc(r.phone ? "******" + String(r.phone).replace(/\D/g, "").slice(-4) : "")} ${esc(r.empId || "")}</div>`).join("")}${S.pdfRows.length > 5 ? `<div class="zc-small zc-nomargin">and ${S.pdfRows.length - 5} more</div>` : ""}<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="pdfgo">Add them</button><button type="button" class="zc-mini" id="pdfno">Not these</button></div></div>` : ""}`;
    const form = m === "pdf" ? pdfForm : m === "contacts" ? `<div class="zc-inline"><button type="button" class="zc-btn zc-btn-s" id="gcontacts" data-needs="K6" disabled aria-disabled="true">Pick from your contacts</button></div>`
      : m === "type" ? `<div class="zc-inline"><label class="zc-sr" for="gname">Name</label><input id="gname" class="zc-in" placeholder="Name" autocomplete="off"><label class="zc-sr" for="gphone"${idOnlyMode() ? " hidden" : ""}>Mobile number</label><input id="gphone" class="zc-in"${idOnlyMode() ? " hidden" : ""} inputmode="tel" placeholder="${vm === "id" ? "Mobile (optional)" : "415 555 0132"}" autocomplete="off">${vm !== "mobile" ? `<label class="zc-sr" for="gemp">Employee, Associate, Vendor or Member ID</label><input id="gemp" class="zc-in" placeholder="${idKindNow() === "email" ? "Email ID" : "Employee, Associate, Vendor or Member ID"}" autocomplete="off"><span class="zc-small" id="gemphint" aria-live="polite"></span>` : ""}<button type="button" class="zc-btn zc-btn-s" id="gadd" data-needs="K6" disabled aria-disabled="true">Add</button></div>`
      : m === "paste" ? `${lbl("rosterTxt", vm === "mobile" ? "Paste one person per line: name, mobile number" : vm === "id" ? "Paste one person per line: name, Employee, Associate, Vendor or Member ID (and a mobile number if you have it)" : "Paste one person per line: name, mobile number, Employee, Associate, Vendor or Member ID")}<textarea id="rosterTxt" class="zc-in zc-ta" rows="5" placeholder="Asha, 415 555 0132" autocomplete="off"></textarea><div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="rosterGo" data-needs="K6" disabled aria-disabled="true">Add them</button></div>`
      : `${lbl("gfile", vm === "mobile" ? "Choose a CSV file: name, then mobile number" : "Choose a CSV file: name, mobile number, Employee, Associate, Vendor or Member ID")}<input id="gfile" class="zc-in" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" data-needs="K6" disabled aria-disabled="true">${small("In Excel, choose Save as CSV first.")}`;
    const ccRow = `<span class="zc-lbl">Numbers typed without a country code are from</span><div class="zc-chips" role="group" aria-label="Country of numbers typed without a country code">${[["91", "India (+91)"], ["1", "United States (+1)"]].map(([v, l]) => `<button type="button" class="zc-chip${CC.v === v ? " on" : ""}" data-cc="${v}" aria-pressed="${CC.v === v}">${l}</button>`).join("")}</div>`;
    return `<div class="zc-chips" role="group" aria-label="How to add people">${chips}</div>${ccRow}${CBConsent.html("K6")}${form}${small("Invite only people who would like to play. Guests who join the common link with just a name do not need to be listed.")}`;
  }
  const guestTools = () => (!canRun() ? "" : `<h4>A guest's own data</h4>${small("A participant asks to see or delete their data? Enter their mobile number, or their card number if they joined with a name. Only you can do this.")}<div class="zc-inline"><label class="zc-sr" for="pdph">Their mobile number or card number</label><input id="pdph" class="zc-in" inputmode="tel" autocomplete="off" placeholder="415 555 0132"><button type="button" class="zc-mini" id="pdsee">Show what is held</button><button type="button" class="zc-mini zc-danger" id="pddel">Delete their data</button></div>
      <h4>Change of phone</h4>${small("A card plays on one phone only. If someone lost or changed their phone, enter their ID or mobile number (or # and their card number), then press Move to this phone: the next phone they join with keeps their card.")}<div class="zc-inline"><label class="zc-sr" for="ubph">Their ID, mobile number or card number</label><input id="ubph" class="zc-in" autocomplete="off" placeholder="ID, mobile or #12"><button type="button" class="zc-mini" id="unbind">Move to this phone</button></div>`);
  /** The invite and approval log: every ID that was listed, asked, was let in or declined, and who said so. Only the ID is shown. Only the organizer and hosts can read it (the server refuses anybody else). */
  const LOG_KIND = { asked: "asked to join", "let in": "was let in", declined: "was declined", listed: "was added to the list", joined: "joined", "request ran out": "asked, and the request ran out" };
  function inviteLogBox() {
    const P = S.pp, rows = (P.log || []).map((e) => `<div class="zc-small zc-nomargin">${esc(e.id || "")} ${esc(LOG_KIND[e.kind] || e.kind)}${e.through ? " through " + esc(e.through) : ""}${e.by ? ", let in or declined by " + esc(e.by) : ""}${e.ms ? " &middot; " + esc(dmy(e.ms)) : ""}</div>`).join("");
    return `<div class="zc-box" id="invitelogrows"><b class="zc-bt">Invite log</b>${P.logErr ? `<p class="zc-small zc-warnt" role="status">${esc(P.logErr)}</p>` : rows || small("Nothing yet.")}</div>`;
  }
  async function loadInviteLog() { const P = S.pp; try { const r = await call("GET", `/api/z/${eid}/people/log`); P.log = r.log || []; P.logErr = ""; } catch (e) { P.logErr = friendly(e); } }
  function peopleBlock() {
    if (S.shield) return `<div class="zc-block" id="shieldnote"><h3>Guest names and numbers are hidden</h3>${small("AI helper mode is on, so this page does not show or take any guest's name or mobile number: the people list, looking up a guest, moving a card to a new phone and the report link. Switch off \"Your AI works in your web browser\" (in the AI Assistant box) to use them yourself.")}</div>`;
    const P = S.pp, list = P.list;
    let h = `<div class="zc-block" id="mypeople"><h3>Your people</h3>`;
    if (list === null) return h + (P.err ? `<p class="zc-small zc-warnt" id="ppnote" role="status">${esc(P.err)}</p>` : small("Loading…")) + `<p class="zc-small" id="emailrule2">${emailRule()}</p>${guestTools()}</div>`;
    const live = list.filter((p) => stLabel(p.status) !== "Removed"), full = !!P.limit && live.length >= P.limit;
    h += `<p class="zc-small"><b id="gcount">${live.length}</b> ${live.length === 1 ? "person is" : "people are"} on your list${P.limit ? ` (up to ${P.limit})` : ""}.</p>`;
    const notYet = live.filter((p) => stLabel(p.status) === "Invited" && !p.role); // B12: found out before the game, not in the report afterwards
    if (notYet.length) h += `<p class="zc-small" id="notjoined" role="status"><b>${notYet.length}</b> invited, not joined yet. ${P.onlyNot ? "Showing only them." : ""} <button type="button" class="zc-mini" id="shownot">${P.onlyNot ? "Show everyone" : "Show them"}</button> Press Send on WhatsApp next to a name to remind that person.</p>`;
    if (idGame()) h += ID_INVITE();
    else if (canRun()) h += small(`Who can join: <b>${whoNow() === "anyone" ? "Anyone with the link" : "Only people on a list"}</b>. You can change this in step 2 until the game starts.`);
    h += waitingPanel();
    h += full ? small(`You have reached your limit of ${P.limit} people. Remove someone to add another.`) : addBox();
    if (P.sum) h += `<p class="zc-small" id="cleansum" role="status"><b>${esc(P.sum)}</b></p>`;
    if (P.wrong.length) h += `<div class="zc-box" id="wronglist"><b class="zc-bt">These look wrong. Fix the number and add them.</b>${P.wrong.map((w, i) => `<div class="zc-inline"><span>${esc(w.name || "No name")}${w.why ? ` <span class="zc-small zc-nomargin">${esc(w.why)}</span>` : ""}</span><label class="zc-sr" for="fixin${i}">Mobile number for ${esc(w.name || "this person")}</label><input id="fixin${i}" class="zc-in" inputmode="tel" value="${esc(w.raw)}"><button type="button" class="zc-mini" data-fix="${i}">Fix and add</button></div>`).join("")}</div>`;
    h += (P.onlyNot ? list.filter((p) => stLabel(p.status) === "Invited" && !p.role) : list).map(personRow).join("") + (list.length ? "" : small("Nobody yet. Add your first person above."));
    h += `<div class="zc-chips zc-gap"><button type="button" class="zc-mini" id="copycommon">${idGame() ? "Copy the game link" : "Copy common link"}</button>${P.canExport ? `<button type="button" class="zc-mini" id="dlpeople">Download your list</button>` : ""}${idGame() && canRun() ? `<button type="button" class="zc-mini" id="logtoggle" aria-expanded="${!!P.logOpen}">${P.logOpen ? "Hide the invite log" : "Show the invite log"}</button>` : ""}</div>`;
    if (idGame() && canRun() && P.logOpen) h += inviteLogBox();
    h += small(idGame() ? "The game link is the same for everyone. Each person types their ID. A personal link is made for one person only." : "The common link is for groups. The person types their own mobile number. A personal link is made for one person only.");
    h += `${small(idGame() ? "The IDs stay here: your AI never sees them." : "Names and numbers stay here, on your console.")}<p class="zc-small" id="emailrule2">${emailRule()}</p>`;
    h += guestTools();
    return h + `</div>`;
  }
  // the same cleaning the server does for an Employee, Associate, Vendor or Member ID, shown while typing
  document.addEventListener("input", (ev) => { const t = ev.target; if (!t || t.id !== "gemp") return; const h = document.getElementById("gemphint"); if (!h) return; const v = String(t.value || ""), bad = idProblem(v), c = bad ? "" : idKeyOf(v); /* no "read this as" line for an e-mail typed in an employee-ID game (it is refused) */ h.textContent = bad ? bad : idKindNow() !== "email" && !idCleanOn() ? "" : c && c !== v.trim() ? "The system will read this as " + c : ""; /* an employee-ID game made before the new rule: no hint */ });
  const localCsv = () => [(vmode() === "mobile" ? "Name,Mobile,Personal link,WhatsApp link,Status" : "Name,Mobile," + idLabel() + ",Personal link,WhatsApp link,Status")].concat((S.pp.list || []).map((p) => [p.name, p.maskedPhone].concat(vmode() === "mobile" ? [] : [p.empId || ""]).concat([p.link, waHref(p), stLabel(p.status)]).map((x) => '"' + String(x == null ? "" : x).replace(/"/g, '""') + '"').join(","))).join("\n");
  /** Organizer and Host play through their own personal link too: their seat is marked for them (POST /people/me), made when they ask. */
  function playBlock() {
    if (S.shield || !canRun()) return "";
    const ph = S.myPhone !== undefined ? S.myPhone : isOrg() ? S.contact.phone || "" : "";
    return `<div class="zc-block" id="playalong"><h3>Play along</h3>${small("You can play too. Your card is marked for you, and you stay out of lucky draws. Nobody has an advantage.")}
      <div class="zc-chips zc-gap"><button type="button" class="zc-chip" id="playnow">Play now</button></div>
      ${S.pp.meNeed ? `${lbl("myph", "Your own mobile number")}<input id="myph" class="zc-in" inputmode="tel" placeholder="415 555 0132" autocomplete="off" value="${esc(ph)}">` : ""}
      <div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="sendmine">Send your play link to your WhatsApp</button></div>${S.pp.mineNote ? `<p class="zc-small" id="minenote" role="status">${esc(S.pp.mineNote)}</p>` : ""}</div>`;
  }
  function stepShare() {
    const link = guestLink();
    return `<div class="zc-block"><h3>Game link</h3><div class="zc-linkrow"><span class="zlink">${esc(link)}</span><button type="button" class="zc-mini" id="copy">Copy link</button></div>
        <div class="zc-chips zc-gap"><a class="zc-chip" href="${esc(waUrl(""))}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></div>${S.draft ? small("Guests can join once you publish.") : ""}</div>
      <div class="zc-block"><h3>Big screen</h3><div class="zc-linkrow"><span class="zlink" id="biglink">${esc(bigLink())}</span><button type="button" class="zc-mini" id="copybig">Copy the link</button></div>
        <a class="zc-chip zc-gap" href="${esc(bigLink())}" target="_blank" rel="noopener">Open the big screen</a>${small("Open it on a laptop or phone connected to the big screen. It shows numbers and winners only.")}</div>
      ${peopleBlock()}${playBlock()}
      ${cont(6)}`;
  }

  // ---------- step 7: check and publish; step 8: pay ----------
  /** Published but not paid: the one thing that matters now. The link went to everyone, so the game must start. */
  function payDueCard() {
    if (!S.unpaid || S.draft || !S.info || isCancelled() || didNotStart() || payState().confirming) return "";
    const at = S.info.startMs, left = Math.round((at - Date.now()) / 1000);
    const whenS = new Date(at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const waiting = S.people.length;
    const fmtLeft = (s) => (s >= 86400 ? Math.floor(s / 86400) + " d " + Math.floor((s % 86400) / 3600) + " h" : s >= 3600 ? Math.floor(s / 3600) + " h " + Math.floor((s % 3600) / 60) + " min" : Math.max(0, Math.floor(s / 60)) + " min");
    const people = waiting ? `<b>${waiting} ${waiting === 1 ? "person has" : "people have"} already joined your link.</b> ` : "Your link is live. ";
    if (S.locked || left <= 0) return `<div class="zc-alert zc-alert-bad"><h3>Your game could not begin: payment is due</h3><p>${people}They are waiting, and nothing will start until it is paid. <b>Pay now and the game starts 2 minutes after your payment, for everyone already waiting.</b> One payment is enough, from the Organizer, a Host or a Co-host.</p><a class="zc-btn zc-btn-bad" href="${payHref(eid)}" data-pay="console">Pay now and start</a></div>`;
    return `<div class="zc-alert"><h3>Last step: pay before the start</h3><p>${people}Your game starts <b>${esc(whenS)}</b> (in ${fmtLeft(left)}).</p><p><b>If payment is not made before then, the game will not begin</b> and everyone you invited will be left waiting. It takes about 2 minutes.</p><a class="zc-btn" href="${payHref(eid)}" data-pay="console">Pay now</a></div>`;
  }
  const paidRow = () => { const p = payState(); return `<div class="zc-rowl zc-paid"><span><b>Paid</b><br><span class="zc-small zc-nomargin">${p.paidBy ? "Paid by the " + esc(WHO[p.paidBy] || p.paidBy) : "Paid"}${p.paidMs ? " on " + esc(dmy(p.paidMs)) : ""}. The game is on.</span></span><span aria-hidden="true">&#10003;</span></div>`; };
  // ---------- cancel the game (Organizer and Host): three taps, each more serious; the server wants confirmations: 3 ----------
  const CANCEL_NO = "This game cannot be cancelled now.";
  const CREDIT_LINE = "A paid game can be cancelled until its start time. A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full."; // the cancel rule plus the owner's one refund sentence, exact (1.9.3, WO-12, D-06 answer A; same words as MONEYPENNY_CREDIT_LINE in apps/edge/src/console-words.ts)
  /** WO-23: the approved words for credit this game holds itself (same sentence as HELD_CREDIT_LINE on the server). */
  const HELD_LINE = "This credit cannot be used to pay for another game here. To ask about an unused credit, write to hello@corporatetambola.com.";
  /** "Your credit: ₹ 2,358.82, valid until 14 Jun 2027." (no refund: a paid game that is cancelled becomes credit for 365 days) */
  const creditText = (c) => (c ? `Your credit: ${money(c.amountInr)}, valid until ${dayIst(c.expiresMs)}. ${HELD_LINE}` : "");
  const cloneButton = () => (canRun() && eid ? `<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" data-clonebtn="1">Create a new game like this one</button></div>` : "");
  /** A cancelled PAID game can be moved to any date within 365 days of the payment (the payment stays with the game as its credit). */
  function moveBlock() {
    const I = Object.assign({}, S.info, S.sum), M = S.move || {};
    if (!I.rescheduleUntilMs) return "";
    if (M.done) return `<p class="zc-small" id="movedone" role="status"><b>Your game is moved.</b> Send your guests the link again: they need to join again.</p>`;
    const until = esc(dayIst(I.rescheduleUntilMs));
    if (I.canReschedule === false) return `<p class="zc-small" id="movecant">${I.consoleCredit ? esc(I.rescheduleReason || "This game can no longer be moved.") : "This game can no longer be moved. " + HELD_LINE}</p>`; // paid through the console: its money came back as Moneypenny Credits, so it can never be moved back
    return `<div id="moveblock"><p class="zc-small"><b>You can move this game to a new date until ${until}.</b> Your payment then stays with this game and nothing more is due.</p><div class="zc-chips"><input type="datetime-local" id="movedt" aria-label="New date and time"> <button type="button" class="zc-btn zc-btn-s" id="movego"${M.busy ? " disabled" : ""}>Move your game to this date</button></div>${M.err ? `<p class="zc-small zc-warnt" role="status" id="moveerr">${esc(M.err)}</p>` : ""}</div>`;
  }
  function cancelBlock() {
    if (!canRun() || !S.info || S.draft) return "";
    const C = S.cancel || { stage: 0 }, name = (S.cfg && S.cfg.name) || (S.info && S.info.name) || "this game";
    const IC = Object.assign({}, S.info, S.sum);
    if (isCancelled()) return `<div class="zc-block" id="cancelled"><h3>This game was cancelled</h3>${small("Guests see that the game was cancelled. Nothing more is needed from you.")}${IC.consoleCredit ? `<p class="zc-small" id="creditnote">${esc(IC.creditLine || CREDIT_LINE)}</p>` : C.credit ? `<p class="zc-small" id="creditnote"><b>Your payment of ${esc(money(C.credit.amountInr))} stays as credit until ${esc(dayIst(C.credit.expiresMs))}.</b> ${HELD_LINE}</p>` : small(esc(CREDIT_LINE))}${moveBlock()}${cloneButton()}</div>`;
    let b = "";
    if (C.stage === 0) b = small("You can cancel before the game starts. Guests will be told.") + `<div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-bad" id="cancelopen">Cancel this game</button></div>`;
    else if (C.err) b = `<p class="zc-small zc-warnt" role="status">${esc(C.err)}</p><div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelback">Close</button></div>`;
    else if (C.stage === 1 && !C.preview) b = small("One moment...");
    else if (C.stage === 1 && !C.preview.canCancel) b = `<p class="zc-small zc-warnt" id="cancelreason" role="status">${esc(C.preview.reason || CANCEL_NO)}</p><div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelback">Close</button></div>`;
    else {
      // three confirmations, each a red warning panel with the same plain warning, a progress line and its own heading; nothing is sent before the last button
      const n = C.stage, head = ["", "1st confirmation", "2nd confirmation", "Final confirmation"][n];
      const warn = `<p class="zc-cw-warn"><b>You are cancelling the game.</b> You need to confirm 3 times before the game is cancelled.</p>`;
      let inner;
      if (n === 1) inner = `<p><b>Do you want to cancel ${esc(name)}?</b></p>${C.preview && C.preview.paid ? `<p class="zc-small" id="norefund">${esc(CREDIT_LINE)}</p>` : ""}<div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelback">No, keep your game</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelresched">Change the date instead</button><button type="button" class="zc-btn zc-btn-s zc-btn-bad" id="cancel1">Yes, go to the 2nd confirmation</button></div>`;
      else if (n === 2) inner = `<p><b>This is what happens.</b></p><p class="zc-small" id="cancelwhat">${C.preview && C.preview.credit ? esc(creditText(C.preview.credit)) + " " : ""}Guests will be told. Their names and numbers will be deleted. You cannot undo this.</p><div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelprev">Go back</button><button type="button" class="zc-btn zc-btn-s zc-btn-bad" id="cancel2">Submit</button></div>`; // owner rule B83 (audit 23 Dec 2026): no tick boxes anywhere, so the 2nd confirmation is a plain button; the three confirmations stay
      else inner = `<p><b>This will cancel ${esc(name)} for good.</b></p><div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cancelback">No, keep your game</button><button type="button" class="zc-btn zc-btn-s zc-btn-bad" id="cancel3"${C.busy ? " disabled" : ""}>Yes, ${esc(name)} is cancelled</button></div>`;
      b = `<div class="zc-cwarn" id="cancelpanel" role="alertdialog" aria-labelledby="cancelhead" aria-describedby="cancelwarn"><div class="zc-small zc-nomargin" id="cancelprog">Step ${n} of 3</div><h4 id="cancelhead">${head}</h4><div id="cancelwarn">${warn}</div>${inner}</div>`;
    }
    return `<div class="zc-block" id="cancelblock"><h3>Cancel this game</h3>${b}</div>`;
  }
  function unnamedPrizes() {
    const rw = ((S.cfg && S.cfg.rewards) || []).filter((r) => r && r.pattern !== "unlucky" && r.pattern !== "lucky" && !String(r.text || "").trim());
    const label = (p) => { const h = (ZG.PRIZE_HOUSES || []).find((x) => x.id === p); return h ? h.label : p === "full2" ? "Full house, two tickets" : String(p); };
    const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); // E3: 21st, 22nd, 23rd (the old list stopped at 10th and then showed a bare number)
    return rw.map((r) => { const many = ((S.cfg && S.cfg.rewards) || []).filter((x) => x.pattern === r.pattern && (x.scope || "ticket") === (r.scope || "ticket")).length > 1; return (many ? ord(r.ordinal || 1) + " " : "") + label(r.scope === "two_ticket" ? "full2" : r.pattern); });
  }
  // TA12/S15: Publish never goes through silently while a prize has no name. The blank prizes are listed in a box; the first tap on Publish only asks (S.blankAsk); "Publish anyway" is the one more tap, and it covers only the list that was shown.
  const blankKey = () => eid + ":" + unnamedPrizes().join("|");
  const blankOk = () => !unnamedPrizes().length || S.blankOk === blankKey();
  const prizeWarn = () => { const n = unnamedPrizes(); return n.length ? `<div class="zc-alert" id="prizewarn" role="alert"><b>${n.length === 1 ? "1 prize has" : n.length + " prizes have"} no name.</b><ul class="zc-small" id="prizelist">${n.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>Winners will get nothing for ${n.length === 1 ? "this prize" : "these prizes"}.${S.blankAsk ? " Do you want to publish anyway?" : " Name them before you publish."}<div class="zc-chips zc-gap"><button type="button" class="zc-mini" data-open="3">Name the prizes (step 3)</button>${S.blankAsk ? `<button type="button" class="zc-mini zc-btn-bad" id="pubanyway">Publish anyway</button>` : ""}</div></div>` : ""; };
  function stepPublish() {
    if (!S.f) return small("Loading…");
    let h = `<span class="zc-lbl">Check your game</span>` + readBack();
    if (S.draft) {
      h += `<div class="zc-block"><h3>Publish</h3>${small(isFree10() ? "A game for 10 people or fewer costs <b>" + zeroPrice() + "</b>. Participants cannot see or join a draft. Nothing is charged for publishing: the game starts on time by itself." : "Set it up first. Participants cannot see or join a draft. Nothing is charged for publishing: you confirm your details, get your link and send it to everyone. You pay before the start time, and it begins the moment you have.")}`
        + (S.pubOpen ? `${lbl("pubEmail", "Your e-mail (for the invoice)")}<input id="pubEmail" data-need="1" class="zc-in" type="email" value="${S.shield ? "" : esc(S.contact.email)}" autocomplete="email">${lbl("pubPhone", "Your mobile number (required to publish)")}<input id="pubPhone" data-need="1" class="zc-in" type="tel" value="${S.shield ? "" : esc(S.contact.phone)}" autocomplete="tel" placeholder="415 555 0132">${CBConsent.html("K1")}<div class="zc-foot"><button class="zc-btn" type="button" id="pubgo" data-needs="K1" disabled aria-disabled="true">Confirm and publish</button> <button class="zc-btn zc-btn-alt" type="button" id="pubcancel">Back</button></div>`
          : `${shortWarn()}${prizeWarn()}<div class="zc-foot"><button class="zc-btn" type="button" id="publishopen">Publish your game</button></div>`)
        + (S.pubNote ? `<p class="zc-small"><b>${esc(S.pubNote)}</b></p>` : "") + `</div>`;
    } else {
      h += rowl(`<b>Published</b><br><span class="zc-small zc-nomargin">${isFree10() ? "Your game is live. Nothing to pay." : "Your link is live."}</span>`, `<span aria-hidden="true">&#10003;</span>`);
      h += isCancelled() ? "" : isFree10() ? small("Your game is for 10 people or fewer, so there is nothing to pay.") : small("Next: pay in step 8. One payment is enough.");
    }
    return h + (S.cloneNew === eid && S.draft ? `<div class="zc-box" id="newgamenote2">This is a new game. Nothing is paid or published yet.</div>` : "") + previewButton() + cancelBlock() + (S.draft || isCancelled() ? "" : cloneButton()) + cont(7);
  }
  // ---------- games that wait for a payment, or did not start ----------
  const didNotStart = () => !!((S.info && S.info.didNotStart) || (S.sum && S.sum.didNotStart) || (S.coh && S.coh.didNotStart));
  const erasureMsOf = () => Number((S.sum && S.sum.erasureMs) || (S.info && S.info.erasureMs) || (S.coh && S.coh.erasureMs) || 0);
  const erasureLine = () => { const m = erasureMsOf(); return m && !didNotStart() && !payState().paid && !isCancelled() ? `<p class="zc-small" id="erasureline">Guest data will be auto-deleted on ${esc(dmy(m))} if the game does not start.</p>` : ""; };
  const didNotStartBlock = () => `<div class="zc-alert" id="didnotstart" role="status"><h3>This game did not start.</h3><p>Guest details have been auto-deleted.</p>${cloneButton()}</div>`;
  /** "Create a new game like this one": the panel (one place at the top) and what it does. */
  /** REG-S1303: the new links of the copied Co-hosts, shown once after the copy (they are not kept anywhere to show again). */
  const cohostLinksBox = () => (!S.newLinks || S.newLinks.eid !== eid ? "" : `<div class="zc-alert" id="cohostlinks" role="status"><h3>Your Co-hosts have new links</h3>${small("Send each person their own link now. It is shown only this once.")}${S.newLinks.list.map((l, i) => `<label class="zc-lbl" for="cohostlink${i}">${esc(l.label)}</label><input id="cohostlink${i}" class="zc-in" readonly value="${esc(l.link)}">`).join("")}</div>`);
  function clonePanel() {
    const K = S.clone; if (!K) return cohostLinksBox();
    return `<div class="zc-alert" id="clonepanel" role="group" aria-label="Create a new game like this one"><h3>Create a new game like this one</h3>${small("The settings, prizes, brand and how the game starts are copied. Co-hosts the old game still holds get new links; they are deleted about 20 hours after a game. The date, the payment, the results and the people list are not copied. Add your people in the new game.")}${K.err ? `<p class="zc-small zc-warnt" role="status">${esc(K.err)}</p>` : ""}<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="clonego"${K.busy ? " disabled" : ""}>Create the new game</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="cloneno">Not now</button></div></div>`;
  }
  const hasOldPeople = () => !(S.life && S.life.purged) && (((S.people || []).length > 0) || ((S.pp.list || []).length > 0));
  /** Step 8: the only place a price is shown (and the Co-host's own Payment step, and the pay pages). */
  function stepPay() {
    if (!S.f) return small("Loading…");
    if (S.draft) return `<div class="zc-block" id="paynotpub"><h3>Publish first</h3>${small("You pay after you publish. Nothing is charged for publishing. Check your game in step 7 and publish it. Then come back here.")}<div class="zc-chips"><button type="button" class="zc-mini" data-open="7">Go to step 7</button></div></div>`;
    if (isCancelled()) return small("This game was cancelled, so there is nothing to pay.");
    const price = S.sum && S.sum.priceInr ? `<div class="zc-rowl" id="pricerow"><span>Price for your game</span><b>${esc(priceText(S.sum))}</b></div>` : "";
    if (didNotStart()) return didNotStartBlock();
    if (isFree10() && payState().paid) return rowl(`<b>${zeroPrice()} \u00b7 up to ${DEMO_CAP} people</b><br><span class="zc-small zc-nomargin">Nothing to pay for this game.</span>`, `<span aria-hidden="true">&#10003;</span>`) + `<div class="zc-block" id="needmore"><h3>Need more than ${DEMO_CAP} people?</h3>${small("Make a new game like this one for the size you need. The settings, prizes and brand are copied; you pick the date and time, then publish and pay.")}${cloneButton()}</div>` + erasureLine();
    const st = payState();
    const body = st.paid ? paidRow() : st.confirming ? rowl(`<b>Confirming your payment...</b><br><span class="zc-small zc-nomargin">The game starts only after the bank says yes. Nothing more to do.</span>`, "") : (payDueCard() || rowl("<b>Pay</b><br>Waiting for the payment.", `<a class="zc-btn zc-btn-s" href="${payHref(eid)}" data-pay="console">Pay</a>`));
    return price + body + payLinkBlock() + erasureLine() + small("Paid late? The game starts 2 minutes after your payment is confirmed.");
  }

  // ---------- step 9: game day ----------
  const MSGS = ["Welcome! The game starts soon.", "Please get ready", "Dinner is served", "Rewards at the stage in 10 minutes", "Starts in 5 minutes", "Thank you for joining"];
  function announceBlock() {
    const avail = !!S.cf;
    return `<div class="zc-block"><h3>Message to everyone</h3>${small(avail ? "Shown and spoken on every phone and on the big screen. It reaches phones within about a minute." : (S.info && S.info.cap > 2000 ? "Messages are available for games of up to 2,000 people." : "Messages become available once this game is set up."))}
      <div class="zc-chips">${MSGS.map((c) => `<button type="button" class="zc-chip" data-chip="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      ${lbl("annText", "Or write your own")}<textarea id="annText" class="zc-in zc-ta" rows="2" maxlength="160" placeholder="Write a short message"></textarea>
      <div class="zc-foot"><button class="zc-btn zc-btn-s" type="button" id="annSend"${avail ? "" : " disabled"}>Send to everyone</button> <button class="zc-btn zc-btn-s zc-btn-alt" type="button" id="annClear"${avail ? "" : " disabled"}>Clear message</button></div>${S.annNote ? `<p class="zc-small"><b>${esc(S.annNote)}</b></p>` : ""}</div>`;
  }
  const lineLabel = (s) => { const lines = (S.cfg && S.cfg.rewards || []).filter((l) => l.pattern === s.pattern), line = lines.find((l) => l.ordinal === s.ordinal); return ((S.cfg && S.cfg.rounds > 1) ? "Round " + (s.round || 1) + " · " : "") + (lines.length > 1 ? ["", "1st", "2nd", "3rd"][s.ordinal] || s.ordinal + (s.ordinal % 100 >= 11 && s.ordinal % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][s.ordinal % 10] || "th") : "") + (lines.length > 1 ? " " : "") + NAMES[s.pattern] + (line && line.text ? " (" + line.text + ")" : ""); };
  const PNAME = NAMES;
  const prizeName = (p) => { const l = (S.cfg && S.cfg.rewards || []).find((x) => x.pattern === p.pattern && x.ordinal === p.ordinal); return p.pattern === "lucky" ? "Lucky draw " + p.ordinal : (PNAME[p.pattern] || p.pattern) + (p.ordinal > 1 ? " (" + p.ordinal + ")" : "") + (l && l.text ? " · " + l.text : ""); };
  /** A warning only: a 2nd or 3rd winner needs that many different people, so a prize numbered above the number of people cannot be given. Before the start the limit of the game is compared; once it has started, the people who joined. Nothing is changed. */
  function shortWarn() {
    const lines = (S.cfg && S.cfg.rewards) || [], cap = Number((S.info && S.info.cap) || (S.sum && S.sum.limit) || 0);
    const n = S.started ? (S.people || []).length : cap;
    if (!n) return "";
    const out = lines.filter((l) => l.ordinal > n).map((l) => (PNAME[l.pattern] || l.pattern) + " (" + l.ordinal + ")" + (l.text ? " · " + l.text : ""));
    return out.length ? `<div class="zc-toast" role="status" id="shortwarn"><b>${out.length === 1 ? "One prize cannot be given" : out.length + " prizes cannot be given"}:</b> ${esc(out.join(", "))}. ${S.started ? "Only " + n + " joined." : "This game is for up to " + n + " people."}</div>` : "";
  }
  function prizeBlock() {
    const P = S.prizes || [];
    if (!S.started || S.draft) return "";
    const rows = P.map((p, i) => `<div class="zc-rowl zc-top"><span><b>${S.shield ? "Card " + esc(String(p.seat)) : esc(p.name || "Participant")}</b>${S.shield ? "" : " &middot; " + esc(p.phone || "")}<br><small class="zc-small zc-nomargin">${esc(prizeName(p))}${p.round > 1 ? " · round " + p.round : ""}${p.confirmed ? " · confirmed by the winner " + esc(dmy(p.confirmedMs)) : " · not confirmed by the winner yet"}</small>${p.changed && !S.shield ? `<br><small class="zc-badt"><b>Changed after the game.</b> Joined as ${esc(p.joinedWithName || "?")} · ${esc(p.joinedWithPhone || "?")}${(p.trail || []).map((t) => "; on " + esc(dmy(t.at)) + " changed to " + esc(t.name) + " · " + esc(t.phone)).join("")}</small>` : ""}</span>
      <label class="zc-check"><input type="checkbox" data-given="${i}" ${p.given ? "checked" : ""}> Prize given${p.given ? " " + esc(dmy(p.givenMs)) + (p.givenBy ? " by " + esc(p.givenBy) : "") : ""}</label></div>`).join("");
    const rankHtml = (() => { // BG-19: 1st, 2nd, 3rd ... and the top 10, in prize order, then call number, then fate; a tie is explained in plain words
      const sett = (S.settledPreview || []).filter((x) => x.pids && x.pids.length && !x.checking).map((x) => ({ pattern: x.pattern, ordinal: x.ordinal, idx: x.idx, pids: x.pids.slice(0, 1), round: 1, tied: x.tied }));
      if (!sett.length || !S.cfg) return "";
      const rows = ZG.rankWinners(ZG.roundEid(eid, 1), S.cfg, sett, 10);
      const who = (r) => { const w = P.find((q) => q.pattern === r.pattern && q.ordinal === r.ordinal && (q.round || 1) === 1); return w ? (S.shield ? "Card " + esc(String(w.seat)) : esc(w.name || "Participant")) : "Card " + esc(String((/^(\d+)x/.exec(r.pid) || [0, "?"])[1])); };
      return `<h4>Ranking: top winners</h4><ol class="zc-rank" id="rankList">${rows.map((r) => `<li><b>${esc(ZG.rankName(r.rank))}</b> ${esc(NAMES[r.pattern] || r.pattern)}${r.text ? " (" + esc(r.text) + ")" : ""}: ${who(r)}${r.note ? `<br><small class="zc-small zc-nomargin">${esc(r.note)}</small>` : ""}</li>`).join("")}</ol>`;
    })();
    return `<div class="zc-block"><h3>Prizes handed over</h3>${rankHtml}${rows || small("No winner is confirmed yet.")}${small("After the game each winner confirms their name and mobile number on their own phone. Anything they change is shown here together with what they joined with. Tick \"Prize given\" when you hand the prize over: the date is kept. The winners record and your details as Organizer and Host are kept for 365 days. Co-host details are auto-deleted with the guests.")}</div>`;
  }
  function statsBlock() {
    if (!S.started || S.draft) return "";
    const ps = S.people, late = ps.filter((p) => p.jr > 0).length, viaInv = ps.filter((p) => p.inv).length, roles = ps.filter((p) => p.role).length;
    const byCat = {}; for (const p of ps) if (p.inv && p.cat) byCat[p.cat] = (byCat[p.cat] || 0) + 1;
    const label = (id) => ((ZG.INVITE_CATEGORIES || []).find((k) => k.id === id) || { label: id }).label;
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="zc-rowl"><span>${esc(label(k))}</span><b>${n}</b></div>`).join("");
    return `<div class="zc-block"><h3>The game has begun</h3><div class="zc-stats"><div><div class="zc-stat">${ps.length}</div><div class="zc-small zc-nomargin">people in the game</div></div><div><div class="zc-stat">${late}</div><div class="zc-small zc-nomargin">joined after the first number</div></div><div><div class="zc-stat">${viaInv}</div><div class="zc-small zc-nomargin">came through an invitation</div></div><div><div class="zc-stat">${S.settledPreview.filter((s) => !s.checking).length}</div><div class="zc-small zc-nomargin">prizes won so far</div></div></div>
      ${cats ? `<h4>Invitations by kind of guest</h4>${cats}` : ""}${roles ? small(roles + " Organizer / Host / Co-host " + (roles === 1 ? "card" : "cards") + " playing along.") : ""}
      ${small("When the game ends, a link to the report is e-mailed to you: when it started, how many people at each stage, every prize and the winning card, who invited whom (by card) and all statistics.")}</div>`;
  }
  function luckyBlock() {
    const L = (S.cfg && S.cfg.breaks || []).filter((b) => b.kind === "lucky");
    if (!L.length) return "";
    return `<div class="zc-block"><h3>Lucky draws</h3>${L.map((b, i) => { const d = S.lucky && S.lucky[i]; const done = (S.published || []).some((r) => r.pattern === "lucky" && r.ordinal === i + 1); return rowl(`${esc(b.title)} · ${b.winners || 3} ${(b.winners || 3) === 1 ? "person" : "people"}`, done ? `<b>Decided</b>` : d ? `<b>Being confirmed by the phones</b>` : `<span class="zc-small zc-nomargin">after the break ends</span>`); }).join("")}
      ${small("The software, not any person, decides the winners. Numbers are drawn using public random numbers. The Organizer, a Host, a Co-host, the AI assistant and the service cannot choose, change or remove a winner, a number or a card. The system makes cheating very hard, not impossible.")}</div>`;
  }
  /** B28: Bingo has no claim button; the phones report their own wins. Say what is true: never "all match" when nothing is stored, and say so for a game too large to store them. */
  function phoneReports(bad) {
    if (S.info && S.info.claimPress) return "In this game a prize is won only when the participant presses Claim before the next number is called.";
    if (S.info && S.info.trackClaims === false) return "Win reports from phones are not stored for a game this large. The winners are worked out from the public numbers.";
    const n = (S.claims || []).length;
    if (!n) return "No phone has reported a win yet.";
    return `Win reports from phones: ${n}. ${bad ? `<b>${bad} not valid</b> (they do not match the public numbers and are ignored).` : "All of them match the public numbers."}`;
  }
  function rewardsBlock() {
    const bad = S.checked ? S.checked.bad.length : 0;
    return `<div class="zc-block"><h3>Rewards, from the public number log</h3>${S.settledPreview.length ? S.settledPreview.map((s) => rowl(`${esc(lineLabel(s))} · call ${s.idx + 1}`, s.checking ? `<b>Being confirmed by the phones</b>` : `<b>${s.pids.length} participant${s.pids.length === 1 ? "" : "s"}${s.names ? " · " + esc(s.names) : ""}</b>`)).join("") : small(S.info && S.info.claimPress ? "No prize has been claimed and confirmed yet." : "No pattern is complete yet.")}
      ${small(phoneReports(bad))}
      ${small(`No one knows the next number: not the organizer, not the Host, not the Co-host, not the AI assistant and not the software. Numbers come from a public random beacon. The software, not any person, decides the winners. ${S.info && S.info.claimPress ? "When a player presses Claim, the server checks the claim against the numbers called and settles ties by a fixed public rule. " : ""}The Organizer, a Host, a Co-host, the AI assistant and the service cannot choose, change or remove a winner, a number or a card. The system makes cheating very hard, not impossible. Confirmed so far: ${(S.published || []).filter((r) => r.pattern !== "lucky").length}.`)}
      <button type="button" class="zc-mini" id="csv"${S.settledPreview.length && !S.shield ? "" : " disabled"}>Download report</button></div>`;
  }
  /** Host-called game: the Next number button and, in plain words, why it can or cannot be pressed now. */
  function nextCard() {
    if (!S.info || S.info.callMode !== "host") return "";
    const k = S.calls || { count: 0, total: 75, pending: false, stopped: false }, log = S.log || [], last = log.length ? log[log.length - 1] : "–";
    const noKey = role() === "host" && !S.hostMain && !S.hostKeyOk;
    const why = isCancelled() || k.stopped || S.locked ? (k.stopped || isCancelled() ? "The game is over." : "The game is held until it is paid for.")
      : S.info.waitingStart ? "Press Start the game first." : !S.started ? "The game has not started yet."
      : k.count >= k.total ? "Every number has been called." : S.control && S.control.pausedNow ? "Paused. Press Resume, then Next number."
      : noKey ? "Waiting for the Organizer to approve your key. Ask them to open this game."
      : S.pressing ? "Sending your press…" : k.pending ? "Your press is sent. The next number is on its way." : "";
    return `<div class="zc-block" id="hostcall"><h3>Call the numbers</h3><p class="zc-small">${k.count} of ${k.total} called. Last number: <b id="hostlast">${esc(String(last))}</b></p><button type="button" class="zc-btn" id="nextnum" style="min-height:56px"${why ? " disabled" : ""}>Next number</button><p class="zc-small" id="hoststate" role="status">${esc(why || "Press when you are ready for the next number.")}${S.nextNote ? " " + esc(S.nextNote) : ""}</p><p class="zc-small">The number reaches every phone within about 15 seconds. Guests press Claim before the next number.</p></div>`;
  }
  async function pressNext() {
    if (S.pressing) return;
    S.pressing = true; S.nextNote = ""; redraw();
    const au = { token: secret, base: BASE, prefix: "/api/z" };
    try {
      const r = role() === "host" && !S.hostMain ? await TBControl.hostPublish(eid, au, "next") : await TBControl.publish(eid, au, "next");
      if (r.status !== 200) S.nextNote = (r.data && r.data.error) || "That press did not go through. Please press again.";
    } catch (e) { S.nextNote = friendly(e); }
    await refreshEng().catch(() => {});
    S.pressing = false; redraw();
  }
  function stepDay() {
    if (S.draft) return small("This opens when your game is published. Then you run the game from here: pause, resume, end, message your guests and hand over prizes.") + cont(9);
    const paused = S.control && S.control.pausedNow;
    const by = paused && S.pausedBy ? `<p class="zc-small"><b>Paused by the ${S.pausedBy === "host" ? "Host" : "Organizer"}.</b></p>` : "";
    const hk = !hostKeyOn() ? "" : isOrg() ? (S.hostWait ? `<div class="zc-block"><h3>Host key</h3><p class="zc-small">Your Host made a key so they can pause and resume. They cannot end the game.</p><button type="button" class="zc-btn zc-btn-s" id="hostok" style="min-height:44px">Approve the Host key</button></div>` : "")
      : role() === "host" && !S.hostMain ? `<div class="zc-block"><h3>Your key</h3><p class="zc-small">${S.hostKeyOk ? "Your key is approved. You can pause and resume." : "Waiting for the Organizer to approve your key. Ask them to open this game."}</p></div>` : "";
    const rxs = !RXSW ? "" : `<div class="zc-block"><h3>Comic words on phones</h3><div class="zc-chips">${["off", "reduced", "full"].map((m) => `<button type="button" class="zc-btn zc-btn-s${S.rxMode === m ? "" : " zc-btn-alt"}" style="min-height:44px" data-rx="${m}">${{ off: "Off", reduced: "Still", full: "On" }[m]}</button>`).join("")}</div>${small("Short words like Hurray! in a corner of each phone. Off hides them.")}</div>`;
    const ctl = hk + by + rxs + `<div class="zc-block"><h3>Controls</h3><div class="zc-chips"><button type="button" class="zc-btn zc-btn-s" data-ctl="pause"${paused ? " disabled" : ""}>Pause</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" data-ctl="resume"${paused ? "" : " disabled"}>Resume</button><button type="button" class="zc-btn zc-btn-s zc-btn-bad" data-ctl="stop">End the game</button></div>
      ${small((S.cf ? `A pause reaches every phone about ${Math.max(10, Math.round(S.cf.leadRounds * 3 / 5) * 5)} seconds after you press it: phones check in on a timer, and larger games check less often so they stay within the system's daily limit.` : (S.info && S.info.cap > 2000 ? "Pause is available for games of up to 2,000 people. This one is larger, so it runs without it." : "Pause becomes available once this game is set up.")) + (paused ? " <b>Paused now.</b>" : "") + (S.ctlNote ? " " + esc(S.ctlNote) : ""))}</div>`;
    const board = `<div class="zc-block" id="gamedaybig"><h3>Big number board</h3><a class="zc-btn zc-btn-s" id="openbig9" href="${esc(bigLink())}" target="_blank" rel="noopener">Open the big number board</a> <button type="button" class="zc-mini" id="copybig9">Copy the big-screen link</button>${small("Every number called and the winners, for a TV or projector. No names. Open it on the laptop that is connected to the screen.")}</div>`; // B09: the organizer finds the board where the game is run
    return nextCard() + ctl + board + shortWarn() + announceBlock() + statsBlock() + prizeBlock() + rewardsBlock() + luckyBlock() + playBlock() + cont(9);
  }

  // ---------- step 10: after the game ----------
  const afterClone = () => (didNotStart() || isCancelled() || (S.life && (S.life.purged || S.life.reportSent)) ? cloneButton() : "");
  function stepAfter() {
    const l = S.life;
    const when2 = l ? `${rowl("Names, mobile numbers, cards and invitations of participants and Co-hosts", `<b>deleted by ${esc(ist(l.personalDeleteAtMs))}${l.purged ? " (done)" : ""}</b>`)}
      ${rowl("Complete report: a link is e-mailed to you, and the PDF is built on your own device", `<b>${l.reportSent ? "link sent" : l.purged ? "not sent" : "after the game ends"}</b>`)}
      ${rowl("Your details as Organizer and Host, and the winners record", `<b>kept until ${esc(dayIst(l.fullDeleteAtMs))}</b>`)}` : "";
    const rpt = !S.shield && S.life && S.life.reportSent && !S.life.purged ? `<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="rptopen">Open the report now</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="rptnew">New report link</button></div>` : "";
    return small("Within 24 hours of the game ending, the report is sent to you and every participant's name and number is deleted. Details of winners are the exception: they are kept 365 days. Your details as Organizer and Host, and the winners record, are kept for 365 days. Co-host details are auto-deleted with the guests.") + when2 + rpt
      + `<div class="zc-block" id="gamelogblock"><h3>Game log</h3>${small("What happened and when: every call, pause, prize and the end. Card numbers only, no names. It is saved when the game ends, whether or not the report e-mail arrives, and kept for 365 days.")}<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="dlgamelog">Download the game log</button></div>${S.gameLogNote ? `<p class="zc-small" role="status">${esc(S.gameLogNote)}</p>` : ""}</div>`
      + `<div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s zc-btn-bad" id="erase">Delete all participant data now</button></div>`
      + small("You tap once to confirm. You can also write from your registered e-mail address and then confirm it here. The report is e-mailed first when the game has already ended.")
      + afterClone() + cont(10, "All done");
  }

  // ---------- the co-host's three steps ----------
  const cohInvite = () => (S.coh && S.coh.inviteLink) || guestLink();
  function cohStep(n) {
    const c = S.coh;
    if (!c) return `<p class="zc-small zc-warnt" role="status">${esc(S.cohErr || "Loading your game…")}</p>`;
    if (n === 1) return rowl(`<b>${esc(c.name || "Your game")}</b>, ${esc(c.startMs ? when(c.startMs) : "")}`, `<span class="zc-small zc-nomargin">read only</span>`) + rowl(`${Number(c.joined) || 0} ${Number(c.joined) === 1 ? "person" : "people"} joined of ${Number(c.cap) || 0}`, "") + small("You cannot change the game.") + `<span class="zc-lbl">What you can do</span>` + roleCards("cohost") + `${cont(1)}`;
    if (n === 2) return `<span class="zc-lbl">Your personal game link</span>` + (c.inviteLink ? `<div class="zc-linkrow"><span class="zlink">${esc(cohInvite())}</span><button type="button" class="zc-mini" id="copy">Copy link</button></div>
      <div class="zc-chips zc-gap"><a class="zc-chip" href="${esc("https://wa.me/?text=" + encodeURIComponent("You are invited to play Corporate Bingo. Join here: " + cohInvite()))}" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></div>` : small("Your link appears once the game is published."))
      + `
      ${rowl("People you brought", `<b>${Number(c.brought) || 0}</b>`)}${small("You can invite as many people as you like.")}
      ${peopleBlock()}${small("Want your guests to invite their own friends? Ask the Organizer or a Host to switch it on. You cannot switch it on yourself.")}${cont(2)}`;
    const p = payState();
    return `<p class="zc-small">Status: <b>${payLabel(p)}</b></p>` + (p.paid ? paidRow() : p.confirming ? rowl(`<b>Confirming your payment...</b><br><span class="zc-small zc-nomargin">The game starts only after the bank says yes.</span>`, "") : rowl(`<b>Pay</b>${c.startMs ? " before " + esc(when(c.startMs)) : ""}<br><span class="zc-small zc-nomargin">${c.price ? esc(typeof c.price === "number" ? money(c.price) : String(c.price)) + ". " : ""}Pay once, from any one of you.</span>`, `<a class="zc-btn zc-btn-s" href="${payHref(eid)}" data-pay="console">Pay</a>`)) + payLinkBlock() + cont(3, "All done");
  }

  // ---------- the page: top bar, strips, progress, steps, help ----------
  const HELP = [
    ["How do you start?", "Open step 1 and tap your choices. Your game saves as you go."],
    ["Who pays?", "Any one of the Organizer, a Host or a Co-host. Only one payment is needed. Guests pay nothing."],
    ["What if nobody pays?", "The game does not begin. Nothing is charged. Once one payment is made, the game is on."],
    ["Can you change things later?", "Yes, until the game starts. Open the step and change it."],
    ["How do you add a video?", "Open Brand moments and paste the link. Tap Test it to see what guests see."],
    ["What do guests see?", "A card on their phone. No app to install."],
    ["Is your guests' data safe?", "It is encrypted. Names and numbers are auto-deleted within 24 hours after the game. Details of winners are the exception: they are kept 365 days."],
    ["What is a lucky draw?", "A draw during the game. The software picks the winners from everyone playing."],
    ["How do you stop the game?", "Open Game day and tap Pause or End. Organizer and Hosts can do this."],
    ["Who can do what?", "The Organizer can do everything, including the account (keys, e-mail). A Host can do everything in the game except the account and adding Hosts. A Co-host invites people and can pay. Open step 5 to see it."],
    ["What is the big screen link?", "A page for a projector or TV. It shows numbers and winners only, never a guest's name or number. Copy it in step 6 and open it on the laptop connected to the screen."],
    ["Can you get a refund?", "A paid game can be cancelled until its start time. A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full."],
    ["Who do you contact?", "Write to the Grievance Officer. A reply comes within 7 days."],
  ];
  const ROLE_LABEL = { organizer: "Organizer", host: "Host", cohost: "Co-host", partner: "Partner" };
  function rolePill() {
    const r = role();
    if (r === "partner") return /^refer/.test(S.kind) ? "Refer and Earn Partner" : /^sales/.test(S.kind) ? "Sales Partner" : "Partner";
    if (r === "host" && S.hostN) return `Signed in as Host ${S.hostN} of ${(S.team && S.team.maxHosts) || 5}`;
    return `Signed in as ${ROLE_LABEL[r]}`;
  }
  /** A person who is both an Organizer and a Host holds two keys (the sign-in gave both): the one in use is `secret`, the other waits here. */
  const altRole = () => { try { const a = JSON.parse(ss.get("cbz-alt") || "null"); return a && typeof a.token === "string" && (a.kind === "host" || a.kind === "organizer") ? a : null; } catch { return null; } };
  const roleBtns = () => {
    const a = altRole(), r = role();
    return (a && (r === "organizer" || r === "host") ? `<button type="button" class="zc-mini zc-switch" id="switchrole" title="You are both. Switch your view.">Switch to ${a.kind === "host" ? "Host" : "Organizer"} view</button>` : "")
      + (r === "host" && eid ? `<button type="button" class="zc-mini" id="hostall">All your games</button>` : "")
      + (r !== "partner" && secret ? `<button type="button" class="zc-mini zc-signout" id="signout" title="Sign out of this phone or laptop">Sign out</button>` : "");
  }
  const inGame = () => !!eid && S.screen !== "quick" && (role() === "cohost" ? !!S.coh || !!S.cohErr : !!S.cfg);
  function gameLabel() {
    if (!inGame()) return "";
    if (role() === "cohost") return S.coh ? `${S.coh.name || "Your game"} · ${S.coh.startMs ? when(S.coh.startMs) : ""}` : "";
    return `${(S.cfg && S.cfg.name) || "Your game"} · ${S.info ? when(S.info.startMs) : ""}`;
  }
  function barHtml() {
    const g = inGame() && role() !== "partner", p = payState();
    return `<header class="zc-bar"><span class="zc-brand"><img src="/icon-192.png" alt="" width="36" height="36"> <b class="zc-name"><i>Corporate</i> <span>Bingo</span></b></span><span class="zc-pill zc-pill-role" id="rolepill" title="Your role">${esc(rolePill())}</span>`
      + (g ? `<span class="zc-pill ${p.paid ? "zc-pill-paid" : "zc-pill-pend"}" id="paypill" title="Payment status">${payLabel(p)}</span>` : "")
      + `<span class="zc-where">${esc(gameLabel())}</span>${isOrg() && eid ? `<button type="button" class="zc-mini" id="back">All games</button>` : ""}${roleBtns()}</header>`;
  }
  function payNote() {
    if (!inGame() || role() === "partner" || payState().paid || isCancelled() || didNotStart() || S.draft) return ""; // a draft has nothing to pay yet: publishing (step 7) comes first
    if (payState().confirming) return `<div class="zc-paynote" id="paynote" role="note"><b>Confirming your payment...</b> This takes a moment. The game starts only after the bank says yes. Nothing more to do.</div>`;
    return `<div class="zc-paynote" id="paynote" role="note"><b>A payment is pending for this game.</b> Just one of you needs to make it: the Organizer, a Host or a Co-host. Guests pay nothing. It is for this one game only, with no commitment and no repeat charges.${erasureMsOf() && role() !== "cohost" ? ` <span id="erasurestrip">Guest data will be auto-deleted on ${esc(dmy(erasureMsOf()))} if the game does not start.</span>` : ""}</div>`;
  }
  function aiStrip() {
    return ""; // the AI work link is not offered to the organizer or the host: the screens themselves do the work
    if (!isOrg()) return "";
    return `<div class="zc-ai" id="aistrip"><div class="zc-split"><b>Your AI assistant work link</b>${S.aiMsg ? `<button type="button" class="zc-mini" id="aistripcopy">Copy</button>` : `<button type="button" class="zc-mini" id="aistripmake">Get your AI work link</button>`}</div>
      <div class="zc-small zc-nomargin">Copy and paste it in any AI chat, like ChatGPT, Gemini, Claude, Grok, DeepSeek, z.ai and others. Copy it as many times as you like.</div>${shieldSwitch()}</div>`;
  }
  function progHtml() {
    const st = steps(), d = st.filter((s) => isDone(s[0])).length, p = Math.round(d * 100 / st.length);
    return `<div class="zc-prog"><div class="zc-split"><span>Your progress · saved</span><span><b>${d} of ${st.length} done</b> · ${p}%</span></div><div class="zc-track" role="progressbar" aria-label="Your progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><div class="zc-fill" id="progfill" style="width:${p}%"></div></div>
      <div class="zc-jump"><span>Jump to</span>${st.map((s) => `<button type="button" class="zc-dot" data-open="${s[0]}" aria-label="Step ${s[0]}: ${esc(s[1])}" style="background:var(--bg-tint-${s[2]});color:var(--text-tint-${s[2]})${S.open === s[0] ? `;outline:2px solid var(--text-tint-${s[2]})` : ""}">${s[0]}</button>`).join("")}<button type="button" class="zc-pillbtn" data-act="help">Help</button></div></div>`;
  }
  function sum(n) {
    if (role() === "cohost") { const c = S.coh; if (!c) return ""; return [c.startMs ? when(c.startMs) : "", `${Number(c.brought) || 0} ${Number(c.brought) === 1 ? "person" : "people"} brought`, payState().paid ? "Paid" : "Payment pending for this game"][n - 1] || ""; }
    const c = S.cfg, inf = S.info; if (!c || !inf) return "";
    const t = c.tickets, used = (c.opening || []).length + (c.breaks || []).length + (c.closing || []).length, T = S.team;
    return [`${c.name || "Your game"}, ${when(inf.startMs)}`, `Up to ${inf.cap}, ${t} card${t === 1 ? "" : "s"}, ${inf.callSeconds} seconds`, `${(c.rewards || []).length} prizes`, `${used} of ${5 * t} moments`,
      T ? `${pl((T.hosts || []).length, "Host", "Hosts")}, ${pl((T.cohosts || []).length, "Co-host", "Co-hosts")}` : "", S.draft ? "Game link ready after publishing" : "Game link ready", S.draft ? "Not published yet" : "Published", S.draft ? "Publish first" : isCancelled() ? "Cancelled" : payState().paid ? "Paid. The game is on" : payState().confirming ? "Confirming your payment..." : "Payment pending", S.started ? (gameEnded() ? "The game is over" : "The game is on") : "Opens when the game starts", S.life && S.life.purged ? "Report sent, data auto-deleted" : S.life && S.life.reportSent ? "Report sent. Data is auto-deleted 24 h after the end, except details of winners" : "Your report, then auto-deletion"][n - 1] || "";
  }
  // "About this step": a short, always-visible write-up under each talking line (docs/ROLES_AND_CONSOLE_SPEC_4.md, A). At most 5 short lines each.
  const ABOUT = {
    1: ["This is the basics. Pick the occasion, the day and the time.", "Times are in your own time zone, as your device shows it.", "Guests can join before the start. The first number comes 2 minutes after the start.", "You can change all this until the game starts."],
    2: ["Pick the biggest crowd you expect. Or type your own number. You see the price when you pay. Choose 'Free up to 10 people' for a real game with nothing to pay.", "Everyone joins with just an ID. People on your list get in at to the people on your list, and people who are not on it wait for you to say yes or no.", "Cards, marking, speed and rounds can stay as they are.", "Each person you invite can bring family or friends if you switch it on."],
    3: ["Tick the prizes you will give: Line, Four Corners, X, Blackout and more. Pick what each one is.", "\"Decide later\" is fine. You can still publish and choose before the game starts.", "\"No prize\" shows on the card as \"No prize\".", "You give the prizes. Corporate Bingo provides the software.", "The software picks the winners. Nobody can change them, not even Corporate Bingo."],
    4: ["Show your message, video or audio in the game.", "You get 5 moments for each card: before the game, during it and at the end. A lucky draw is also a moment.", "Press \"Test it\" before you publish.", "Use a YouTube link, or a direct link to a video or audio file.", "Add your company name, a colour and a small logo for the top of the card. The logo also sits in the FREE square. Press \"See what guests see\" to check it."],
    5: ["A Host runs the game with you. A Host needs a name, a mobile number and an e-mail.", "A Co-host invites people and can pay. A Co-host needs a name and a mobile number only.", "Guests need a name only (a mobile number too if you chose that).", "Send each personal link to one person only.", "Each Co-host can add up to 100 people unless you change it below."],
    6: ["Add your people here, one by one, from your phone contacts (where your phone allows it), by pasting from Excel or by uploading a CSV.", "Each person gets their own link to send by WhatsApp or e-mail. Or share the one common link in Slack, Teams, Zoom chat or any group.", "With \"Only people on a list\", people who are not on your list wait under \"Waiting to come in\". You can let them in one by one or press \"Approve all\".", "The big screen link is for the laptop connected to the room screen or shared in your video call. It shows the called numbers and the winners only."],
    7: ["Look through your game and change what you need.", "Nothing is charged for publishing. Guests can join after you publish.", "You can cancel before the start time. Or change the date instead.", "A paid game can be cancelled until its start time. A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full.", "Press \"See what guests see\" to look at a sample card."],
    8: ["Pay once, before the start time. You see the price here.", "The Organizer, a Host or a Co-host can pay. A game for 10 people or fewer has nothing to pay.", "Paid late? The game starts 2 minutes after your payment is confirmed.", "A paid game can be cancelled until its start time. A cancelled payment comes back as Moneypenny Credits, valid for 365 days; a wrong or double charge is refunded in full.", "Pay opens this game in your console, where the payment is made."],
    9: ["Run the game from here. Pause, resume or end it.", "Send a message to every phone.", "Tick a prize when you hand it over.", "Only the Organizer and Host can remove a person during the game."],
    10: ["A few minutes after the game, a report link is e-mailed to the Organizer.", "Guest names and numbers are auto-deleted within 24 hours. Details of winners are the exception: they are kept 365 days.", "The winners and the Organizer's and Hosts' details are kept for 365 days.", "You can delete guest data earlier."],
  };
  const ABOUT_COH = { 1: ["You can see the game and what you may do."], 2: ["Add your people. Each gets their own WhatsApp link. You can bring up to your limit."], 3: ["One payment is enough. If someone has paid, you will see Paid.", "Pay opens this game in your console, where the payment is made."] };
  const aboutBox = (n) => { const L = (role() === "cohost" ? ABOUT_COH : ABOUT)[n]; return L ? `<div class="zc-about" id="about${n}"><b>About this step</b>${L.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""; };
  const badge = (s) => `<span class="zc-num" style="background:var(--text-tint-${s[2]})">${s[0]}</span>`;
  function synHtml() {
    return steps().map((s) => { const d = isDone(s[0]); return `<button type="button" class="zc-syn${S.open === s[0] ? " act" : ""}" data-open="${s[0]}">${badge(s)}<span class="zc-syntx"><b>${esc(s[1])}</b><br><span class="zc-muted">${esc(sum(s[0]) || (d ? "Done" : "To do"))}</span></span><span class="zc-st${d ? " ok" : ""}" aria-label="${d ? "Done" : "To do"}">${d ? "&#10003;" : "&#9675;"}</span></button>`; }).join("");
  }
  const stepBody = (n) => (role() === "cohost" ? cohStep(n) : [stepGame, stepPlay, stepPrizes, stepBrand, stepTeam, stepShare, stepPublish, stepPay, stepDay, stepAfter][n - 1]());
  /** The step heading's state: "N to recheck" while a question in it is wrong, else its tick (Done) or circle (To do). */
  const qHeadIn = (n) => { const d = isDone(n); return badIn(n) ? `<span class="zc-qm zc-qm-bad zc-qm-head"><span aria-hidden="true">&#10007;</span> ${badIn(n)} to recheck</span>` : `<span class="zc-st${d ? " ok" : " pend"}" aria-label="${d ? "Done" : "To do"}">${d ? "&#10003;<span class=\"zc-sr\"> Done</span>" : "&#9675;<span class=\"zc-sr\"> To do</span>"}</span>`; };
  function secHtml(s) {
    const n = s[0], isOpen = S.open === n, d = isDone(n), c = s[2], sm = sum(n);
    return `<section class="zc-card${isOpen ? " open" : ""}" id="sec${n}" style="${isOpen ? `border-color:var(--text-tint-${c})` : ""}"><button type="button" class="zc-sech" data-open="${n}" aria-expanded="${isOpen}" aria-controls="secb${n}" style="background:var(--bg-tint-${c});color:var(--text-tint-${c})">${badge(s)}<span class="zc-syntx"><b>${esc(s[1])}</b><br><span class="zc-hint">${esc(isOpen || !sm ? s[3] : sm)}</span></span><span class="zc-qhw" data-qhead="${n}">${qHeadIn(n)}</span><span class="zc-caret" aria-hidden="true">${isOpen ? "&#9650;" : "&#9660;"}</span></button>`
      + (isOpen ? `<div class="zc-secb" id="secb${n}" style="border-left:5px solid var(--text-tint-${c});background-color:var(--bg-tint-${c})"><div class="zc-say" style="background:var(--bg-tint-${c});color:var(--text-tint-${c})">${d ? "Saved. You can change it any time." : esc(s[4])}</div>${aboutBox(n)}${S.toast ? `<div class="zc-toast" role="status">${esc(S.toast)}</div>` : ""}${stepBody(n)}</div>` : "") + `</section>`;
  }
  function nextHtml() {
    const n = nextStep();
    if (!n) return `<div class="zc-next zc-next-ok"><span><b>All done.</b> Nothing else to do.</span></div>`;
    if (gameEnded() && !S.draft) return `<div class="zc-next"><span><b>The game is over.</b> Hand over the prizes from step 9 (the winners list); the report link comes by e-mail (step 10).</span><button type="button" class="zc-mini" data-open="9">Go</button></div>`;
    return `<div class="zc-next"><span><b>Next:</b> ${esc(n[1])}. ${esc(n[4])}</span><button type="button" class="zc-mini" data-open="${n[0]}">Go</button></div>`;
  }
  function helpHtml() {
    return `<section class="zc-card zc-help" id="help"><div class="zc-sech zc-sech-static"><span class="zc-num zc-num-dark">?</span><span class="zc-syntx"><b>Help</b><br><span class="zc-hint">Tap a question. The answer is short.</span></span></div><div class="zc-secb">${HELP.map((x, i) => `<div class="zc-q"><button type="button" class="zc-qh" data-q="${i}" aria-expanded="${S.q === i}"><span>${esc(x[0])}</span><span aria-hidden="true">${S.q === i ? "&#9650;" : "&#9660;"}</span></button>${S.q === i ? `<div class="zc-qa">${esc(x[1])}</div>` : ""}</div>`).join("")}
      <div class="zc-chips zc-gap"><button type="button" class="zc-mini" data-act="steps">Back to your steps</button><button type="button" class="zc-mini" data-act="top">Back to top</button></div></div></section>`;
  }
  // ---------- the account: only the Organizer's ----------
  const AIOPEN = [["ChatGPT", "https://chatgpt.com/?q="], ["Grok", "https://grok.com/?q="], ["Claude", "https://claude.ai/new?q="]];
  const AICOPY = [["Gemini", "https://gemini.google.com/app?q="], ["DeepSeek", "https://chat.deepseek.com/"], ["z.ai", "https://chat.z.ai/"]];
  const aiOptions = (paste) => `<div class="zc-small"><b>Open your AI with this already filled in</b></div><div class="zc-chips">${AIOPEN.map(([n, u]) => `<a class="zc-chip" data-ai="${n}" href="${u}${encodeURIComponent(paste)}" target="_blank" rel="noopener noreferrer">${n}</a>`).join("")}</div>
    <div class="zc-small"><b>Copy it and open your AI, then press Ctrl+V and Send</b></div><div class="zc-chips">${AICOPY.map(([n, u]) => `<button class="zc-chip" type="button" data-aicopy="${n}" data-url="${u}${n === "Gemini" ? encodeURIComponent(paste) : ""}">${n}</button>`).join("")}</div><div class="zc-small zc-okt" id="aicopied" role="status"></div>`;
  const wireAiOptions = (root, paste) => root.querySelectorAll("[data-aicopy]").forEach((b) => (b.onclick = async () => {
    let ok = false; try { await navigator.clipboard.writeText(paste); ok = true; } catch {}
    const m = root.querySelector("#aicopied"); if (m) m.textContent = ok ? "Copied. Press Ctrl+V, then Send" : "Could not copy here: select the box above, copy it, then open " + b.dataset.aicopy + " and paste.";
    try { window.open(b.dataset.url, "_blank", "noopener,noreferrer"); } catch {}
  }));
  function aiBlock() {
    return "";
    const ai = S.aiMsg
      ? `<textarea class="zc-in zc-ta zlink" id="aimsg" rows="4" readonly aria-label="Your AI work link">${esc(S.aiMsg)}</textarea><div class="zc-chips zc-gap"><button type="button" class="zc-btn zc-btn-s" id="aicopy">Copy your AI work link</button></div>${aiOptions(S.aiMsg)}<div class="zc-chips zc-gap"><button type="button" class="zc-mini" id="aifresh">Get a fresh AI link</button><button type="button" class="zc-mini" id="aireplace">Replace your AI link</button><button type="button" class="zc-mini zc-danger" id="airevoke">Stop this link</button></div><p class="zc-small"><b>Fresh link</b>: e-mailed, works 24 hours. <b>Replace</b>: stops every old link.</p>`
      : `<button type="button" class="zc-btn zc-btn-s" id="aimake">Get your AI work link</button>`;
    return `<div class="zc-block"><h3>Let your AI assistant do the work</h3><p class="zc-small">Copy your AI work link and paste it into <b>ChatGPT, Gemini, Grok, Claude, DeepSeek, Z.ai</b> or any AI chat. It sets everything up. You keep four things: payment, Publish, deleting data, pause or stop.</p>${ai}
      <h4>An AI in your web browser, or do it yourself</h4>${small("Use an AI that works in your web browser (Claude in Chrome, Gemini in Chrome, ChatGPT Atlas, Perplexity Comet): tick <b>Your AI works in your web browser</b> in the AI Assistant box, so it never sees a guest's name or number, then ask it to open this page and set up your game with the Quick setup form. It stops at Publish, delete data, pause and stop, and it never pays.")}
      <div class="zc-chips"><a class="zc-chip" href="/zc.html?quick=1">Quick setup form (date and time pickers)</a><a class="zc-chip" href="/demo.html" target="_blank" rel="noopener">Try the 70-second demo</a></div></div>`;
  }
  function acctHtml() {
    if (!isOrg()) return "";
    const open = S.acctOpen === null ? !eid : S.acctOpen;
    const keys = (S.keys || []).length ? `<div class="zc-block"><h3>Your sign-in keys</h3>${S.keys.map((k) => `<div class="zc-rowl"><span>${k.kind === "ai" ? "AI assistant link" : k.kind === "host" ? "Host key" : k.kind === "cohost" ? "Co-host key" : "Organizer key"} · made ${new Date(k.created_ms).toLocaleDateString()}${k.thisOne ? " · in use now" : ""}</span>${k.revoked ? `<i>retired</i>` : k.thisOne ? `<i>active</i>` : `<button type="button" class="zc-mini" data-retirekey="${esc(k.id)}">Retire</button>`}</div>`).join("")}${small("If you ever lose a key or think someone has it, sign in with another one and retire it here.")}</div>` : "";
    const sugs = (S.sugs || []).length ? `<div class="zc-block"><h3>Ideas to improve Corporate Bingo</h3>${small("Suggested by organizers' AI assistants. All of them are reviewed.")}${S.sugs.map((x) => rowl(esc(x.title) + (x.yours ? " · yours" : ""), `<i>${x.votes} · ${esc(x.status.replace("_", " "))}</i>`)).join("")}</div>` : "";
    const T = S.aiTrail;
    const audit = `<div class="zc-block"><h3>What your AI assistant did</h3>${T ? (T.length ? T.slice(0, 40).map((t) => `<div class="zc-rowl"><span>${esc(dmy(t.at_ms))}<br><small class="zc-small zc-nomargin">${esc(t.method)} ${esc(t.path)} → ${esc(String(t.status))} · from ${esc(t.ip || "?")} ${esc(t.country || "")} · ${esc((t.ua || "").slice(0, 60))} · key ${esc(t.key_id || "")}</small></span></div>`).join("") : small("Your AI assistant has not made any call yet.")) : `<button type="button" class="zc-mini" id="aiaudit">Show the AI activity log</button>`}${small("Every call your AI assistant makes is recorded with the time, the key used and where it came from. It is kept for 365 days.")}</div>`;
    const close = `<div class="zc-block"><h3>Close your account</h3>${small("This deletes your account and all your games. Payment records stay, as the law requires. It cannot be undone.")}<button type="button" class="zc-mini zc-danger" id="closeacct">Close your account</button></div>`;
    return `<section class="zc-card zc-acct" id="acct"><button type="button" class="zc-sech" data-acct="1" aria-expanded="${open}" style="background:var(--surface-1)"><span class="zc-num zc-num-dark">A</span><span class="zc-syntx"><b>Your account</b><br><span class="zc-hint">These are for the Organizer only: your AI link, sign-in keys and records. Closing your account deletes your games.</span></span><span class="zc-st">${open ? "&#9650;" : "&#9660;"}</span></button>${open ? `<div class="zc-secb">${aiBlock()}${keys}${sugs}${audit}${close}</div>` : ""}</section>`;
  }
  // ---------- notes above the steps ----------
  const ACTTEXT = { publish: "Nothing is charged for publishing. Check your e-mail and mobile number, then press \"Confirm and publish\" yourself.", erase: "Press \"Delete all participant data now\" only if you want every guest's name and number deleted. It cannot be undone.", pause: "Press \"Pause\" to pause the running game for everyone.", stop: "Press \"End the game\" only if the game should end for everyone. It cannot be undone." };
  const demoBanner = () => (DEMO_GAME && S.info && S.info.demo ? `<div class="zc-toast" role="status" id="demobanner"><b>Demo.</b> This is a demo game for up to ${DEMO_CAP} people. It uses the same rules as a real game. The guests' data is auto-deleted within 24 hours of the end, like any game. Details of winners are the exception: they are kept 365 days.</div>` : "");
  const actBanner = () => (ACT && ACTTEXT[ACT] && eid && canRun() ? `<div class="zc-toast" role="status" id="actbanner"><b>Your AI assistant brought you here.</b> ${ACTTEXT[ACT]} Nobody but you can press it.</div>` : "");
  const ACTSTEP = { publish: 7, erase: 10, pause: 9, stop: 9 };
  /** The AI helper switch: one small line inside the AI Assistant box (Organizer only). Off by default. The shield behaviour itself is unchanged. */
  const shieldSwitch = () => `<div class="zc-shield"><label class="zc-check" for="shield"><input type="checkbox" id="shield" ${S.shield ? "checked" : ""}> Your AI works in your web browser: hide guest names and numbers</label>${S.shield ? `<div class="zc-small zc-nomargin">On. This page shows no guest name or mobile number. Switch it off to load your guest list or look up a guest.</div>` : ""}</div>`;
  // ---------- how the game starts (Organizer and Host): by itself at the time, or "I press Start" (games made from version 1.11.0) ----------
  function startCard() {
    const m = S.info && S.info.manualStart;
    if (!m || isCancelled() || didNotStart() || S.started) return "";
    const at = new Date(m.plannedStartMs), when = at.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    if (m.on && !m.waiting) return `<div class="zc-toast" role="status" id="startdone">Start was pressed. ${S.info.callMode === "host" ? "Press Next number for the first number from about two minutes after the press." : "The first number comes about two minutes after the press."}</div>`;
    if (m.closed) return `<div class="zc-alert" id="startcard"><h3>This game was not started</h3><p>Nobody pressed Start within ${m.windowHours} hours of the start time, so the game is closed as never started.</p></div>`;
    if (m.waiting) return `<div class="zc-alert" id="startcard"><h3>You press Start</h3><p>Guests wait until you press Start. You can press it from <b>${esc(when)}</b>. ${S.info.callMode === "host" ? "From about two minutes after that, the Host or the Organizer presses Next number for each number." : "The first number comes about two minutes later, and the game then calls the numbers by itself."}</p><p class="zc-small">If nobody presses Start within ${m.windowHours} hours of that time, the game is closed as never started.</p>${S.unpaid ? `<p class="zc-small">Pay for the game first.</p>` : ""}<div class="zc-chips"><button type="button" class="zc-btn" id="startgame">Start the game</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="startauto">Start by itself at the time instead</button></div></div>`;
    if (at.getTime() - Date.now() < 10 * 60000 && !S.draft) return "";
    return `<div class="zc-alert" id="startcard"><h3>How the game starts</h3><p>It starts by itself on <b>${esc(when)}</b>. If you would rather press Start yourself (games of up to ${m.maxPeople.toLocaleString("en-US")} people), choose it at least 10 minutes before that time.</p><div class="zc-chips"><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="startmanual">You press Start</button></div></div>`;
  }
  function alertZone() {
    let h = demoBanner() + actBanner() + clonePanel();
    if (S.cloneNew === eid && S.draft && canRun()) h += `<div class="zc-toast" role="status" id="newgamenote">This is a new game. Nothing is paid or published yet.</div>`;
    if (didNotStart() && inGame() && canRun()) h += didNotStartBlock();
    if (isCancelled() && inGame()) h += `<div class="zc-toast" role="status" id="cancelnote">This game was cancelled. Guests can see this. Nothing more is needed.</div>`;
    if (S.note) h += `<div class="zc-toast" role="status" id="zcnote">${esc(S.note)}</div>`;
    if (canRun()) {
      if (inGame()) h += startCard();
      if (S.locked && !S.draft) h += payDueCard();
      if ((S.reqs || []).length) h += `<div class="zc-alert"><h3>Your AI assistant is asking</h3>${S.reqs.map((r) => rowl(esc(r.action) + (r.note ? " · " + esc(r.note) : ""))).join("")}<div class="zc-chips"><button type="button" class="zc-btn zc-btn-s${S.reqs[0].action === "erase" ? " zc-btn-bad" : ""}" id="reqok">${S.reqs[0].action === "erase" ? "Confirm: delete all participant data" : "Approve (" + esc(S.reqs[0].action) + ")"}</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="reqno">Dismiss</button></div></div>`;
      if (!S.draft && S.cfg) h += `<div class="zc-live" id="zclive"><b>${S.people.length}</b> ${S.people.length === 1 ? "person" : "people"} · numbers called <b>${S.log.length} / 75</b>${S.cfg.rounds > 1 ? ` · round ${S.round} of ${S.cfg.rounds}` : ""}</div>`;
    }
    return h;
  }
  function mainHtml() {
    const r = role();
    return `<div id="zc-top"></div>${alertZone()}<div class="zc-small zc-rolenote">${esc(ROLE_NOTE[r])}</div>${nextHtml()}${steps().map(secHtml).join("")}${helpHtml()}${acctHtml()}`;
  }
  function tabsHtml() {
    const n = nextStep();
    return `<nav class="zc-tabs" aria-label="Steps">${[["sheet", "Steps"], [n ? "next" : "top", "Next"], ["help", "Help"], ["top", "Top"]].map(([a, l]) => a === "next" ? `<button type="button" class="zc-tab" data-open="${n[0]}">${l}</button>` : `<button type="button" class="zc-tab" data-act="${a}">${l}</button>`).join("")}</nav>`;
  }
  function frame(inner, withNav) {
    return `<div class="zc-frame">${barHtml()}${withNav ? payNote() : ""}${aiStrip()}${withNav ? progHtml() : ""}${withNav && S.sheet ? `<div class="zc-sheet"><div class="zc-small zc-nomargin">Your game at a glance</div>${synHtml()}</div>` : ""}${inner}${withNav ? tabsHtml() : ""}</div>`;
  }
  function engView() {
    const r = role();
    const side = `<aside class="zc-side"><div class="zc-me"><span class="zc-num zc-num-dark">${esc(ROLE_LABEL[r].charAt(0))}</span><span><span class="zc-muted">Signed in as</span><br><b>${esc(rolePill().replace(/^Signed in as /, ""))}</b></span></div><div class="zc-small zc-nomargin">Your game at a glance</div>${synHtml()}<div class="zc-small">Payment: <b>${payState().paid ? "Paid" : payState().confirming ? "Confirming..." : "Pending"}</b></div></aside>`;
    return frame(`<div class="zc-body">${side}<div class="zc-main">${mainHtml()}</div></div>`, true);
  }
  const roleAcceptView = () => frame(`<div class="zc-body"><div class="zc-main"><div class="zc-block" id="roleaccept"><h3>Before you start</h3>${small("Press the button to take the Co-host role. You can then invite people and pay.")}${CBConsent.html("K5")}${S.roleErr ? `<p class="zc-small zc-warnt" role="alert">${esc(S.roleErr)}</p>` : ""}<div class="zc-foot"><button class="zc-btn" type="button" id="roleacceptgo" data-needs="K5" disabled aria-disabled="true">Start as Co-host</button></div></div></div></div>`, false);
  function cohostView() {
    if (S.coh && S.coh.roleAccepted === false) return roleAcceptView();
    const side = `<aside class="zc-side"><div class="zc-me"><span class="zc-num zc-num-dark">C</span><span><span class="zc-muted">You are</span><br><b>Co-host</b></span></div><div class="zc-small zc-nomargin">Your game at a glance</div>${synHtml()}</aside>`;
    return frame(`<div class="zc-body">${side}<div class="zc-main"><div id="zc-top"></div>${S.note ? `<div class="zc-toast" role="status">${esc(S.note)}</div>` : ""}${S.cohErr && !S.coh ? `<div class="zc-toast" role="status">${esc(S.cohErr)}</div>` : ""}<div class="zc-small zc-rolenote">${esc(ROLE_NOTE.cohost)}</div>${S.coh && S.coh.waitingFor && !didNotStart() ? `<div class="zc-toast" role="status" id="cohwaiting">Waiting for the Organizer or Host to start the game.</div>` : ""}${S.coh && didNotStart() ? `<div class="zc-alert" id="didnotstart" role="status"><h3>This game did not start.</h3><p>Guest details have been auto-deleted.</p></div>` : ""}${nextHtml()}${steps().map(secHtml).join("")}${helpHtml()}</div></div>`, true);
  }
  const loadingView = () => frame(`<div class="zc-body"><div class="zc-main"><div class="zc-toast" role="status">${esc(S.note || "Loading…")}</div>${eid && isOrg() ? "" : ""}</div></div>`, false);
  /** "Your games": every game of this person (Organizer: the games they made; Host: the games they help with), always on the screen, newest first. */
  const gameRow = (e) => `<div class="zc-rowl"><span><b>${esc(e.id)}</b> · ${esc(e.startsAtIST || fmtDay(e.created_ms))} · ${e.participants} ${e.participants === 1 ? "person" : "people"} · ${e.draft ? "draft" : "published"}</span><span><button type="button" class="zc-mini" data-open-game="${esc(e.id)}">Open</button> <button type="button" class="zc-mini" data-clonebtn="1" data-from="${esc(e.id)}" data-people="${e.participants > 0 && !e.erased ? 1 : 0}">Create a new game like this one</button></span></div>`;
  const gamesBlock = (h, who) => { const gs = (h && h.engagements) || []; return `<div class="zc-block" id="yourgames"><h3>Your games${gs.length ? ` (${gs.length})` : ""}</h3>${gs.length ? small(who === "host" ? "The games you help to run as a Host. Pick one to open it." : "Every game you made. Open any of them, or start a new one.") + gs.map(gameRow).join("") : small(who === "host" ? "No game is open to you yet." : "You have no game yet. Start your first one below.")}</div>`; };
  /** A Host who also wants to run their own games: same e-mail, Organizer account, the Terms box, and then they hold both roles. */
  const hostNewBlock = () => { const a = altRole(); return `<div class="zc-block" id="hostnew"><h3>Start a new game as an Organizer</h3>${small("You help to run games as a Host. You can also make your own games as an Organizer, with the same e-mail. Your own games are separate from the games you host.")}${a && a.kind === "organizer" ? `<div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="hostswitchorg">Open your Organizer view</button></div>` : `${CBConsent.html("K2")}${S.becomeErr ? `<p class="zc-small zc-warnt" role="alert">${esc(S.becomeErr)}</p>` : ""}<div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="hostbecome">Create your Organizer account and start a new game</button></div>`}</div>`; };
  const waitLinkView = () => { if (role() === "host" && S.history && S.history.engagements) return frame(`<div class="zc-body"><div class="zc-main">${gamesBlock(S.history, "host")}${hostNewBlock()}</div></div>`, false); return waitLinkView0(); };
  const waitLinkView0 = () => frame(`<div class="zc-body"><div class="zc-main"><div class="zc-block"><p style="margin:0">Open the link your ${role() === "cohost" ? "Organizer or Host" : "Organizer"} sent you. It opens the game directly.</p></div>${S.note ? `<div class="zc-toast" role="status">${esc(S.note)}</div>` : ""}</div></div>`, false);
  const partnerView = () => frame(`<div class="zc-body"><div class="zc-main"><div class="zc-block"><h3>Your partner area</h3><p>Your partner screens are on their own page.</p><a class="zc-btn zc-btn-s" href="/partner.html">Open your partner area</a></div></div></div>`, false);
  function loginView(msg) {
    if (S.loginAt) return `<div class="zc-frame zc-login"><header class="zc-bar"><span class="zc-brand"><img src="/icon-192.png" alt="" width="22" height="22"> <b>Corporate Bingo</b></span></header><div class="zc-main"><div class="zc-eyebrow">Organizer console</div><h2>Please sign in at home</h2><p class="zc-lead">There is one place to sign in. After that you work in your console, and you do not need to come back to this page.</p><div class="zc-chips zc-gap"><a class="zc-btn" id="gohome" href="${esc(S.loginAt.home)}">Go to the home page</a><a class="zc-btn zc-btn-alt" id="goconsole" href="${esc(S.loginAt.console)}">Open your console</a></div></div></div>`; // while the sign-in lives at home (LOGIN_VIA_CONSOLE), this game has no sign-in of its own
    return `<div class="zc-frame zc-login"><header class="zc-bar"><span class="zc-brand"><img src="/icon-192.png" alt="" width="36" height="36"> <b class="zc-name"><i>Corporate</i> <span>Bingo</span></b></span></header><div class="zc-main">
      <div class="zc-eyebrow">Organizer console</div>
      <h2>${NEWDEMO ? "Free up to 10 people" : NEWGAME ? "Create a new game as an organizer" : "Sign in to your console"}</h2>
      <p class="zc-lead">${NEWDEMO ? "Free up to 10 people. " : ""}Type your e-mail and press Continue. There is no password. New here? Your account is made at once. Coming back? Two ways to get in are e-mailed to you, and you use <b>one</b> of them.</p>
            ${msg ? `<div class="zc-toast" role="status">${esc(msg)}</div>` : ""}
      <label class="zc-lbl" for="lem">Your e-mail</label><input id="lem" class="zc-in" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="your e-mail">
      <div class="zc-foot"><button class="zc-btn" id="goLogin" type="button">Continue</button></div>
      <p class="zc-small zc-muted zc-lead2">Nothing to remember. Participants never sign in; they join with your game link.</p>
      ${NEWDEMO || NEWGAME ? "" : `<p class="zc-small zc-muted zc-lead2" id="toConsole">Organizers can also sign in on the <a href="https://console.corporatetambola.com/">console</a>, where all their games sit together.</p>`}

    </div></div>`;
  }
  // ---------- home (no game open yet) ----------
  function homeView() {
    const h = S.history, last = h && h.engagements[0];
    const bar = last ? `<div class="zc-lastbar"><span>Your last game was on <b>${fmtDay(last.created_ms)}</b> · ${last.participants} participants</span><span><button type="button" class="zc-mini" data-reuse="${esc(last.id)}">Reuse the data</button> <button type="button" class="zc-mini" data-hist="1">History</button></span></div>` : "";
    const main0 = clonePanel();
    const hist = S.showHist && h ? `<div class="zc-block"><h3>History · kept ${h.retentionDays} days</h3>${h.engagements.map((e) => `<div class="zc-rowl"><span>${esc(e.id)} · ${fmtDay(e.created_ms)} · ${e.participants} people${e.draft ? " · draft" : ""}</span><span><button type="button" class="zc-mini" data-open-game="${esc(e.id)}">Open</button> <button type="button" class="zc-mini" data-reuse="${esc(e.id)}">Reuse</button> <button type="button" class="zc-mini" data-clonebtn="1" data-from="${esc(e.id)}" data-people="${e.participants > 0 && !e.erased ? 1 : 0}">Create a new game like this one</button></span></div>`).join("")}</div>` : "";
    const main = `${S.note ? `<div class="zc-toast" role="status">${esc(S.note)}</div>` : ""}${main0}<div class="zc-small zc-rolenote">${esc(ROLE_NOTE.organizer)}</div>
      ${gamesBlock(h, "organizer")}<div class="zc-block"><h3>Start a new game</h3>${small("You build it first, at no cost. You pay only when you publish. The first number is called two minutes after the start time.")}<div class="zc-chips"><button type="button" class="zc-btn zc-btn-s" id="mk">Start a new game</button><button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="mkdemo">Free up to 10 people</button><a class="zc-chip" href="/zc.html?quick=1">Quick setup form</a></div></div>${bar}${hist}${acctHtml()}`;
    return frame(`<div class="zc-body"><div class="zc-main">${main}</div></div>`, false);
  }
  // ---------- Quick setup: the first three steps as one form, with a real date and time picker (the AI route and the browser-AI route use it) ----------
  function quickDefault() {
    const t = new Date(istNow().getTime() + 86400000);
    const f = { occ: "Team event", oname: "", day: "other", dayo: istDateStr(t), time: "other", timeo: "16:00", cap: "250", tix: "1", mk: "auto", gj: "name", spd: "12", rnd: "1", join: "list", inv: false, per: "4", cats: ["family", "colleagues"], bundle: "Classic", hs: {}, ph: "" };
    for (const [k] of HS) f.hs[k] = { on: false, n: 1, pt: "later", pd: "", orig: [] };
    applyBundleTo(f, "Classic");
    return f;
  }
  function applyBundleTo(f, b) { const set = BUNDLES[b]; if (!set) return; for (const [k] of HS) { const h = f.hs[k]; h.on = !!set[k]; if (set[k]) h.n = set[k]; } f.ph = (HS.find(([k]) => f.hs[k].on) || ["blackout"])[0]; }
  function quickView() {
    const f = S.f;
    const caps = capOptions().map((p) => `<button type="button" class="zc-chip${String(f.cap) === String(p.n) ? " on" : ""}" data-ck="cap" data-v="${p.n}" aria-pressed="${String(f.cap) === String(p.n)}"><span>Up to ${p.n} people${noPauseTag(p.n)}</span></button>`).join("");
    const houses = HS.map(([k, n, how, mx]) => `<div class="zc-box"><label class="zc-check" for="qk-h-${k}"><input type="checkbox" id="qk-h-${k}" data-hc="${k}" ${f.hs[k].on ? "checked" : ""}> ${n}</label><p class="zc-small zc-how">${esc(how || "")}</p>${mx > 1 ? grp(`hs.${k}.n`, "Winners", Array.from({ length: mx }, (_, i) => [String(i + 1), String(i + 1)])) : ""}${lbl("qk-t-" + k, "What is the prize? (up to 80 characters; you can fill this in later)")}<input id="qk-t-${k}" class="zc-in" data-qkprize="${k}" maxlength="80" value="${esc(f.hs[k].pt === "later" ? "" : prizeText(f.hs[k].pt, f.hs[k].pd))}"></div>`).join("");
    const main = `<div class="zc-block"><h3>1. Which game?</h3>${lbl("qk-name", "Name of the game (optional)")}<input id="qk-name" class="zc-in" data-fi="oname" maxlength="60" placeholder="Team event" value="${esc(f.oname)}">
        ${grp("occ", "Occasion", OCC.map((o) => [o, o]))}${lbl("qk-date", `Day (your time, ${tzName()})`)}<input id="qk-date" class="zc-in" type="date" data-fi="dayo" value="${esc(f.dayo)}" min="${istDateStr(istNow())}">${lbl("qk-time", `Start time (your time, ${tzName()})`)}<input id="qk-time" class="zc-in" type="time" data-fi="timeo" step="300" value="${esc(f.timeo)}">
        <button type="button" class="zc-btn zc-btn-s zc-btn-alt" id="qk-soon">Start in 20 minutes</button>${wordsBox("startwords", START_WORDS)}${small("Guests can join before. The first number is called 2 minutes after the start time. Any time in the future works. At least 2 hours ahead is best, so your people have time to join; you can pay at any time before the game starts.")}</div>
      <div class="zc-block"><h3>2. How will it play?</h3><span class="zc-lbl" id="gl-cap">How many people at most? (people invited by your guests count too)</span><div role="group" aria-labelledby="gl-cap">${caps}</div><div class="zc-hide" data-hidden="1">${grp("tix", "Cards for each person (participant)", [["1", "1 card"], ["2", "2 cards (more chances)"]])}${grp("mk", "How the card marks the numbers", [["auto", "Automatically"], ["tap", "Tap to daub"]])}${wordsBox("callwords", CALL_WORDS(f.spd || 12))}${grp("spd", "Seconds between two numbers", spdOpts(f.spd))}${grp("rnd", "Rounds", [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]))}</div>${ID_INVITE()}<div class="zc-chips zc-gap" id="familyswitch">${bchip("inv", "Each person you invite can bring family or friends (up to 4)")}</div></div>
      <div class="zc-block"><h3>3. Prizes</h3>${grp("bundle", "Start from", ["Classic", "Simple", "Rich"].map((b) => [b, b]))}${houses}${small("You give the prizes; Corporate Bingo only provides the software. Videos, messages and a lucky draw are added on the next page.")}</div>
      <div class="zc-block"><h3>4. Check and save</h3><div id="qk-summary" class="zc-small" aria-live="polite"></div><div id="qk-err" class="zc-toast zc-badt" role="alert" style="display:none"></div><div class="zc-foot"><button class="zc-btn" id="qk-save" type="button">Yes, save your draft</button></div>${small("Nothing is charged. Nobody else can see a draft. Next you publish it and pay before the start time.")}</div>`;
    return frame(`<div class="zc-body"><div class="zc-main">${main}</div></div>`, false);
  }
  function quickRead() {
    const f = S.f, [y, mo, d] = (f.dayo || "").split("-").map(Number), [h, mi] = (f.timeo || "16:00").split(":").map(Number);
    const startMs = localToUtc(y, mo, d, h, mi), rewards = [];
    for (const [k] of HS) { const hh = f.hs[k]; if (!hh.on) continue; const t = prizeText(hh.pt, hh.pd).slice(0, 80); for (let o = 1; o <= (Number(hh.n) || 1); o++) rewards.push({ pattern: k, ordinal: o, text: t }); }
    const name = (f.oname || "").trim() || (f.occ !== "Other" ? f.occ : "");
    return { name, occ: f.occ === "Other" ? "EVENT" : f.occ.toUpperCase().replace(/[^A-Z0-9]+/g, "-"), startMs, cap: Number(f.cap), tickets: Number(f.tix) || 1, mark: f.mk === "tap" ? "tap" : "auto", join: f.gj === "phone" ? "phone" : "name", tz: TZ, speed: Number(f.spd), rounds: Number(f.rnd), who: "list", invite: !!f.inv, rewards };
  }

  // ---------- Phase 4: "Continue with Google" and the Host's Finish setup (docs/ROLES_AND_CONSOLE_SPEC_4.md, C) ----------
  async function loadAuthConfig() { try { const c = await fetch(BASE + "/api/auth/config").then((x) => (x.ok ? x.json() : null)); S.loginAt = (c && c.loginAt) || null; if (S.loginAt && !secret) redraw(); } catch { S.loginAt = null; } return; /* e-mail is the only way in */ try { const r = await fetch(BASE + "/api/auth/config").then((x) => (x.ok ? x.json() : null)); S.gcid = (r && (r.google || r.clientId)) || ""; } catch { S.gcid = ""; } if (S.gcid) redraw(); }
  /** Draws Google's own button into #gbtn. The Google script is loaded only on a screen that shows the button. */
  function mountGoogle(intent) {
    const holder = document.getElementById("gbtn"); if (!holder || !S.gcid || holder.dataset.done === S.gcid + intent) return;
    holder.dataset.done = S.gcid + intent;
    const draw2 = () => { try { window.google.accounts.id.initialize({ client_id: S.gcid, callback: (resp) => googleDone(resp, intent) }); window.google.accounts.id.renderButton(holder, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular" }); } catch { holder.innerHTML = `<p class="zc-small">Open this page in your browser, or use an e-mail code.</p>`; } };
    if (window.google && window.google.accounts) return draw2();
    const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = draw2; sc.onerror = () => { holder.innerHTML = `<p class="zc-small">Open this page in your browser, or use an e-mail code.</p>`; };
    document.head.appendChild(sc);
  }
  async function googleDone(resp, intent) {
    try {
      let consent = null; // a Host accepting the role ticks the K5 box first
      if (intent === "host") { if (!CBConsent.all($app, "K5")) { S.setupMsg = "Please press the button again to go on."; return redraw(); } consent = CBConsent.payload($app, "K5"); }
      const r = await call("POST", "/api/auth/google", { credential: resp && resp.credential, intent, ...(intent === "host" ? { hostKey: secret, consent } : {}) });
      const k = r.token || r.key || r.organizerKey || r.hostKey; if (k) { secret = k; ss.set("cbz-org", k); }
      S.loginMsg = ""; S.setupMsg = ""; S.setup = null; bootstrap();
    } catch (e) { S.loginMsg = e.message; S.setupMsg = e.message; redraw(); }
  }
  const googleBlock = () => ""; // one way in: the e-mail (Option 1 code, Option 2 tap). No Google button, no pasted key.
  function setupView() {
    const T = S.setup || {}, m = S.setupMsg;
    const email = T.needEmail ? `<h4>1. Your e-mail</h4>${small(T.emailMasked ? "Use the e-mail your Organizer shared: " + esc(T.emailMasked) + "." : "Type your e-mail.")}${S.setupSent ? "" : CBConsent.html("K5")}${googleBlock()}
        ${S.setupSent ? `${lbl("setupcode", "The 6-digit code sent to you")}<input id="setupcode" class="zc-in" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="123456" value="${esc((S.sv || {}).setupcode || "")}"><div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="setupverify">Check the code</button></div>`
          : `${lbl("setupemail", "Your e-mail")}<input id="setupemail" class="zc-in" type="email" autocomplete="email" placeholder="your e-mail" value="${esc((S.sv || {}).setupemail || "")}"><div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="setupsend" data-needs="K5" disabled aria-disabled="true">Send a code</button></div>`}`
      : `<p class="zc-small">Your e-mail is checked${T.emailMasked ? ": " + esc(T.emailMasked) : ""}.</p>`;
    const mobile = T.needMobile ? `<h4>${T.needEmail ? "2" : "1"}. Your mobile number</h4>${small("Typed once. No code is sent to it.")}${lbl("setupmobile", "Your mobile number")}<input id="setupmobile" class="zc-in" inputmode="tel" autocomplete="tel" placeholder="415 555 0132"><div class="zc-foot"><button type="button" class="zc-btn zc-btn-s" id="setupmobilego">Save your number</button></div>` : "";
    return `<div class="zc-frame zc-login"><header class="zc-bar"><span class="zc-brand"><img src="/icon-192.png" alt="" width="36" height="36"> <b class="zc-name"><i>Corporate</i> <span>Bingo</span></b></span><span class="zc-pill zc-pill-role">Host</span></header><div class="zc-main"><div class="zc-block" id="finishsetup"><h3>Finish setup</h3>${small("Two quick things, then your game opens. This link works once.")}${m ? `<div class="zc-toast" role="status">${esc(m)}</div>` : ""}${email}${mobile}</div></div></div>`;
  }
  async function setupStep(path, body, okSent) {
    try { const r = await call("POST", path, body); if (r && r.token) { secret = r.token; ss.set("cbz-org", secret); } /* the e-mail is confirmed: this device gets its own key */ S.setupMsg = ""; if (okSent) S.setupSent = true; if (path.indexOf("/email/verify") > 0) delete (S.sv || {}).setupcode; S.setup = await call("GET", "/api/host/setup"); if (S.setup && S.setup.ready !== false) { S.setup = null; S.setupSent = false; return bootstrap(); } }
    catch (e) { S.setupMsg = friendly(e); }
    redraw();
  }
  // ---------- what the console loads ----------
  async function namesFor(ids) {
    if (S.shield) return; // AI helper mode: names are never fetched
    const nm = S.nameCache || (S.nameCache = new Map()), want = ids.filter((p) => !nm.has(p));
    for (let i = 0; i < want.length; i += 50) { try { const r = await call("GET", `/api/z/${eid}/names?pids=${want.slice(i, i + 50).join(",")}`); for (const [k, v] of Object.entries(r.names || {})) nm.set(k, v); } catch { /* shown as Participant */ } }
  }
  async function computeLucky(now) {
    const L = (S.cfg.breaks || []).filter((b) => b.kind === "lucky"); const out = [];
    const st = S.st || null; const stride = S.info.callSeconds / 3;
    for (let i = 0; i < L.length; i++) {
      const round = ZG.luckyRound(st, S.info.startRound + ZG.GRACE_ROUNDS, stride, S.cfg.breaks, L[i]);
      if (round === null || now === null || round > now) { out.push(null); continue; }
      const x = S.luckyRand && S.luckyRand[round] ? S.luckyRand[round] : await ZG.fetchRound(round);
      if (!x) { out.push(null); continue; }
      (S.luckyRand = S.luckyRand || {})[round] = x;
      const winners = ZG.luckyWinners(eid, L[i].after, x.randomness, S.people.filter((p) => !(p.jr > 0) || ZG.countFromOf(p.jr) <= round).map((p) => p.pid), L[i].winners || 3); // only people whose numbers counted by then
      out.push({ winners, published: (S.published || []).some((r) => r.pattern === "lucky" && r.ordinal === i + 1) });
    }
    return out;
  }
  S.pp = { list: null, err: "", limit: 0, common: "", me: null, waiting: null, approved: [], decided: [], confirm: "", sent: {}, sentFor: "", sum: "", wrong: [] };
  S.shield = ss.get("cbz-shield") === "1"; S.acctOpen = null; S.mkrole = "organizer"; S.screen = "";
  const GROUPS = { 1: ["occ", "oname", "day", "dayo", "time", "timeo"], 2: ["cap", "cm", "tix", "spd", "rnd", "who", "inv", "per", "cats", "room"], 3: ["hs", "ph", "bundle"], 4: ["opN", "op", "midN", "mid", "clN", "cl", "lucky", "brand"] };
  /** Brings the form in line with what the server holds, step by step, but never over a step the person has started changing (an AI may be changing the draft at the same time). */
  function syncForm() {
    const fresh = formFromServer();
    if (!S.f || S.fFor !== eid) { S.bad = {}; S.saved = {}; S.f = fresh; S.fBase = JSON.parse(JSON.stringify(fresh)); S.fFor = eid; return; }
    for (const n of [1, 2, 3, 4]) { if (GROUPS[n].every((k) => JSON.stringify(S.f[k]) === JSON.stringify(S.fBase[k]))) GROUPS[n].forEach((k) => (S.f[k] = fresh[k])); }
    S.f.legacy = fresh.legacy; S.fBase = JSON.parse(JSON.stringify(fresh)); // what the server holds decides which of the four quiet choices an older game still shows
  }
  /** 1.8.2 (owner rule, 5 Dec 2026): how payment is taken, from GET /api/payments/status. null = not known (no answer yet, a bad answer, or none in 8 seconds). */
  async function loadPayMode() { const st = await Promise.race([fetch(BASE + "/api/payments/status").then((r) => (r.ok ? r.json() : null)).catch(() => null), new Promise((res) => setTimeout(() => res(null), window.CB_STATUS_MS || 8000))]); S.viaConsole = st && typeof st.viaConsole === "boolean" ? st.viaConsole : null; }
  async function loadPacks() { try { S.packs = (await fetch(BASE + "/api/z/ai-manifest").then((r) => r.json())).packs || []; } catch { S.packs = []; } }

  async function redeemPass() { // a demo pass link was opened in this browser and the person is now signed in as an organizer: it gives ONE free game, once
    let v = null; try { v = JSON.parse(ls.get("cbz-pass") || "null"); } catch { v = null; }
    if (!v || !v.t) return; if (Date.now() - (Number(v.at) || 0) > 14 * 86400000) { ls.set("cbz-pass", ""); return; }
    if (!isOrg() || !secret) return;
    ls.set("cbz-pass", ""); // used or refused, it is not tried again
    try { const r = await call("POST", "/api/pass", { token: v.t }); S.passMsg = r.again ? "This demo link is already yours: press Create a new game." : `Your demo is ready: one game of up to ${r.cap} people at ${zeroPrice()}. In step 2 choose "Up to ${r.cap} people".`; }
    catch (e) { S.passMsg = e && e.message ? e.message : "This demo link could not be used. Please ask for a new one."; }
  }
  async function refreshHome() {
    if (isOrg()) await redeemPass(); // a demo pass link opened in this browser is used now (before a first game is made for a new person)
    S.screen = "home";
    try { S.keys = (await call("GET", "/api/org/keys")).keys; } catch { S.keys = []; }
    try { S.sugs = (await call("GET", "/api/z/suggestions")).suggestions.slice(0, 6); } catch { S.sugs = []; }
    try { S.history = await call("GET", "/api/history"); } catch (e) { if (e.status === 403) { secret = ""; S.loginMsg = "That sign-in key or link was not accepted. A link you were sent may have expired, been replaced, or the game may have been cancelled: please ask the Organizer."; } }
    redraw();
  }
  async function loadAccount() { try { S.keys = (await call("GET", "/api/org/keys")).keys; } catch { S.keys = []; } redraw(); }
  async function refreshTeam() {
    if (!canRun() || !secret) return;
    try { S.team = await call("GET", "/api/org/team" + (eid ? "?e=" + encodeURIComponent(eid) : "")); S.teamErr = ""; } catch (e) { S.team = null; S.teamErr = e.status === 404 || e.status === 405 ? "The team list is not switched on yet. You can add people as soon as it is." : friendly(e); }
    S.hostN = 0;
    if (S.team && role() === "host") { try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("key|" + secret)); const id = Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("").slice(0, 10); S.hostN = ((S.team.hosts || []).findIndex((h) => h.id === id) + 1) || 0; } catch { /* the label stays plain */ } }
    redraw();
  }
  function initOpen() {
    if (S.openInit === eid) return; S.openInit = eid; loadDone();
    const nx = nextStep();
    if (S.cloneNew === eid && S.cloneDated !== eid && canRun()) { S.open = 1; return; } // a game made like another opens on the date and time
    S.open = ACTSTEP[ACT] && canRun() ? ACTSTEP[ACT] : role() !== "cohost" && S.started && !S.draft && !S.unpaid ? 9 : role() !== "cohost" && !S.draft && !payState().paid ? 8 : nx ? nx[0] : 1;
  }
  async function refreshCohost() {
    try { S.coh = await call("GET", `/api/z/${eid}/cohost`); S.cohErr = ""; } catch (e) { S.cohErr = e.status === 404 || e.status === 405 ? "Your game page is not switched on yet. Please try again a little later." : friendly(e); }
    initOpen(); if (S.open === 2 && !S.shield) await loadPeople(); redraw();
  }
  async function refreshEng() {
    if (role() === "cohost") return refreshCohost();
    if (role() === "host" && S.setup && S.setup.ready === false) return; // a Host who has not finished the first-open setup (e-mail, mobile) cannot open the game yet: never ask for it, never show "this link no longer opens the game" in the middle of the setup
    S.screen = "eng";
    try {
      S.info = await call("GET", `/api/z/${eid}/info`); S.draft = !!S.info.draft; S.unpaid = !!S.info.unpaid; S.locked = !!S.info.locked;
      if (ACT === "publish" && S.draft && !S.actOpened) { S.pubOpen = true; S.actOpened = true; } // the AI's hand-over link: the publish card is open and waiting for the organizer's own tap
      let pr = await call("GET", `/api/z/${eid}/participants`); S.people = pr.participants; S.closed = pr.closed; S.whoCanJoin = pr.whoCanJoin || S.whoCanJoin;
      while (S.people.length < pr.total) { const more = await call("GET", `/api/z/${eid}/participants?offset=${S.people.length}`); if (!more.participants.length) break; S.people.push(...more.participants); } // a long list arrives in pages
      S.cfg = { name: pr.name, tickets: pr.tickets, rewards: pr.rewards, breaks: pr.breaks, opening: pr.opening || [], closing: pr.closing || [], rounds: pr.rounds || 1, invites: pr.invites };
      try { S.sum = await call("GET", `/api/z/${eid}/summary`); } catch { S.sum = S.sum || null; }
      if (S.sum) { S.cfg.verify = S.sum.verify; S.cfg.employeesOnly = S.sum.employeesOnly; S.cfg.idKind = S.sum.idKind; S.cfg.idClean = S.sum.idClean; } // what a person must give is part of the saved game: step 2 opens on it and saves it back unchanged
      try { S.claims = (await call("GET", `/api/z/${eid}/claims`)).claims; } catch (e) { if (isOrg()) throw e; S.claims = []; }
      try { S.reqs = (await call("GET", `/api/z/${eid}/control/request`)).requests; } catch { S.reqs = []; }
      if ((!S.started || S.info.callMode === "host") && !S.draft) { try { const k = await TBControl.ensureKey(eid, { token: secret, base: BASE, prefix: "/api/z" }); if (!k.ok && !S.ctlNote) S.ctlNote = k.reason || ""; } catch { /* the pause is optional; the engagement does not depend on it */ } } // an engagement made by the AI has no pause key until the organizer opens it here
      const cf0 = await fetch(BASE + `/api/z/${eid}/control?hc=1`).then((r) => (r.ok ? r.json() : null)); const cf = cf0 && cf0.pubKey ? cf0 : null; // a held (unpaid) engagement answers {locked:true} with no signing key: that is not a pause file
      S.control = null; S.cf = cf; S.pausedBy = null; S.hostWait = null; S.hostKeyOk = false; S.hostMain = false;
      if (hostKeyOn() && cf) { const au = { token: secret, base: BASE, prefix: "/api/z" }; try { if (role() === "host") { S.hostMain = await TBControl.holdsMain(eid, cf.pubKey); if (!S.hostMain) { const o = await TBControl.hostOffer(eid, au); S.hostKeyOk = !!(o && o.approved); } } else if (isOrg()) S.hostWait = await TBControl.hostWaiting(eid, au); } catch { /* the Host key is optional */ } }
      const now = await latestRound();
      let st = null;
      if (cf) { st = ZG.resolveControl(ZG.cfgOf(cf), cf.messages, ZG.cleanHolds(cf.holds)); S.st = st; const org = ZG.resolveControl(ZG.cfgOf(cf), cf.messages); /* call times include claim holds; "Paused" and Resume are about the Organizer's or Host's own pause only */ S.control = { pausedNow: now !== null && org.intervals.some((i) => now >= i.start && now < i.end) }; if (S.control.pausedNow) { const pm = cf.messages.filter((m) => m.action === "pause" && m.atBeaconRound <= now).sort((x, y) => y.atBeaconRound - x.atBeaconRound || y.seq - x.seq)[0]; S.pausedBy = pm && pm.by === "host" ? "host" : "organizer"; } } else S.st = null;
      const hostCalled = S.info.callMode === "host";
      if (hostCalled && !st) S.st = st = ZG.emptyHostState(); // host-called, no key yet: nothing is called
      const stride = S.info.callSeconds / 3;
      const schedOf = (r) => Array.from({ length: 75 }, (_, k) => ZG.callRoundR(st, S.info.startRound + ZG.GRACE_ROUNDS, stride, S.cfg.breaks, r, k));
      S.started = !S.info.waitingStart && now !== null && now >= S.info.startRound + ZG.GRACE_ROUNDS;
      try { S.published = (await fetch(BASE + `/api/z/${eid}/results`).then((r) => r.json())).results || []; } catch { S.published = S.published || []; }
      if (!S.store) S.store = new ZG.RoundStore({});
      S.logs = {}; let budget = 60; // catch up quickly when the console is opened late
      for (let r = 1; r <= S.cfg.rounds; r++) {
        const sched = schedOf(r);
        const upto = sched.filter((x) => x !== null && now !== null && !S.locked && x <= now); // held for non-payment: nothing is shown to anyone, the organizer included
        const need = upto.filter((x) => !S.store.rounds.has(x)).slice(0, budget); budget -= need.length;
        await Promise.all(need.map((x, i) => (now - x <= 2 ? S.store.fetchLive(x, i) : S.store.fetchBackfill(x, i))));
        S.logs[r] = ZG.logFrom(ZG.roundEid(eid, r), sched.filter((x) => x !== null), S.store, upto.length);
      }
      S.store.verifySome(3);
      if (hostCalled) { const nr = st.nextRounds || []; S.calls = { count: nr.length, total: 75 * S.cfg.rounds, pending: nr.length > 0 && now !== null && nr[nr.length - 1] > now, stopped: st.stopRound !== null }; }
      S.round = Math.max(1, ...Object.keys(S.logs).filter((r) => S.logs[r].length > 0).map(Number));
      S.log = S.logs[S.round] || [];
      const pids = S.people.map((p) => p.pid);
      const cfOf = new Map(S.people.filter((p) => p.jr > 0).map((p) => [p.pid, ZG.countFromOf(p.jr)])); // people who joined after the first number count from 90 s after joining
      const callRoundsOf = {}; for (let r = 1; r <= S.cfg.rounds; r++) callRoundsOf[r] = schedOf(r).filter((x) => x !== null);
      const late = { countFrom: cfOf, callRounds: callRoundsOf };
      S.checked = ZG.checkClaims(eid, S.claims.map((c) => ({ pid: c.pid, pattern: c.pattern, idx: c.idx, round: c.round })), S.logs, S.cfg, late);
      const nm = S.nameCache || (S.nameCache = new Map()); // names are sealed on our side: the console asks for the few it shows (winners), 50 at a time
      const settled = [];
      for (let r = 1; r <= S.cfg.rounds; r++) if (S.logs[r].length) settled.push(...ZG.settleAll(eid, pids, S.logs[r], S.cfg, r, { countFrom: cfOf, callRounds: callRoundsOf[r] }));
      if (S.info.claimPress) { settled.length = 0; for (const x of S.published || []) if (x.pattern !== "lucky") settled.push({ pattern: x.pattern, ordinal: x.ordinal, round: x.round || 1, idx: x.idx, pids: x.winners || [] }); } // press-Claim games: only a claimed prize is won
      await namesFor([...new Set(settled.filter((x) => x.pids.length <= 3).flatMap((x) => x.pids))]);
      // 1.9.2 (D-13, P1-BINGO-CLAIM): while a claim is being checked, a win the phones have not confirmed yet is never shown as won here: it says "Being confirmed by the phones", as a lucky draw does. The big screen and every phone show it the same way.
      const holdNow = !!cf && now !== null && ZG.claimHoldNow(cf, now), confirmed = (x) => (S.published || []).some((r) => r.pattern === x.pattern && r.ordinal === x.ordinal && (r.round === undefined || r.round === (x.round || 1)) && (r.count > 0 || (r.winners && r.winners.length)));
      S.settledPreview = settled.map((x) => ({ ...x, ...(holdNow && !confirmed(x) ? { checking: true } : {}), names: x.pids.length <= 3 && !S.shield ? x.pids.map((p) => nm.get(p) || "Participant").join(", ") : "" }));
      S.lucky = await computeLucky(now);
      try { S.life = await call("GET", `/api/z/${eid}/life`); } catch { S.life = null; }
      if (S.started && !S.draft) { try { S.prizes = (await call("GET", `/api/z/${eid}/prizes`)).prizes || []; } catch { S.prizes = S.prizes || []; } try { S.published = (await fetch(BASE + `/api/z/${eid}/results`).then((r) => r.json())).results || []; } catch { /* shown next time */ } } // the software decides the winners; this page only watches
      syncForm(); initOpen(); if (needPeople()) await loadPeople();
    } catch (e) { S.note = e.status === 404 ? "That game was not found." : e.status === 403 ? (S.deadLink = true, "Your sign-in has expired or does not belong to this game. Open the home page and sign in again.") : "Could not refresh. Retrying…"; }
    redraw();
  }

  // ---------- drawing ----------
  /** A link that no longer opens the game (cancelled, retired, replaced): a plain page, with none of the Organizer's controls. */
  const deadLinkView = () => frame(`<div class="zc-body"><div class="zc-main"><div class="zc-block" id="deadlink"><h3>This link no longer opens the game</h3><p style="margin:0">The game may have been cancelled, or the Organizer replaced your link with a new one. Please ask the Organizer.</p></div></div></div>`, false);
  let lastHtml = "";
  const CB = {}; // the ticks of each Terms point while the page redraws itself: never ticked in advance, never kept between visits
  const cbWire = () => ["K1", "K5", "K6"].forEach((k) => { if ($app.querySelector(`[data-cbc="${k}"]`)) CBConsent.wire($app, k, CB[k] || (CB[k] = {})); });
  function view() {
    if (!secret) return loginView(S.loginMsg || "");
    if (S.deadLink && /^cb[hc]_/.test(secret)) return deadLinkView(); // a Host or Co-host key (cbh_ / cbc_) that the server no longer accepts
    if (role() === "host" && S.setup && S.setup.ready === false) return setupView();
    const r = role();
    if (r === "partner") return partnerView();
    if (!eid) { if (S.screen === "quick" && canRun()) return quickView(); return r === "organizer" ? homeView() : waitLinkView(); }
    if (r === "cohost") return cohostView();
    if (!S.cfg || !S.info || !S.f) return loadingView();
    return engView();
  }
  const redraw = () => draw(view());
  /** Redraws only when something really changed: an AI (or a person) working on the page keeps the same elements instead of having them replaced every few seconds. */
  function draw(v) {
    if (v === lastHtml && $app.firstChild) return;
    // A redraw (for any reason) must never interrupt a person who is typing: the box in use keeps its text, its focus and its cursor.
    const ae = document.activeElement, keep = ae && ae.id && $app.contains(ae) && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd, v: ae.value, type: ae.type } : null;
    lastHtml = v; $app.innerHTML = v;
    if (keep && keep.type !== "checkbox" && keep.type !== "radio") { const el = document.getElementById(keep.id); if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) { if (el.value !== keep.v) el.value = keep.v; try { el.focus({ preventScroll: true }); if (keep.s !== null) el.setSelectionRange(keep.s, keep.e); } catch { /* a box that has no cursor */ } } }
    bind(); cbWire(); a11y(); markAct();
  }
  /** Every field gets a label that is really linked to it, every note is announced, every button has a name: an AI (or a screen reader) reads the page by these. */
  function a11y() {
    $app.querySelectorAll("label").forEach((l) => {
      if (l.getAttribute("for") || l.querySelector("input,select,textarea")) return;
      const t = l.nextElementSibling; const ctl = t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) ? t : t.querySelector && t.querySelector("input,select,textarea"));
      if (ctl && ctl.id) l.setAttribute("for", ctl.id);
    });
    $app.querySelectorAll("input,select,textarea").forEach((c) => { if (!c.getAttribute("aria-label") && !(c.id && $app.querySelector(`label[for="${c.id}"]`)) && !c.closest("label")) { const ph = c.getAttribute("placeholder"); if (ph) c.setAttribute("aria-label", ph); } });
    $app.querySelectorAll("button:not([aria-label])").forEach((b) => { if (!b.textContent.trim() && b.title) b.setAttribute("aria-label", b.title); });
  }
  function markAct() { // the one button the AI asked about is outlined and scrolled into view; it is never pressed for you
    if (!ACT || !eid || S.actMarked === eid + ACT) return;
    const el = ACT === "publish" ? document.getElementById("pubgo") || document.getElementById("publishopen") : ACT === "erase" ? document.getElementById("erase") : document.querySelector(`[data-ctl="${ACT === "stop" ? "stop" : "pause"}"]`);
    if (!el) return; S.actMarked = eid + ACT; el.style.outline = "4px solid #E4572E"; el.style.outlineOffset = "3px"; try { el.scrollIntoView({ block: "center" }); } catch { /* not every browser */ }
  }
  const go = (id) => { const e = document.getElementById(id); if (e && e.scrollIntoView) { try { e.scrollIntoView({ behavior: "smooth", block: "start" }); } catch { /* not every browser */ } } };
  function openStep(n) { S.open = n; S.sheet = false; S.toast = ""; S.note = ""; if (n === 5) refreshTeam(); redraw(); go("sec" + n); if ((n === 6 && canRun()) || (n === 2 && role() === "cohost")) loadPeople().then(redraw); }
  window.ctzStep = () => S.open; window.ctzStepName = (n) => STEP_NAMES[n - 1]; // for the guide: which step the person is on
  window.ctzFocus = (n, sel) => { try { openStep(n); } catch { return; } requestAnimationFrame(() => { if (sel && window.CTG) CTG.focus(sel.split(",").map((x) => "#sec" + n + " " + x.trim()).join(",") + "," + sel); }); }; // used by the guide: open step n, then the box
  function advance(n) { const nx = steps().find((s) => s[0] > n && !isDone(s[0])) || nextStep(); S.open = nx ? nx[0] : n; S.sheet = false; redraw(); go("sec" + S.open); }

  // ---------- saving a step ----------
  const MSG_PAST = "Please choose a start time in the future (at least 2 hours ahead is best).";
  function startOf(f) {
    const date = f.day === "other" ? f.dayo : f.day, time = f.time === "other" ? f.timeo : f.time;
    const dk = f.day === "other" ? "dayo" : "day", tk = f.time === "other" ? "timeo" : "time"; // the cross goes on the box the person fills in
    if (!date && !time) throw fieldErr([dk, tk], "Pick the day and the time.");
    if (!date) throw fieldErr(dk, "Pick the day."); if (!time) throw fieldErr(tk, "Pick the time.");
    const [y, mo, d] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number);
    return localToUtc(y, mo, d, h, mi);
  }
  function rewardsOut(f) {
    const rewards = [];
    for (const [k] of HS) {
      const h = f.hs[k]; if (!h.on) continue;
      for (let o = 1; o <= (Number(h.n) || 1); o++) rewards.push({ pattern: k, scope: "ticket", ordinal: o, text: h.diff && Number(h.n) > 1 ? prizeText(perFill(h)[o - 1].pt, perFill(h)[o - 1].pd) : !h.dirty && h.orig[o - 1] !== undefined ? h.orig[o - 1] : prizeText(h.pt, h.pd) });
    }
    return rewards;
  }
  function momentsOut(f) {
    const t = Number(f.tix) || 1, lim = maxFor(t);
    const rows = (g, N, cap, after) => f[g].slice(0, Math.min(Number(N) || 0, cap)).map((m) => momentOut(m, after)).filter(Boolean);
    const lucky = f.lucky.map((l) => ({ kind: "lucky", title: prizeText(l.pt, l.pd) || "Lucky draw", winners: Number(l.win) || 3, ...(l.style === "scratch" ? { style: "scratch" } : {}), ...(l.after ? { after: l.after, seconds: l.sec || 60 } : {}) }));
    return { tickets: t, opening: rows("op", f.opN, lim.op, false), breaks: [...rows("mid", f.midN, lim.mid, true), ...lucky], closing: rows("cl", f.clN, lim.cl, false) };
  }
  /** The question a known server refusal is about ("" when it is not known: the message then stays at the top only). */
  function serverField(n, m) {
    const f = S.f; if (!f) return "";
    if (n === 2 && /number of people must be|limit cannot be lower than the people|That many participants needs/i.test(m)) return "cap";
    if (n === 4 && /brand colours/i.test(m)) return "brandcolor";
    if (n === 4 && /brand name|logo/i.test(m)) return "brand";
    if (n !== 4) return "";
    const lim = maxFor(Number(f.tix) || 1), v = (x) => String(x.v || "").trim();
    const pick = (ok) => { for (const g of ["op", "mid", "cl"]) { const N = Math.min(Number(f[g + "N"]) || 0, lim[g]); for (let i = 0; i < N; i++) { const x = f[g][i]; if (x && !momentEmpty(x) && ok(x, g)) return g + "." + i; } } return ""; };
    if (/must start with https/i.test(m)) return pick((x) => x.k !== "msg" && v(x) && !v(x).startsWith("/") && !/^https:\/\/[^\s<>"'`]+$/i.test(v(x)));
    if (/not a YouTube video link/i.test(m)) return pick((x) => x.k === "yt" && v(x) && !ytC(v(x)));
    if (/needs a link/i.test(m)) return pick((x) => x.k !== "msg" && x.k !== "slides" && !v(x));
    if (/seconds/i.test(m)) return pick((x, g) => { const t = String(x.s || "").trim(), z = Number(t); return g !== "cl" && t !== "" && (!Number.isInteger(z) || z < 15 || z % 3 !== 0 || z > (g === "op" ? 120 : 600)); });
    return "";
  }
  /** The box to put the cursor in for a refusal about one moment: its seconds box for a length, its link box for a link. */
  const focusFor = (key, m) => (/^(op|mid|cl)\.\d+$/.test(key) ? (/seconds/i.test(m) ? fid(key + ".s") : /link/i.test(m) ? fid(key + ".v") : "") : "");
  async function saveStep(n) {
    S.toast = "";
    try {
      const f = S.f;
      if (role() === "cohost") { markDone(n); return advance(n); }
      if (n === 1) { const name = f.occ === "Other" ? (f.oname || "").trim() : f.occ; if (!name) throw fieldErr("oname", "Please write a name for your game."); const ms = startOf(f); if (!(ms > Date.now())) { const dt = f.day === "other" ? f.dayo : f.day; if (dt < istDateStr(istNow())) throw fieldErr(f.day === "other" ? "dayo" : "day", "That day has already passed. Please choose a start time in the future, on today or a later day."); throw fieldErr(f.time === "other" ? "timeo" : "time", MSG_PAST); } const lastMs = S.info && S.info.moveUntilMs ? S.info.moveUntilMs - 1 : Date.now() + 30 * 86400000; if (ms > lastMs) throw fieldErr(f.day === "other" ? "dayo" : "day", S.info && S.info.moveUntilMs ? "Your credit and your game last 365 days from the payment, so a paid game can be moved to any day within 365 days of it. Please pick an earlier date." : "A game that is not paid for yet can start at most 30 days from today. Once it is paid, the Organizer can move it to any day within 365 days of the payment."); await call("PATCH", `/api/z/${eid}/settings`, { name, startRound: ZG.roundAt(ms), tz: TZ }); }
      else if (n === 2) { { const c = Number(f.cap); if (!Number.isInteger(c) || c < 1) throw fieldErr("cap", "Please give the number of participants, for example 180."); if (c > 10000) throw fieldErr("cap", "For more than 10,000 participants, please write from the contact page and it will be arranged."); } if (f.inv && !f.cats.length) throw fieldErr("cats", "Pick at least one kind of guest."); await call("PATCH", `/api/z/${eid}/settings`, { cap: Number(f.cap), ...(S.info && S.info.hostCallAllowed ? { callMode: Number(f.cap) <= S.info.hostCallMax && f.cm === "host" ? "host" : "auto" } : {}), callSeconds: Number(f.spd), tickets: Number(f.tix), mark: f.mk === "tap" ? "tap" : "auto", join: f.gj === "phone" ? "phone" : "name", rounds: Number(f.rnd), whoCanJoin: "list", verify: "id", idKind: f.idk === "email" ? "email" : "emp", employeesOnly: f.inv ? false : !!f.emp, roomMode: !!f.room, invites: { on: !!f.inv, per: Number(f.per) || 4, cats: f.cats } }); } // 20 Nov 2026: every game is for the people on its list, by ID; an ID that is not listed waits for a yes
      else if (n === 3) { const rewards = rewardsOut(f); if (!rewards.length) throw fieldErr("hs", "Tick at least one prize."); await call("PATCH", `/api/z/${eid}/settings`, { tickets: Number(f.tix), rewards }); }
      else if (n === 4) {
        const bn = (f.brand.name || "").trim(), bc = f.brand.color || "", bl = f.brand.logo || "", brandChanged = JSON.stringify(f.brand) !== JSON.stringify((S.fBase || {}).brand);
        if (brandChanged && (bn || bc || bl) && !bn) throw fieldErr("brand", "Add your company name for the top of the card, or clear the colour and logo.");
        if (brandChanged && (bn || bl) && !bc) throw fieldErr("brandcolor", "Pick an accent colour for your company strip.");
        await call("PATCH", `/api/z/${eid}/settings`, { ...momentsOut(f), ...(brandChanged ? { brand: bn ? { name: bn, color: bc, ...(bl ? { logo: bl } : {}) } : {} } : {}) });
      }
      if (n <= 4 && GROUPS[n]) { S.saved = S.saved || {}; for (const k of GROUPS[n]) S.saved[k] = JSON.stringify(S.f[k] === undefined ? null : S.f[k]); } // what was really saved: "Completed" while the answer stays the same
      if (S.bad) for (const k of Object.keys(S.bad)) if (qStep(qTop(k)) === n) delete S.bad[k];
      if (n === 1 && S.cloneNew === eid) S.cloneDated = eid;
      if (n <= 4) { markDone(n); S.note = "Saved."; await refreshEng(); return advance(n); }
      markDone(n); advance(n);
    } catch (e) {
      S.toast = friendly(e); S.bad = S.bad || {};
      const keys = e && e.field ? [].concat(e.field) : e && e.status >= 400 && e.status < 500 ? [serverField(n, String(e.message || ""))].filter(Boolean) : []; // a known refusal of the server goes on its question; anything else stays the message at the top
      for (const k of keys) S.bad[k] = e.message;
      redraw();
      if (keys.length) { const q = document.getElementById("qbad-" + String(keys[0]).replace(/\./g, "-")); if (q && q.scrollIntoView) { try { q.scrollIntoView({ block: "center", behavior: "auto" }); } catch { /* not every browser */ } const c = q.nextElementSibling; const own = focusFor(keys[0], String(e.message || "")); const t = (own && document.getElementById(own)) || (c && (c.matches("input,select,textarea,button") ? c : c.querySelector("input,select,textarea,button"))); if (t && t.focus) t.focus(); return; } }
      go("sec" + n);
    }
  }

  // ---------- quick setup: make the draft ----------
  let wantDemo = false; // set by startNew(true) only while DEMO_GAME is on
  async function makeDraft(r, id, hasName) {
    const res = await call("POST", "/api/z", { ...(wantDemo ? { demo: true } : {}), id, ...(r.name ? { name: r.name } : {}), startRound: ZG.roundAt(r.startMs), callSeconds: r.speed, cap: r.cap, tickets: r.tickets, mark: r.mark, join: r.join, tz: r.tz, rounds: r.rounds, rewards: r.rewards, whoCanJoin: "list", verify: "id" });
    return res;
  }
  async function afterCreate(id, r) {
    if (r && r.invite) await call("PATCH", `/api/z/${id}/settings`, { invites: { on: true, per: 4, cats: ["family", "colleagues"] } });
    let k = { ok: false, reason: "" }; try { k = await TBControl.ensureKey(id, { token: secret, base: BASE, prefix: "/api/z" }); } catch { /* the pause key is optional: the game does not depend on it */ }
    eid = id; history.replaceState(null, "", "?e=" + id + (BASE ? "&api=" + encodeURIComponent(BASE) : "")); S.store = null; S.f = null; S.fFor = ""; S.openInit = ""; S.cfg = null; S.info = null; S.sum = null; S.screen = "eng";
    return k;
  }
  function quickSummary() {
    const el = document.getElementById("qk-summary"); if (!el) return;
    try { const r = quickRead(); const when2 = new Date(r.startMs + tzOffsetMs(r.startMs)).toISOString(), ok = r.startMs > Date.now();
      el.textContent = `${r.name || "Your game"}: ${when2.slice(0, 10)} at ${when2.slice(11, 16)} (${tzName()} time)${ok ? "" : " (that time has passed: choose a later one)"}; up to ${r.cap} people; ${r.tickets} card${r.tickets === 1 ? "" : "s"} each, a number every ${r.speed} seconds, ${r.rounds} round${r.rounds === 1 ? "" : "s"}; ${r.who === "list" ? "only people on a list" : "anyone with the link"}; ${r.rewards.length} prize${r.rewards.length === 1 ? "" : "s"}.`; } catch { el.textContent = ""; }
  }
  async function quickSave() {
    const err = document.getElementById("qk-err"); err.style.display = "none";
    try {
      const r = quickRead(); if (!(r.startMs > Date.now())) throw new Error(MSG_PAST);
      if (!r.rewards.length) throw new Error("Tick at least one prize.");
      const md = new Date(r.startMs + tzOffsetMs(r.startMs)), base = `${(r.name ? r.name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) : "") || r.occ}-${pad2(md.getUTCMonth() + 1)}${pad2(md.getUTCDate())}`.slice(0, 36);
      let id = base, made = null;
      for (let i = 1; i <= 9 && !made; i++) { id = i === 1 ? base : `${base}-${i}`; const res = await makeDraft(r, id); if (!res.existed) made = res; }
      if (!made) throw new Error("Could not find an available game code. Try a different name.");
      const k = await afterCreate(id, r);
      S.note = "Your draft is saved. Add your brand messages, videos or a lucky draw below if you want, then publish it." + (k.ok || !k.reason ? "" : " Pause control is unavailable: " + k.reason);
      refreshEng();
    } catch (e) { err.textContent = e.message; err.style.display = ""; }
  }
  async function startNew(demo) {
    const saved = S.f; S.f = quickDefault(); if (demo) S.f.cap = String(DEMO_CAP); const rr = quickRead(); S.f = saved;
    const id = randId();
    wantDemo = !!(demo && DEMO_GAME);
    try { await makeDraft({ ...rr, name: "" }, id); } finally { wantDemo = false; }
    const k = await afterCreate(id, rr);
    S.note = "Your draft is saved. Open each step and tap your choices." + (k.ok || !k.reason ? "" : " Pause control is unavailable: " + k.reason);
    refreshEng();
  }

  // ---------- buttons and fields ----------
  const looksPhone = (s) => /^[+()\d][\d ()+\-]*$/.test(String(s).trim()) && String(s).replace(/\D/g, "").length >= 8;
  const parseList = (text) => {
    if (idGame()) { const r = window.ZIdList.parse(String(text)), out = r.ids.map((id) => ({ name: "", phone: "", empId: id })).concat(r.invalid.map((x) => ({ name: "", phone: "", empId: x.raw }))); out.repeated = r.repeated || 0; return out; } // an ID game: only the ID column is read; any name, e-mail or mobile column is dropped here and never leaves the browser
    const lines = String(text).split(/\r?\n/).map((l) => l.replace(/"/g, "").trim()).filter(Boolean);
    let map = null;
    if (lines.length && /name|mobile|phone|employee|emp/i.test(lines[0]) && !/\d{8,}/.test(lines[0]) && lines[0].indexOf("@") < 0) {
      const h = lines.shift().split(/[,;\t]/).map((c) => c.trim().toLowerCase());
      map = { n: h.findIndex((c) => /name/.test(c) && !/employee|emp/.test(c)), p: h.findIndex((c) => /mobile|phone|number/.test(c) && !/employee|emp/.test(c)), e: h.findIndex((c) => /employee|emp|staff|\bid\b/.test(c)) };
    }
    return lines.map((l) => {
      const c = l.split(/[,;\t]/).map((x) => x.trim());
      if (map && c.length > 1) return { name: map.n >= 0 ? c[map.n] || "" : "", phone: map.p >= 0 ? c[map.p] || "" : "", empId: map.e >= 0 ? c[map.e] || "" : "" };
      if (c.length >= 3) return looksPhone(c[1]) || !looksPhone(c[2]) ? { name: c[0], phone: c[1], empId: c[2] } : { name: c[0], phone: c[2], empId: c[1] };
      if (c.length === 2) return looksPhone(c[1]) ? { name: c[0], phone: c[1] } : vmode() !== "mobile" ? { name: c[0], phone: "", empId: c[1] } : { name: c[0], phone: c[1] };
      const m = l.match(/^(.*?)[,;\t ]+([+()\d][\d ()+-]{4,})$/) || l.match(/^()([+()\d][\d ()+-]{8,})$/);
      if (vmode() !== "mobile" && idKindNow() === "email" && /^[^\s,;]+@[^\s,;]+$/.test(l)) return { name: "", phone: "", empId: l }; // a line with only an Email ID
      return m ? { name: m[1].trim(), phone: m[2].trim() } : vmode() !== "mobile" && /^[A-Za-z0-9][A-Za-z0-9._\-\/]{0,29}$/.test(l) ? { name: "", phone: "", empId: l } : { name: l, phone: "" };
    });
  };
  function applyBundle(b) { applyBundleTo(S.f, b); }
  function onField(el) {
    const path = el.dataset.fi, had = qSig(qTop(path));
    setP(path, el.value);
    if (had !== qSig(qTop(path))) qPatch(); // a cross or Completed that changes with this answer changes in place: the box keeps its focus and its cursor
    if (/^hs\.[a-z0-9]+\.(pd|per\.\d+\.pd)$/.test(path)) S.f.hs[path.split(".")[1]].dirty = true;
    const lk = document.querySelector(`[data-lk="${path.replace(/\.(v|t|s)$/, "")}"]`);
    if (lk && /\.v$/.test(path)) lk.innerHTML = noteHtml(path.replace(/\.v$/, ""));
    const bm = document.getElementById("bmcount"); if (bm && S.f) bm.textContent = `${usedMoments()} of ${5 * (Number(S.f.tix) || 1)}`;
    if (document.getElementById("qk-summary")) quickSummary();
  }
  function chipClick(b) {
    const path = b.dataset.ck, v = b.dataset.v;
    if (b.dataset.multi) { const a = (getP(path) || []).slice(), i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); setP(path, a); }
    else { setP(path, v); if (path === "bundle") applyBundle(v); }
    if (/^hs\.[a-z0-9]+\.(n|pt|pd|per\.\d+\.(pt|pd))$/.test(path)) S.f.hs[path.split(".")[1]].dirty = true;
    redraw(); if (document.getElementById("qk-summary")) quickSummary();
  }
  function bind() {
    const $ = (id) => document.getElementById(id);
    const all = (sel, fn) => $app.querySelectorAll(sel).forEach(fn);
    const noteAndDraw = (t) => { S.note = t; redraw(); };
    if ($("shield")) $("shield").onchange = () => { S.shield = $("shield").checked; ss.set("cbz-shield", S.shield ? "1" : "0"); S.nameCache = null; lastHtml = ""; if (!eid) return redraw(); if (role() === "cohost") return redraw(); refreshEng(); };
    if ($("nextnum")) $("nextnum").onclick = pressNext;
    if ($("goLogin")) $("goLogin").onclick = () => { const em = ($("lem") && $("lem").value || "").trim(); try { sessionStorage.setItem("cbz-next", location.pathname + location.search); if (em) sessionStorage.setItem("cbz-login-email", em); } catch {} location.href = "/#login"; }; // the website's login box does the rest (new account or 6-digit code) and brings the person back here
    if ($("lem")) $("lem").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("goLogin").click(); } };
    if ($("in")) $("in").onclick = () => { secret = $("sec").value.trim(); ss.set("cbz-org", secret); S.loginMsg = ""; bootstrap(); };
    const leaveGame = () => { eid = ""; S.cfg = null; S.info = null; S.f = null; S.fFor = ""; S.openInit = ""; S.note = ""; S.sum = null; S.store = null; S.history = null; S.team = null; S.hostN = 0; S.becomeErr = ""; history.replaceState(null, "", location.pathname + (BASE ? "?api=" + encodeURIComponent(BASE) : "")); };
    const takeKey = (key, mark) => { const me = { kind: isOrg() ? "organizer" : "host", token: secret }; ss.set("cbz-alt", JSON.stringify(me)); secret = key; ss.set("cbz-org", secret); S.kind = ""; leaveGame(); if (mark) S.note = mark; bootstrap(); };
    if ($("signout")) $("signout").onclick = () => { if (window.CTK) window.CTK.signOut(); else { ss.set("cbz-org", ""); ss.set("cbz-alt", ""); } location.href = "/zc.html" + (BASE ? "?api=" + encodeURIComponent(BASE) : ""); }; // signing in again is the same two e-mail ways: nothing to remember
    if ($("switchrole")) $("switchrole").onclick = () => { const a = altRole(); if (a) takeKey(a.token, a.kind === "host" ? "You are now in your Host view." : "You are now in your Organizer view."); };
    if ($("hostall")) $("hostall").onclick = () => { leaveGame(); bootstrap(); };
    if ($("hostswitchorg")) $("hostswitchorg").onclick = () => { const a = altRole(); if (a) takeKey(a.token, "You are now in your Organizer view."); };
    if ($("hostbecome")) $("hostbecome").onclick = async () => {
      if (!CBConsent.all($app, "K2")) { S.becomeErr = "Please press the button again to go on."; return redraw(); }
      try { const r = await call("POST", "/api/host/become-organizer", { consent: CBConsent.payload($app, "K2") }); S.becomeErr = ""; takeKey(r.token, "Your Organizer account is ready. Start your new game below."); }
      catch (e) { S.becomeErr = friendly(e); redraw(); }
    };
    if ($("back")) $("back").onclick = () => { eid = ""; S.cfg = null; S.info = null; S.f = null; S.fFor = ""; S.openInit = ""; S.note = ""; S.sum = null; history.replaceState(null, "", location.pathname + (BASE ? "?api=" + encodeURIComponent(BASE) : "")); refreshHome(); };
    if ($("mk")) $("mk").onclick = async () => { $("mk").disabled = true; try { await startNew(); } catch (e) { noteAndDraw(friendly(e)); } };
    if ($("mkdemo")) $("mkdemo").onclick = async () => { $("mkdemo").disabled = true; try { await startNew(true); } catch (e) { noteAndDraw(friendly(e)); } };
    if (NEWDEMO && !eid && secret && !S.autoDemo && $("mkdemo")) { S.autoDemo = true; $("mkdemo").click(); } // the website's "Free up to 10 people" link lands here signed in
    // moving around
    all("[data-open]", (b) => (b.onclick = () => openStep(Number(b.dataset.open))));
    all("[data-acct]", (b) => (b.onclick = () => { S.acctOpen = !(S.acctOpen === null ? !eid : S.acctOpen); redraw(); if (S.acctOpen) { go("acct"); if (!Array.isArray(S.keys)) loadAccount(); } }));
    all("[data-q]", (b) => (b.onclick = () => { const i = Number(b.dataset.q); S.q = S.q === i ? -1 : i; redraw(); }));
    all("[data-act]", (b) => (b.onclick = () => {
      const a = b.dataset.act; S.toast = "";
      if (a === "help") { S.q = S.q < 0 ? 0 : S.q; S.sheet = false; redraw(); return go("help"); }
      if (a === "top") { S.sheet = false; redraw(); return go("zc-top"); }
      if (a === "steps") { redraw(); return go("sec" + S.open); }
      if (a === "sheet") { S.sheet = !S.sheet; redraw(); }
    }));
    all("[data-save]", (b) => (b.onclick = () => saveStep(Number(b.dataset.save))));
    // the choices
    all("[data-ck]", (b) => (b.onclick = () => chipClick(b)));
    all("[data-bool]", (b) => (b.onclick = () => { setP(b.dataset.bool, !getP(b.dataset.bool)); if (/^hs\.[a-z0-9]+\.diff$/.test(b.dataset.bool)) { const h = S.f.hs[b.dataset.bool.split(".")[1]]; h.dirty = true; if (h.diff) perFill(h); } redraw(); if ($("qk-summary")) quickSummary(); }));
    all("[data-fi]", (el) => (el.oninput = () => onField(el)));
    all("[data-qkprize]", (el) => (el.oninput = () => { const h = S.f.hs[el.dataset.qkprize]; h.pt = el.value.trim() ? "other" : "later"; h.pd = el.value; quickSummary(); }));
    all("[data-hc]", (c) => (c.onchange = () => { const h = S.f.hs[c.dataset.hc]; h.on = c.checked; if (S.bad) delete S.bad.hs; if (c.checked) S.f.ph = c.dataset.hc; h.dirty = true; redraw(); if ($("qk-summary")) quickSummary(); }));
    all("[data-ph]", (b) => (b.onclick = () => { S.f.ph = b.dataset.ph; redraw(); }));
    all("[data-luckyadd]", (b) => (b.onclick = () => { S.f.lucky.push({ win: "3", style: "draw", pt: "phone", pd: "" }); redraw(); }));
    all("[data-luckydel]", (b) => (b.onclick = () => { S.f.lucky.splice(Number(b.dataset.luckydel), 1); redraw(); }));
    all("[data-test]", (btn) => (btn.onclick = () => {
      const [g, i] = btn.dataset.test.split("."), m = S.f[g][Number(i)], w = { op: "opening", mid: "break", cl: "closing" }[g];
      const h = new URLSearchParams({ w, k: SERVER_KIND[m.k] || "speech", t: (m.t || "").trim() || "Your message", u: (m.v || "").trim(), ...(m.s ? { s: m.s } : {}) });
      window.open("/preview.html#" + h.toString(), "_blank", "noopener");
    }));
    // publish and pay
    if ($("publishopen")) $("publishopen").onclick = () => { S.pubNote = ""; if (!blankOk()) { S.blankAsk = true; return redraw(); } S.pubOpen = true; redraw(); }; // blank prizes: this tap only asks
    if ($("pubanyway")) $("pubanyway").onclick = () => { S.blankOk = blankKey(); S.blankAsk = false; S.pubOpen = true; S.pubNote = ""; redraw(); };
    if ($("pubcancel")) $("pubcancel").onclick = () => { S.pubOpen = false; redraw(); };
    if ($("pubEmail")) $("pubEmail").oninput = (e) => { S.contact.email = e.target.value; };
    if ($("pubPhone")) $("pubPhone").oninput = (e) => { S.contact.phone = e.target.value; };
    if ($("pubgo")) $("pubgo").onclick = async () => {
      if (window.PhoneField && $("pubPhone")) S.contact.phone = PhoneField.value($("pubPhone")); // step 11: the number with its country code
      if (!blankOk()) { S.pubOpen = false; S.blankAsk = true; return redraw(); } // never publish silently with a blank prize
      if (!CBConsent.all($app, "K1")) { S.pubNote = "Please press the button again to go on."; return redraw(); }
      const consent = CBConsent.payload($app, "K1");
      $("pubgo").disabled = true;
      try { const pr = await call("POST", `/api/z/${eid}/publish`, { email: S.contact.email.trim(), phone: S.contact.phone, consent }); ss.set("cbz-email", S.contact.email.trim()); ss.set("cbz-phone", S.contact.phone); S.pubOpen = false; S.note = pr && pr.needsOrganizer ? "Not published. Only the Organizer publishes, with one tap. If you are a Help Desk helper, ask the Organizer from the Help Desk page." : "Published. Send the link in step 6 to your participants. Then pay in step 8 before the start time, or the game will not begin."; }
      catch (e) { ss.set("cbz-email", S.contact.email.trim()); ss.set("cbz-phone", S.contact.phone); S.pubNote = e.message + (e.needPack ? " (a pack for up to " + e.needPack + " participants)" : ""); }
      refreshEng();
    };
    // cancel the game
    if ($("cancelopen")) $("cancelopen").onclick = async () => {
      S.cancel = { stage: 1, preview: null, err: "" }; redraw();
      try { S.cancel.preview = await call("GET", `/api/z/${eid}/cancel-preview`); } catch (e) { S.cancel.err = e.status === 404 ? "Cancelling is not switched on yet. Please try again a little later." : friendly(e); }
      redraw();
    };
    if ($("movego")) $("movego").onclick = async () => {
      const v = (($("movedt") || {}).value || ""), ms = v ? new Date(v).getTime() : NaN;
      if (!(ms > Date.now())) { S.move = { err: "Please pick a new date and time in the future." }; return redraw(); }
      S.move = { busy: true }; redraw();
      try { await call("POST", `/api/z/${eid}/reopen`, { startRound: ZG.roundAt(ms) }); S.move = { done: true }; S.cancelDone = false; S.note = "Your game was moved to the new date."; }
      catch (e) { S.move = { err: friendly(e) }; }
      refreshEng();
    };
    if ($("cancelback")) $("cancelback").onclick = () => { S.cancel = { stage: 0 }; redraw(); };
    if ($("cancel1")) $("cancel1").onclick = () => { S.cancel.stage = 2; redraw(); };
    if ($("cancelresched")) $("cancelresched").onclick = () => { S.cancel = { stage: 0 }; openStep(1); };
    if ($("cancelprev")) $("cancelprev").onclick = () => { S.cancel.stage = 1; redraw(); };
    if ($("cancel2")) $("cancel2").onclick = () => { S.cancel.stage = 3; redraw(); };
    if ($("cancel3")) $("cancel3").onclick = async () => {
      S.cancel.busy = true; $("cancel3").disabled = true;
      try { const r = await call("POST", `/api/z/${eid}/cancel`, { confirmations: 3 }); S.cancelDone = true; S.cancel = { stage: 0, credit: r.credit || (S.cancel.preview && S.cancel.preview.credit) || null }; S.note = "The game was cancelled."; }
      catch (e) { S.cancel = { stage: 1, preview: null, err: e.status === 404 ? "Cancelling is not switched on yet. Please try again a little later." : friendly(e) }; }
      refreshEng();
    };
    // the team
    const person = async (kind) => {
      const val = (id) => (window.PhoneField && /phone$/.test(id) && $(id) ? PhoneField.value($(id)) : ($(id) || {}).value || "").trim(), name = val(kind + "label");
      S.tv = { [kind + "label"]: name, [kind + "phone"]: val(kind + "phone"), ...(kind === "host" ? { hostemail: val("hostemail") } : {}) }; // what was typed stays on the screen if something needs a correction
      let body;
      if (kind === "host") {
        const email = val("hostemail"), hp = val("hostphone");
        if (!name) { S.teamNote = "Please type the Host's name."; return redraw(); }
        if (!email && !hp) { S.teamNote = "Please type the Host's mobile number or e-mail."; return redraw(); }
        if (hp && hp.replace(/\D/g, "").length < (/^\s*(\+|00)/.test(hp) ? 8 : 10)) { S.teamNote = "Please check the Host's mobile number."; return redraw(); }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { S.teamNote = "Please check the Host's e-mail."; return redraw(); }
        body = { label: name, ...(eid ? { e: eid } : {}), ...(hp ? { mobile: hp } : {}), ...(email ? { email } : {}) }; S.lastHostWa = !email && hp ? cleanPhone(hp) : null;
      }
      else { const phone = val("cohostphone"); if (!name) { S.teamNote = "Please type the Co-host's name."; return redraw(); } if (phone.replace(/\D/g, "").length < (/^\s*(\+|00)/.test(phone) ? 8 : 10)) { S.teamNote = "Please type the Co-host's mobile number."; return redraw(); } body = { label: name, phone, eid, e: eid }; }
      const path = kind === "host" ? "/api/org/host" : "/api/org/cohost";
      try {
        const r = await call("POST", path, body);
        const key = r.hostKey || r.cohostKey || "", id = r.id || (key ? key.slice(0, 10) : ""), hash = kind === "host" ? "host" : "cohost";
        S.teamLinks[id] = key ? `${location.origin}/zc.html?e=${encodeURIComponent(eid)}#${hash}=${key}` : r.link || ""; if (kind === "host" && S.lastHostWa) S.teamWa[id] = { d: S.lastHostWa, name: name };
        S.teamNote = kind === "host" ? (S.lastHostWa ? "Host added. Send their link on WhatsApp, to that one person only." : "Host added. Their link was sent to their e-mail.") : "Co-host added. Send the link to that one person only."; S.tv = {}; await refreshTeam();
      } catch (e) { S.teamNote = friendly(e); redraw(); }
    };
    if ($("hostadd")) $("hostadd").onclick = () => person("host");
    if ($("cohostadd")) $("cohostadd").onclick = () => person("cohost");
    all("[data-cohl]", (b) => (b.onclick = async () => { try { await call("PATCH", `/api/z/${eid}/settings`, { coHostLimit: Number(b.dataset.cohl) }); S.teamNote = "Saved."; S.sum = Object.assign({}, S.sum, { coHostLimit: Number(b.dataset.cohl) }); } catch (e) { S.teamNote = friendly(e); } redraw(); }));
    all("[data-retire]", (b) => (b.onclick = async () => {
      if (!confirm("Remove this " + (b.dataset.kind === "host" ? "Host" : "Co-host") + "? Their link stops working at once.")) return;
      try { await call("POST", "/api/org/team/retire", { id: b.dataset.retire }); delete S.teamLinks[b.dataset.retire]; S.teamNote = "Removed. Their link has stopped."; await refreshTeam(); } catch (e) { S.teamNote = friendly(e); redraw(); }
    }));
    all("[data-newlink]", (b) => (b.onclick = async () => {
      try {
        const r = await call("POST", "/api/org/host/link", { id: b.dataset.newlink, ...(eid ? { e: eid } : {}) }), nid = r.id || b.dataset.newlink, key = r.hostKey || "";
        S.teamLinks[nid] = key ? `${location.origin}/zc.html?e=${encodeURIComponent(eid)}#host=${key}` : r.link || ""; // the old link has stopped
        const m = String(r.waLink || "").match(/wa\.me\/(\d{8,15})/); if (m) S.teamWa[nid] = { d: m[1], name: r.label || b.dataset.label || "" }; else delete S.teamWa[nid];
        S.teamNote = r.emailed ? "A new link is on its way to their e-mail. The old one has stopped." : "A new link is ready. The old one has stopped. Send it to that one person only.";
        await refreshTeam();
      } catch (e) { S.teamNote = e.code === "host-active" ? "This Host has already finished setup, so they sign in with their e-mail now. " + (e.message || "") : friendly(e); redraw(); }
    }));
    all("[data-copyteam]", (b) => (b.onclick = async () => { const ok = await copyText(S.teamLinks[b.dataset.copyteam] || ""); b.textContent = ok ? "Copied" : "Select and copy it"; }));
    // sharing and the guest list
    all("[data-mode]", (b) => (b.onclick = () => { S.mode = b.dataset.mode; redraw(); }));
    all("[data-cc]", (b) => (b.onclick = () => { CC.v = b.dataset.cc; ls.set("cbz-cc", CC.v); redraw(); }));
    if ($("copy")) $("copy").onclick = async () => { const ok = await copyText(role() === "cohost" ? cohInvite() : guestLink()); $("copy").textContent = ok ? "Copied" : "Select and copy it"; };
    if ($("copybig9")) $("copybig9").onclick = async () => { const ok = await copyText(bigLink()); $("copybig9").textContent = ok ? "Link copied" : "Press and hold the link to copy"; };
    if ($("copybig")) $("copybig").onclick = async () => { const ok = await copyText(bigLink()); $("copybig").textContent = ok ? "Copied" : "Select and copy it"; };
    if ($("logtoggle")) $("logtoggle").onclick = async () => { const P = S.pp; P.logOpen = !P.logOpen; if (P.logOpen) await loadInviteLog(); redraw(); };
    if ($("gadd")) $("gadd").onclick = () => { const n = $("gname").value.trim(), p = (window.PhoneField ? PhoneField.value($("gphone")) : $("gphone").value).trim(), e = ($("gemp") || {}).value || ""; addPeople(p || n || e.trim() ? [{ name: n, phone: p, empId: e }] : []); };
    if ($("gtemplate")) $("gtemplate").onclick = () => { const vm = vmode(), head = vm === "mobile" ? "Name,Mobile" : vm === "id" ? "Name,Mobile (optional)," + idLabel() : "Name,Mobile," + idLabel(), ex = vm === "mobile" ? ["Asha Rao,98765 43210", "Ravi Shah,98765 43211"] : vm === "id" ? ["Asha Rao,,E101", "Ravi Shah,98765 43211,E102"] : ["Asha Rao,98765 43210,E101", "Ravi Shah,98765 43211,E102"]; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF" + [head].concat(ex).join("\r\n") + "\r\n"], { type: "text/csv" })); a.download = "people-sheet.csv"; document.body.appendChild(a); a.click(); a.remove(); };
    if ($("gpdf")) $("gpdf").onchange = async () => { const f = $("gpdf").files && $("gpdf").files[0]; if (!f) return; S.pdfRows = null; S.pdfNote = "Reading your PDF…"; redraw(); try { const rows = parseList(await pdfText(f)); S.pdfRows = rows.filter((r) => r.phone || r.empId); S.pdfNote = S.pdfRows.length ? "" : "No names and numbers could be found in this PDF. Please save it from Excel (File, Save as, PDF), not as a photo or a scan."; } catch (e) { S.pdfNote = (e && e.message) || "This PDF could not be read. Please save it again from Excel, or paste the list instead."; } redraw(); };
    if ($("pdfno")) $("pdfno").onclick = () => { S.pdfRows = null; S.pdfNote = ""; redraw(); };
    if ($("pdfgo")) $("pdfgo").onclick = () => { const r = S.pdfRows || []; S.pdfRows = null; S.pdfNote = ""; addPeople(r); };
    if ($("rosterGo")) $("rosterGo").onclick = () => addPeople(parseList($("rosterTxt").value));
    if ($("gfile")) $("gfile").onchange = async () => { const f = $("gfile").files && $("gfile").files[0]; if (!f) return; let t = ""; try { t = await f.text(); } catch { S.pp.sum = "Could not read that file. Try pasting the list instead."; return redraw(); } addPeople(parseList(t)); };
    if ($("gcontacts")) $("gcontacts").onclick = async () => { try { const got = await navigator.contacts.select(["name", "tel"], { multiple: true }); addPeople((got || []).map((c) => ({ name: (c.name || [])[0] || "", phone: (c.tel || [])[0] || "" }))); } catch { S.pp.sum = "Could not open your contacts. Please type or paste instead."; redraw(); } };
    all("[data-fix]", (b) => (b.onclick = () => { const i = Number(b.dataset.fix), w = S.pp.wrong[i], v = ($("fixin" + i) || {}).value; if (!w) return; if (!cleanPhone(v)) { w.raw = v; S.pp.sum = "That number still looks wrong. Check the digits."; return redraw(); } S.pp.wrong.splice(i, 1); addPeople([{ name: w.name, phone: v }], true); }));
    all("[data-wa]", (a) => (a.onclick = () => { markSent(a.dataset.wa); setTimeout(redraw, 0); }));
    all("[data-resend]", (b) => (b.onclick = async () => {
      const id = b.dataset.resend, p = (S.pp.list || []).find((x) => String(x.id) === id);
      try { const r = await call("POST", `/api/z/${eid}/people/${encodeURIComponent(id)}/resend`, {}); if (p) { if (r.link) p.link = r.link; if (r.waLink) p.waLink = r.waLink; const h = waHref(p); if (h) { try { window.open(h, "_blank", "noopener,noreferrer"); } catch { /* the link is also in the row */ } } } markSent(id); S.pp.sum = "Sent again."; } catch (e) { S.pp.sum = friendly(e); }
      await loadPeople(); redraw();
    }));
    all("[data-rmask]", (b) => (b.onclick = () => { S.pp.confirm = b.dataset.rmask; redraw(); }));
    all("[data-rmno]", (b) => (b.onclick = () => { S.pp.confirm = ""; redraw(); }));
    all("[data-rm]", (b) => (b.onclick = async () => {
      try { await call("POST", `/api/z/${eid}/people/${encodeURIComponent(b.dataset.rm)}/remove`, { withTheirPeople: b.dataset.with === "1" }); S.pp.sum = "Removed."; } catch (e) { S.pp.sum = friendly(e); }
      S.pp.confirm = ""; await loadPeople(); redraw();
    }));
    all("[data-decide]", (b) => (b.onclick = async () => {
      const id = b.dataset.wid, d = b.dataset.decide, w = (S.pp.waiting || []).find((x) => String(x.id) === id);
      try { await call("POST", `/api/z/${eid}/waiting/${encodeURIComponent(id)}`, { decision: d }); if (w) S.pp.decided.unshift({ name: firstName(w.firstName || w.name), last4: last4Of(w), empId: w.empId || "", decision: d, by: "you", ms: Date.now() }); S.pp.sum = d === "admit" ? "Let in." : "Declined."; if (S.pp.logOpen) await loadInviteLog(); } catch (e) { S.pp.sum = friendly(e); }
      await loadPeople(); redraw();
    }));
    if ($("brandlogo")) $("brandlogo").onchange = async () => {
      const f = $("brandlogo").files && $("brandlogo").files[0]; if (!f) return;
      if (!/^image\/(png|jpeg|webp)$/.test(f.type || "")) { S.logoNote = "Please choose a PNG, JPEG or WebP picture."; return redraw(); }
      if (f.size > 5 * 1024 * 1024) { S.logoNote = "That picture is bigger than 5 MB. Please choose a smaller one."; return redraw(); }
      if (S.bad) delete S.bad.brand; try { S.f.brand.logo = await fitLogo(f); S.logoNote = ""; } catch (e) { S.logoNote = e && e.message === "small" ? "That picture is too small. It must be at least 64 x 64 pixels." : e && e.message === "thin" ? "That picture is too long and thin. It may be at most 4 times wider than tall." : "That picture could not be used. Try a smaller or simpler one."; }
      redraw();
    };
    if ($("logorm")) $("logorm").onclick = () => { if (S.bad) delete S.bad.brand; S.f.brand.logo = ""; S.logoNote = ""; redraw(); };
    if ($("admitall")) $("admitall").onclick = () => { S.pp.bulk = "admit"; redraw(); };
    if ($("declineall")) $("declineall").onclick = () => { S.pp.bulk = "decline"; redraw(); };
    if ($("bulkno")) $("bulkno").onclick = () => { S.pp.bulk = ""; redraw(); };
    if ($("bulkyes")) $("bulkyes").onclick = async () => {
      const d = S.pp.bulk; S.pp.bulk = ""; $("bulkyes").disabled = true; S.pp.still = "";
      try {
        const r = await call("POST", `/api/z/${eid}/waiting/all`, { decision: d }), n = Number(d === "admit" ? r.admitted : r.declined) || 0, st = Number(r.stillWaiting) || 0;
        S.pp.sum = d === "admit" ? `${n} ${n === 1 ? "person" : "people"} let in.` : `${n} declined.`;
        if (st) S.pp.still = r.message || `${st} still waiting: the game is full. Remove someone or ask for a bigger pack, then let them in.`;
      } catch (e) { S.pp.sum = friendly(e); }
      await loadPeople(); redraw();
    };
    if ($("shownot")) $("shownot").onclick = () => { S.pp.onlyNot = !S.pp.onlyNot; redraw(); };
    if ($("copycommon")) $("copycommon").onclick = async () => { const ok = await copyText(commonLink()); $("copycommon").textContent = ok ? "Copied" : "Select and copy it"; };
    if ($("dlgamelog")) $("dlgamelog").onclick = async () => {
      try {
        const r = await fetch(BASE + `/api/z/${eid}/gamelog?format=csv`, { headers: { "x-organizer": secret } });
        if (!r.ok) throw new Error("no log");
        const text = await r.text();
        if (text.split("\n").length < 3) { S.gameLogNote = "The game log is saved when the game has ended. Please look again after the game."; redraw(); return; }
        const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = eid + "-game-log.csv"; a.click();
      } catch { S.gameLogNote = "Could not get the game log just now. Please try again."; redraw(); }
    };
    if ($("dlpeople")) $("dlpeople").onclick = async () => {
      let text = ""; try { const r = await fetch(BASE + `/api/z/${eid}/people/export`, { headers: { "x-organizer": secret } }); if (!r.ok) throw new Error("no export"); text = await r.text(); } catch { text = localCsv(); }
      try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = eid + "-my-people.csv"; a.click(); } catch { /* the browser could not save it */ }
    };
    if ($("myph")) $("myph").oninput = () => { S.myPhone = $("myph").value; };
    const mineErr = (e) => { if (e.status === 400 && (e.code === "need-phone" || /mobile/i.test(e.message))) { S.pp.meNeed = true; S.pp.mineNote = "Type your own mobile number, then press the button again."; } else S.pp.mineNote = friendly(e); };
    const typedMine = () => { const t = $("myph") ? (window.PhoneField ? PhoneField.value($("myph")) : $("myph").value).trim() : ""; if (t) S.myPhone = t; return t; };
    if ($("playnow")) $("playnow").onclick = async () => {
      let w = null; try { w = window.open("", "_blank"); if (w) w.opener = null; } catch { /* the pop-up was blocked */ }
      S.pp.mineNote = "";
      try { const t = typedMine(); if (t && !cleanPhone(t)) throw Object.assign(new Error("That number looks wrong. Please check it."), { status: 0 }); const me = await ensureMe(t); if (w) w.location.href = me.link; else window.open(me.link, "_blank", "noopener"); }
      catch (e) { if (w) { try { w.close(); } catch { /* fine */ } } mineErr(e); }
      redraw();
    };
    if ($("sendmine")) $("sendmine").onclick = async () => {
      S.pp.mineNote = "";
      try { const t = typedMine(); if (t && !cleanPhone(t)) throw Object.assign(new Error("That number looks wrong. Please check it."), { status: 0 }); const me = await ensureMe(t); if (me && me.waLink) { try { window.open(me.waLink, "_blank", "noopener,noreferrer"); } catch { /* blocked */ } S.pp.mineNote = "Your play link is on its way to your WhatsApp."; } else { S.pp.meNeed = true; S.pp.mineNote = "Type your own mobile number, then press the button again."; } }
      catch (e) { mineErr(e); }
      redraw();
    };
    if ($("pdsee")) $("pdsee").onclick = async () => { try { const r = await call("POST", `/api/z/${eid}/person`, whoBody($("pdph").value)); S.note = `Card ${r.seat}${r.name ? ", " + r.name : ""}${r.role ? ", " + r.role : ""}. Only their name and number are held.`; } catch (e) { S.note = e.message; } refreshEng(); };
    if ($("pddel")) $("pddel").onclick = async () => { if (!confirm("Delete this participant's name and number now? This cannot be undone.")) return; try { await call("POST", `/api/z/${eid}/forget`, { phone: $("pdph").value }); S.note = "Done. Their data is deleted."; } catch (e) { S.note = e.message; } refreshEng(); };
    if ($("unbind")) $("unbind").onclick = async () => { try { await call("POST", `/api/z/${eid}/unbind`, moveBody($("ubph").value)); S.note = "Done. The next phone they join with keeps their card."; } catch (e) { S.note = e.message; } refreshEng(); };
    // game day
    all("[data-chip]", (b) => (b.onclick = () => { const t = $("annText"); if (t) { t.value = b.dataset.chip; t.focus(); } }));
    if ($("annSend")) $("annSend").onclick = async () => {
      const t = ($("annText").value || "").trim(); if (!t) { S.annNote = "Write a message first."; return redraw(); }
      try { await call("POST", `/api/z/${eid}/announce`, { text: t }); S.annNote = "Sent. Phones show and speak it within about a minute."; } catch (e) { S.annNote = e.message; }
      refreshEng();
    };
    if ($("annClear")) $("annClear").onclick = async () => { try { await call("POST", `/api/z/${eid}/announce`, { text: "" }); S.annNote = "Message cleared."; } catch (e) { S.annNote = e.message; } refreshEng(); };
    if ($("hostok")) $("hostok").onclick = async () => { try { const r = await TBControl.hostApprove(eid, { token: secret, base: BASE, prefix: "/api/z" }, S.hostWait); S.ctlNote = r.ok ? "Host key approved." : r.reason; if (r.ok) S.hostWait = null; } catch (e) { S.ctlNote = e.message; } refreshEng(); };
    all("[data-rx]", (b) => (b.onclick = async () => { try { await call("POST", `/api/z/${eid}/rxmode`, { mode: b.dataset.rx }); S.rxMode = b.dataset.rx; S.ctlNote = "Saved. Phones follow within about a minute."; } catch (e) { S.ctlNote = e.message; } refreshEng(); }));
    all("[data-ctl]", (b) => (b.onclick = async () => {
      const action = b.dataset.ctl;
      if (action === "stop" && !confirm("End this game for everyone? This cannot be undone.")) return;
      try { const au = { token: secret, base: BASE, prefix: "/api/z" }; const hostSigns = hostKeyOn() && role() === "host" && !(await TBControl.holdsMain(eid, S.cf && S.cf.pubKey)); /* a Host whose browser holds the main key keeps every button */ if (hostSigns && action === "stop") throw new Error("Only the Organizer can end the game."); const r = hostSigns ? await TBControl.hostPublish(eid, au, action, action === "pause" ? { pauseForRounds: 600 } : {}) : await TBControl.publish(eid, au, action, action === "pause" ? { pauseForRounds: 600 } : {}); S.ctlNote = r.status === 200 ? action[0].toUpperCase() + action.slice(1) + " sent. Phones follow within about 40 seconds." : (r.data && r.data.error) || "Not accepted."; } catch (e) { S.ctlNote = e.message; }
      refreshEng();
    }));
    all("[data-given]", (c) => (c.onchange = async () => {
      const p = (S.prizes || [])[Number(c.dataset.given)]; if (!p) return;
      try { await call("POST", `/api/z/${eid}/prizegiven`, { round: p.round, pattern: p.pattern, ordinal: p.ordinal, seat: p.seat, given: c.checked }); S.note = c.checked ? "Marked as given." : "Tick removed."; } catch (e) { S.note = e.message; }
      refreshEng();
    }));
    if ($("csv")) $("csv").onclick = async () => {
      await namesFor([...new Set(S.settledPreview.flatMap((x) => x.pids))]); const nm = S.nameCache;
      const rows = [["Reward", "Call number", "Participant"]];
      for (const s of S.settledPreview) if (!s.checking) for (const p of s.pids) rows.push([lineLabel(s), s.idx + 1, nm.get(p) || p]);
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(",")).join("\n")], { type: "text/csv" })); a.download = eid + "-rewards.csv"; a.click();
    };
    all("[data-mkrole]", (b) => (b.onclick = () => { S.mkrole = b.dataset.mkrole; redraw(); }));
    if ($("mark")) $("mark").onclick = async () => { try { await call("POST", `/api/z/${eid}/mark`, { phone: $("mkph").value, role: S.mkrole }); S.note = "Marked."; } catch (e) { S.note = e.message; } refreshEng(); };
    // after the game
    if ($("rptnew")) $("rptnew").onclick = async () => { if (!confirm("Make a new report link? The old link, including the one in your e-mail, stops working at once.")) return; try { const r = await call("POST", `/api/z/${eid}/reportlink`, {}); if (r.url) window.open(r.url, "_blank", "noopener"); S.note = "New report link made. The old one has stopped."; } catch (e) { S.note = e.message; } refreshEng(); };
    if ($("rptopen")) $("rptopen").onclick = async () => { try { const r = await call("GET", `/api/z/${eid}/reportlink`); if (r.url) window.open(r.url, "_blank", "noopener"); else S.note = "The report is not ready yet."; } catch (e) { S.note = e.message; } redraw(); };
    if ($("erase")) $("erase").onclick = async () => { if (!confirm("Delete every participant's name and mobile number now? This cannot be undone. The winners record stays.")) return; try { const r = await call("POST", `/api/z/${eid}/erase`, {}); S.note = r.erased + " participants deleted."; } catch (e) { S.note = e.message; } refreshEng(); };
    const startCall = async (path, body, ok) => { try { const r = await call("POST", `/api/z/${eid}/${path}`, body); if (r.ok) S.note = ok; } catch (e) { S.note = e.message; } return refreshEng(); };
    if ($("startgame")) $("startgame").onclick = () => { if (!confirm("Start the game now? The first number comes in about two minutes.")) return; return startCall("startgame", {}, "Started. The first number comes in about two minutes."); };
    if ($("startmanual")) $("startmanual").onclick = () => startCall("startmode", { startMode: "manual" }, "Saved. Press Start at the time.");
    if ($("startauto")) $("startauto").onclick = () => startCall("startmode", { startMode: "auto" }, "Saved. The game starts by itself at the time.");
    if ($("reqok")) $("reqok").onclick = async () => {
      const r = S.reqs[0];
      if (r.action === "erase") { // your confirmation is what deletes, not the AI's request
        if (!confirm("Delete every participant's name and mobile number now? This cannot be undone. The winners record stays.")) return;
        try { const x = await call("POST", `/api/z/${eid}/erase`, {}); S.note = x.erased + " participants deleted."; await call("POST", `/api/z/${eid}/control/request/clear`, {}); } catch (e) { S.note = e.message; }
        return refreshEng();
      }
      try { const x = await TBControl.publish(eid, { token: secret, base: BASE, prefix: "/api/z" }, r.action, r.action === "pause" ? { pauseForRounds: 600 } : {}); S.ctlNote = x.status === 200 ? r.action + " sent." : (x.data && x.data.error) || "Not accepted."; await call("POST", `/api/z/${eid}/control/request/clear`, {}); } catch (e) { S.ctlNote = e.message; }
      refreshEng();
    };
    if ($("reqno")) $("reqno").onclick = async () => { try { await call("POST", `/api/z/${eid}/control/request/clear`, {}); } catch {} refreshEng(); };
    // history and the account
    all("[data-hist]", (b) => (b.onclick = () => { S.showHist = !S.showHist; redraw(); }));
    all("[data-clonebtn]", (b) => (b.onclick = async () => { if (b.dataset.people === undefined && !S.pp.list && !(S.people || []).length) { try { await loadPeople(); } catch { /* the panel then asks the old way */ } } const from = b.dataset.from || eid; S.clone = { from, hasPeople: b.dataset.people !== undefined ? b.dataset.people === "1" : hasOldPeople(), withPeople: false, err: "" }; redraw(); go("clonepanel"); }));
    if ($("cloneno")) $("cloneno").onclick = () => { S.clone = null; redraw(); };
    if ($("clonego")) $("clonego").onclick = async () => {
      const K = S.clone; K.busy = true; K.err = ""; redraw();
      try {
        const r = await call("POST", `/api/z/${K.from}/clone`, {});
        eid = r.id; S.newLinks = r.cohostLinks && r.cohostLinks.length ? { eid: r.id, list: r.cohostLinks } : null; history.replaceState(null, "", "?e=" + encodeURIComponent(r.id) + (BASE ? "&api=" + encodeURIComponent(BASE) : ""));
        S.store = null; S.f = null; S.fFor = ""; S.openInit = ""; S.cfg = null; S.info = null; S.sum = null; S.life = null; S.people = []; S.pp.list = null; S.pp.sentFor = ""; S.cancel = null; S.cancelDone = false; S.screen = "eng";
        S.clone = null; S.cloneNew = r.id; S.cloneDated = ""; S.note = "Your new game is ready to check. Pick the date and time, then publish." + (r.teamNote ? " " + r.teamNote : "");
        refreshTeam(); refreshEng();
      } catch (e) { K.busy = false; K.err = e.status === 404 ? "This is not switched on yet. Please try again a little later." : friendly(e); redraw(); }
    };
    all("[data-open-game]", (b) => (b.onclick = () => { eid = b.dataset.openGame; S.store = null; S.f = null; S.fFor = ""; S.openInit = ""; S.cfg = null; S.info = null; refreshTeam(); refreshEng(); }));
    all("[data-reuse]", (b) => (b.onclick = async () => {
      try { // a new game that starts with the earlier roster already on it
        const now = await latestRound(); const id = randId();
        const old = S.history.engagements.find((e) => e.id === b.dataset.reuse);
        await call("POST", "/api/z", { id, startRound: now + 20 * 20, callSeconds: 12, cap: Math.max(old.participants + 50, 500) });
        const r = await call("POST", `/api/z/${id}/reuse`, { from: b.dataset.reuse });
        await TBControl.ensureKey(id, { token: secret, base: BASE, prefix: "/api/z" });
        eid = id; history.replaceState(null, "", "?e=" + id); S.store = null; S.f = null; S.fFor = ""; S.openInit = ""; S.cfg = null; S.info = null; S.screen = "eng";
        S.note = `Created with ${r.copied} participants from the earlier game. It starts in 20 minutes; participants use the new link.`; refreshEng();
      } catch (e) { noteAndDraw(e.message); }
    }));
    all("[data-retirekey]", (b) => (b.onclick = async () => { if (!confirm("Retire this key? It will stop working at once.")) return; try { await call("POST", "/api/org/keys/revoke", { id: b.dataset.retirekey }); S.note = "Key retired."; } catch (e) { S.note = e.message; } eid ? loadAccount() : refreshHome(); }));
    if ($("aiaudit")) $("aiaudit").onclick = async () => { try { S.aiTrail = (await call("GET", "/api/org/ai/audit")).trail || []; } catch (e) { S.note = e.message; } redraw(); };
    if ($("closeacct")) $("closeacct").onclick = async () => {
      if (!confirm("Close your account? Your account and all your games are deleted now. This cannot be undone.")) return;
      try { await call("POST", "/api/org/close", { confirm: true }); try { sessionStorage.clear(); } catch {} location.href = "/"; } catch (e) { noteAndDraw(e.message); }
    };
    const newLink = async (path, ask) => {
      if (ask && !confirm(ask)) return;
      try { const r = await call("POST", path, {}); S.aiMsg = r.aiMessage; ss.set("cbz-aimsg", r.aiMessage); S.note = r.mailed ? "Your new AI work link is ready. The old links have stopped. A fresh 24-hour link is on its way to your e-mail." : "Your new AI work link is ready and the old one has stopped. Copy it from the box in your account (there is no e-mail address on file to send it to)."; } catch (e) { S.note = e.message; }
      S.acctOpen = true; redraw();
    };
    if ($("aimake")) $("aimake").onclick = () => newLink("/api/org/ai/replace");
    if ($("aistripmake")) $("aistripmake").onclick = () => newLink("/api/org/ai/replace");
    if ($("aifresh")) $("aifresh").onclick = async () => { try { const r = await call("POST", "/api/org/ai/fresh", {}); S.note = r.mailed ? "A fresh 24-hour AI link is on its way to your e-mail. Never forward that e-mail." : "There is no e-mail address to send it to. Use the link in the box in your account."; } catch (e) { S.note = e.message; } redraw(); };
    if ($("aireplace")) $("aireplace").onclick = () => newLink("/api/org/ai/replace", "Replace your AI work link? The old link stops working at once, even if an AI is using it right now.");
    if (S.aiMsg) wireAiOptions(document, S.aiMsg);
    if ($("aicopy")) $("aicopy").onclick = async () => { if (await copyText(S.aiMsg)) $("aicopy").textContent = "Copied. Now paste it into your AI chat"; };
    if ($("aistripcopy")) $("aistripcopy").onclick = async () => { if (await copyText(S.aiMsg)) $("aistripcopy").textContent = "Copied. Paste it into your AI chat"; };
    if ($("airevoke")) $("airevoke").onclick = async () => { try { await call("POST", "/api/org/ai/revoke", {}); S.aiMsg = ""; ss.set("cbz-aimsg", ""); S.note = "Your AI work link has been stopped."; } catch (e) { S.note = e.message; } redraw(); };
    if ($("qk-save")) { $("qk-save").onclick = quickSave; quickSummary(); }
    if ($("qk-soon")) $("qk-soon").onclick = () => { // B31: a game that starts soon needs no workaround: today's date and the time 20 minutes from now (rounded up to the next 5 minutes, as the time picker steps)
      const t = new Date(istNow().getTime() + 20 * 60000); t.setUTCMinutes(Math.ceil(t.getUTCMinutes() / 5) * 5, 0, 0);
      S.f.dayo = istDateStr(t); S.f.timeo = pad2(t.getUTCHours()) + ":" + pad2(t.getUTCMinutes());
      if ($("qk-date")) $("qk-date").value = S.f.dayo; if ($("qk-time")) $("qk-time").value = S.f.timeo; quickSummary();
    };
    if ($("setupsend")) $("setupsend").onclick = () => { const v = $("setupemail").value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { S.setupMsg = "Please type your e-mail."; return redraw(); } if (!CBConsent.all($app, "K5")) { S.setupMsg = "Please press the button again to go on."; return redraw(); } setupStep("/api/host/setup/email", { email: v, consent: CBConsent.payload($app, "K5") }, true); };
    if ($("roleacceptgo")) $("roleacceptgo").onclick = async () => {
      if (!CBConsent.all($app, "K5")) { S.roleErr = "Please press the button again to go on."; return redraw(); }
      try { await call("POST", "/api/org/role/accept", { consent: CBConsent.payload($app, "K5") }); S.roleErr = ""; await refreshCohost(); } catch (e) { S.roleErr = friendly(e); redraw(); }
    };
    for (const fid of ["setupemail", "setupcode", "setupmobile"]) { const el = $(fid); if (el) el.oninput = () => { (S.sv = S.sv || {})[fid] = el.value; }; } // what a Host has typed survives any redraw of the page
    if ($("setupverify")) $("setupverify").onclick = () => { const v = $("setupcode").value.trim(); if (!/^\d{6}$/.test(v)) { S.setupMsg = "The code has 6 digits."; return redraw(); } setupStep("/api/host/setup/email/verify", { code: v }); };
    if ($("setupmobilego")) $("setupmobilego").onclick = () => { const v = (window.PhoneField ? PhoneField.value($("setupmobile")) : $("setupmobile").value).trim(); if (!cleanPhone(v)) { S.setupMsg = "Please check your mobile number."; return redraw(); } setupStep("/api/host/setup/mobile", { mobile: v }); };
    if ($("gbtn")) mountGoogle(secret ? "host" : "signin");
  }

  // TEST mode (owner-controlled, see docs/TEST_AND_LIVE_MODE.md): a calm notice in the organizer console ONLY. Public pages, participant phones and e-mails never carry it.
  (async () => { try { const m = await (await fetch(BASE + "/api/mode", { cache: "no-store" })).json(); if (m && m.mode === "TEST" && !document.getElementById("testmode")) { const b = document.createElement("div"); b.id = "testmode"; b.className = "ztest"; b.setAttribute("role", "status"); b.textContent = "TEST MODE: nothing here is real. No one outside the owner’s test list is e-mailed, and nothing is charged."; const app = document.getElementById("app"); app.parentNode.insertBefore(b, app); } } catch (e) { /* no banner when the mode cannot be read */ } })();
  let inited = false;
  async function bootstrap() {
    inited = true;
    if (secret) { try { const w = await call("GET", "/api/whoami"); S.kind = w.kind || ""; if (typeof w.email === "string" && w.email.includes("@") && !S.contact.email) S.contact.email = w.email; } catch { /* an old or wrong key is handled by the screens below */ } if (!isOrg()) S.shield = false; } // only the Organizer has the AI helper switch. 1.9.0 (OD-6, owner option A, 23 Dec 2026): the e-mail at Publish starts with the sign-in's own e-mail (a console sign-in brings no e-mail of its own here); the mobile number stays typed
    loadPacks(); loadAuthConfig(); loadPayMode();
    if (!secret) return redraw();
    const r = role();
    if (r === "host") { try { S.setup = await call("GET", "/api/host/setup"); } catch { S.setup = null; } if (S.setup && S.setup.ready === false) return redraw(); } // an older server has no Finish setup: the Host goes straight in
    if (r === "partner") return redraw();
    if (r === "cohost") { if (eid) return refreshCohost(); return redraw(); }
    if (r === "host" && !eid) { try { S.history = await call("GET", "/api/history"); } catch { S.history = null; } const gs = (S.history && S.history.engagements) || []; if (gs.length === 1) { eid = gs[0].id; refreshTeam(); return refreshEng(); } return redraw(); } // a Host with one game goes straight in; with several they pick
    refreshTeam();
    if (eid && isOrg()) { await redeemPass(); } // a demo link opened while the person is taken straight back into a game must still be used (found with a real prospect in Corporate Tambola 1.3.5)
    if (eid) refreshEng();
    else if (QUICK) { S.screen = "quick"; S.f = quickDefault(); await loadPacks(); redraw(); }
    else refreshHome();
  }
  if (bc) bc.onmessage = async (e) => { // another tab offers its key: use it only if it really works (an old or foreign key is ignored)
    if (consoleTab()) return;
    const d = e.data || {};
    if (d.ask && secret && (S.kind === "" || S.kind === "master" || S.kind === "ai")) bc.postMessage({ key: secret });
    else if (d.key && !secret && !inited) { try { const r = await fetch(BASE + "/api/whoami", { headers: { "x-organizer": String(d.key) } }); if (r.ok && !secret && !inited) { secret = String(d.key); ss.set("cbz-org", secret); bootstrap(); } } catch { /* offline: ignore */ } }
  };
  (async () => { if (!secret && bc && !consoleTab()) { bc.postMessage({ ask: true }); await new Promise((r) => setTimeout(r, 350)); } if (!inited) bootstrap(); })();
  setInterval(() => { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; /* never wipe what the organizer is typing */ if (window.OrgState && window.OrgState.holdRedraw()) return; /* step 12: never redraw under a press */ if (!secret || document.hidden) return; if (role() === "host" && S.setup && S.setup.ready === false) return; if (eid) refreshEng(); else if (QUICK || S.screen === "quick") return; else if (isOrg()) refreshHome(); }, 5000);
  window.__zc = S;
})();
