/* Project: corporate-bingo (Corporate Bingo). Version 1.9.0. Change: owner UX decisions OD-1, OD-3, OD-4 and OD-6 (option A, 23 Dec 2026). Date: 23 Dec 2026.
   Purpose: four things for the new organizer screens (?flow=new), added from this Bingo-owned file so the shared pack file (pack/zc-flow.js) is not edited:
   - OD-1 Quick start (owner rule G1): the first screen of a new game asks three things only (cards for each participant, the prize budget, how many participants).
     The system then fills every step and opens "Check and publish", where each step can still be opened and changed. "Step by step" keeps today's five steps (rule G2).
   - OD-3: a new game starts with a day three days ahead at 4 pm, in this device's time zone. The organizer changes it if needed.
   - OD-4: step 3 gets the prize planner of Corporate Housie: type a budget, choose how many prizes, and the system splits the budget across Bingo's own prizes.
     "Manual" keeps today's tick list. The plan is saved as the same reward lines the tick list saves ("Gift voucher (worth up to ₹1,500)"), so older games load as before.
   - OD-6: the e-mail box at Publish starts with the e-mail of the sign-in (GET /api/whoami, the Organizer's own address). The mobile number stays typed.
   Loaded after pack/zc-flow.js on /zc.html. The pure rules are on window.ZBQUICK (tested in apps/web/test/ux-od-1-9-0.test.ts). */
(function () {
  "use strict";
  /* ---- pure rules ---- */
  // Which prizes the planner gives for each count, easiest first, and each prize's share of the budget in percent (every split adds up to exactly 100).
  // The harder the pattern (more squares to mark), the bigger its share; Blackout (every square) always gets the biggest. Each prize is won once, so the plan maps 1:1 onto the tick list.
  var SPLITS = {
    3: [["line", 20], ["corners", 20], ["blackout", 60]],
    4: [["line", 15], ["corners", 15], ["x", 20], ["blackout", 50]],
    6: [["line", 10], ["corners", 10], ["x", 13], ["plus", 13], ["frame", 19], ["blackout", 35]],
    8: [["line", 7], ["corners", 7], ["stamp", 7], ["x", 10], ["plus", 10], ["twolines", 12], ["frame", 15], ["blackout", 32]],
  };
  var COUNTS = [3, 4, 6, 8], DEFAULT_COUNT = 4; // 4 is the same set the tick list already starts with (Line, Four Corners, X, Blackout)
  var USUAL_TIME = "16:00", DAYS_AHEAD = 3; // OD-3: three days ahead, at 4 pm (the old screens also start a new game at 4 pm)
  // The currencies of the pack's own prize list (pack/zc-flow.js CURRENCIES); US$ is shown for USD (owner rule 5 Dec), never "USD".
  var CUR = [["INR", "₹", "en-IN"], ["USD", "$", "en-US"], ["EUR", "€", "en-US"], ["GBP", "£", "en-GB"], ["AED", "AED ", "en-US"], ["SGD", "S$", "en-US"]];
  var curOf = function (c) { return CUR.filter(function (x) { return x[0] === c; })[0] || CUR[0]; };
  var curLabel = function (c) { return c[0] === "USD" ? "US$" : c[1].trim() + " " + c[0]; };
  var money = function (amount, c) { var x = curOf(c); return x[1] + Number(amount).toLocaleString(x[2]); };
  /** A typed amount as a whole number: "" is 0; commas, spaces and a currency sign are allowed; anything else (a minus sign, letters) is NaN, so it blocks instead of being read as another number. */
  function num(v) { var t = String(v == null ? "" : v).replace(/[,\s₹$€£]/g, ""); if (!t) return 0; return /^\d+(\.\d+)?$/.test(t) ? Math.floor(Number(t)) : NaN; }
  /** The planner: the prizes of one split with the amount of each (whole units; what is left after rounding down goes to the biggest prize, so the amounts add up to the budget). */
  function plan(budget, count) {
    var s = SPLITS[count] || SPLITS[DEFAULT_COUNT], b = Math.max(0, Math.floor(Number(budget) || 0));
    var rows = s.map(function (p) { return { id: p[0], pct: p[1], amount: Math.floor(b * p[1] / 100) }; });
    var used = rows.reduce(function (a, r) { return a + r.amount; }, 0), big = rows.reduce(function (m, r) { return r.pct > m.pct ? r : m; }, rows[0]);
    big.amount += b - used;
    return rows;
  }
  /** "Too small" when any prize of the plan would be less than 1 (the same rule as the Housie planner). */
  var tooSmall = function (budget, count) { return plan(budget, count).some(function (r) { return !(r.amount >= 1); }); };
  /** This device's time zone (Asia/Calcutta is the older name of Asia/Kolkata). */
  function deviceZone() { var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { z = ""; } return z === "Asia/Calcutta" ? "Asia/Kolkata" : z; }
  /** The calendar day a clock in `zone` shows at `ms`, as YYYY-MM-DD. */
  function dayIn(ms, zone) {
    var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }
  /** OD-3: the day and time a new game starts with: three days ahead at 4 pm, in the device's zone. A zone the step 1 list does not name goes in "Other" with its own name. */
  function usualStart(now, zone, listed) {
    var ok = false; try { new Intl.DateTimeFormat("en", { timeZone: zone }); ok = !!zone; } catch (e) { ok = false; }
    var z = ok ? zone : "America/New_York", inList = (listed || []).indexOf(z) >= 0;
    return { date: dayIn(now + DAYS_AHEAD * 86400000, z), time: USUAL_TIME, zone: inList ? z : "other", zoneOther: inList ? "" : z, tz: z };
  }
  /** The currency the budget starts in: the host's own choice (cb-cur), else the pick by IP (cb-ipcur), else rupees (the same rule as the pack's size list). */
  function startCurrency() {
    try { var c = localStorage.getItem("cb-cur"); if (c === "INR" || c === "USD") return c; } catch (e) { /* no storage: the next rule */ }
    try { var m = /(?:^|;\s*)cb-ipcur=(INR|USD)(?:;|$)/.exec(document.cookie || ""); if (m) return m[1]; } catch (e) { /* no cookie */ }
    return "INR";
  }
  var FOOT = "A note on prizes. The amounts shown here are only a guide. Please change them, or the prizes themselves, in whatever way suits you best. Whether a prize is a voucher or a gift is entirely your choice, and you give it in your own way and time. Corporate Bingo only helps you plan and keep a record. Corporate Bingo has no part in the prizes themselves.";
  var BLANK = "Enter your budget, or choose Manual to set your prizes yourself.";
  var QUICK_BLANK = "Please type your total budget for the prizes, for example 10000.";
  var SMALL = function (n) { return "Your budget is too small for " + n + " prizes. Choose fewer prizes or a bigger budget."; };
  var pure = { SPLITS: SPLITS, COUNTS: COUNTS, DEFAULT_COUNT: DEFAULT_COUNT, USUAL_TIME: USUAL_TIME, DAYS_AHEAD: DAYS_AHEAD, CUR: CUR, curLabel: curLabel, money: money, num: num, plan: plan, tooSmall: tooSmall, usualStart: usualStart, dayIn: dayIn, FOOT: FOOT, BLANK: BLANK, QUICK_BLANK: QUICK_BLANK };
  if (typeof window === "undefined") { if (typeof module !== "undefined") module.exports = pure; return; }
  window.ZBQUICK = pure;
  var Z = window.ZFLOW;
  if (!Z || !Z.state || !Z.registry || typeof document === "undefined") return; // the new screens are not open (the pack draws only with ?flow=new)

  /* ---- shared state ---- */
  var el = Z.el, st = Z.state, form = Z.form, who = Z.who, prizes = Z.prizes, G = window.ZFLOW_GAME || {};
  var TICKETS = Array.isArray(G.tickets) && G.tickets.length ? G.tickets : [1];
  var P = { mode: "auto", budget: "", count: DEFAULT_COUNT, cur: startCurrency(), gifts: {}, others: {} }; // the planner (step 3 and the Quick start share it)
  var Q = { mode: "quick", tix: TICKETS[0], email: "" }; // the Quick start: "quick" or "steps"
  pure.P = P; pure.Q = Q;
  var houses = function () { return Z.housesOf(window.ZG); };
  var houseLabel = function (id) { var h = houses().filter(function (x) { return x.id === id; })[0]; return h ? h.label : id; };
  var planRows = function () { var have = houses().map(function (h) { return h.id; }); return plan(num(P.budget), P.count).filter(function (r) { return have.indexOf(r.id) >= 0; }); };
  /** The plan, written into the pack's own prize choices (the tick list, the Check and publish read-back and the preview all read these). */
  function applyPlan() {
    if (!prizes.sel) prizes.sel = Z.defaultPrizes(houses());
    var rows = planRows(), ids = rows.map(function (r) { return r.id; });
    Object.keys(prizes.sel).forEach(function (k) { if (ids.indexOf(k) < 0) prizes.sel[k].on = false; });
    rows.forEach(function (r) {
      var h = prizes.sel[r.id] || (prizes.sel[r.id] = { on: false, n: 1, gift: Z.GIFTS[0], other: "", worth: "" });
      h.on = true; h.n = 1; h.gift = P.gifts[r.id] || Z.GIFTS[0]; h.other = P.others[r.id] || ""; h.worth = String(r.amount);
    });
    prizes.cur = P.cur;
  }
  /** The reward lines the game saves for the plan: exactly what the tick list would save for the same choices. */
  var planRewards = function () { applyPlan(); return Z.buildRewards(prizes.sel, prizes.bumper, prizes.tix, prizes.cur); };
  /** What is wrong with the planner's answers (empty = fine). */
  function planProblem(quick) {
    var raw = String(P.budget == null ? "" : P.budget);
    if (!/^[\d,.\s]*$/.test(raw) || !(num(raw) > 0)) return quick ? QUICK_BLANK : BLANK; // a minus sign or any letter blocks too
    if (tooSmall(num(raw), P.count)) return SMALL(planRows().length);
    for (var i = 0, rows = planRows(); i < rows.length; i++) if (P.gifts[rows[i].id] === "Other" && !String(P.others[rows[i].id] || "").trim()) return "Please write the prize for " + houseLabel(rows[i].id) + ".";
    return "";
  }
  var curSelect = function (id, redraw) {
    var s = el("select", { id: id, "aria-label": "Currency", onchange: function (e) { P.cur = e.target.value; redraw(); } });
    CUR.forEach(function (c) { s.append(el("option", P.cur === c[0] ? { value: c[0], selected: "" } : { value: c[0] }, curLabel(c))); });
    return s;
  };
  var budgetBox = function (id) { return el("input", { type: "text", inputmode: "numeric", id: id, value: P.budget, "aria-required": "true", oninput: function (e) { P.budget = e.target.value; } }); };

  /* ---- OD-4: step 3, the prize planner (Auto) or today's tick list (Manual) ---- */
  var ORIG3 = Z.registry[3];
  Z.registry[3] = function (box, ctx) {
    var msg = el("p", { class: "zf-msg", role: "status", id: "zb-msg3" });
    var cards = el("div", { class: "zf-cards", role: "radiogroup", "aria-label": "How to plan the prizes" });
    var card = function (id, title, tags, line) {
      return el("button", { type: "button", role: "radio", class: "zf-card" + (P.mode === id ? " on" : ""), "aria-checked": String(P.mode === id), "data-pmode": id, onclick: function () {
        if (P.mode === id) return;
        if (id === "manual" && !planProblem(false)) applyPlan(); // Manual starts from the plan, so nothing typed is lost
        P.mode = id; ctx.redraw();
      } }, el("b", { text: title }), tags ? el("small", { text: " " + tags }) : null, el("span", { text: line }));
    };
    cards.append(card("auto", "Auto: plan the prizes from budget", "(Popular) (Recommended)", "The software splits your budget across the prizes for you."), card("manual", "Manual: you set each prize yourself", "", "You tick each prize and choose what it is."));
    box.append(cards);
    if (P.mode === "manual") { ORIG3(box, ctx); box.append(el("p", { class: "zf-small", id: "zb-foot", text: FOOT })); return; }
    box.append(el("label", { for: "zb-budget", text: "Your total budget for this game's prizes is" }), curSelect("zb-cur", ctx.redraw), " ", budgetBox("zb-budget"));
    var bb = box.querySelector("#zb-budget"); if (bb) bb.addEventListener("change", function () { ctx.redraw(); });
    box.append(el("p", { class: "zf-small", text: "The software will split your budget across the prizes below. You give each prize as a gift or a voucher, whichever you prefer." }));
    var chips = el("div", { class: "zf-chips", role: "radiogroup", "aria-label": "How many prizes" });
    COUNTS.forEach(function (n) { chips.append(el("button", { type: "button", role: "radio", class: "zf-chip" + (P.count === n ? " on" : ""), "aria-checked": String(P.count === n), "data-count": String(n), onclick: function () { P.count = n; ctx.redraw(); } }, n + " prizes")); });
    box.append(el("p", { class: "zf-small", text: "How many prizes?" }), chips);
    var b = num(P.budget), table = el("table", { class: "zf-table", id: "zb-table" }), tb = el("tbody");
    table.append(el("thead", {}, el("tr", {}, ["Prize", "Amount", "The prize"].map(function (h) { return el("th", { scope: "col", text: h }); }))), tb);
    planRows().forEach(function (r) {
      var gift = P.gifts[r.id] || Z.GIFTS[0];
      var g = el("select", { id: "zb-g-" + r.id, "aria-label": "The prize for " + houseLabel(r.id), onchange: function (e) { P.gifts[r.id] = e.target.value; ctx.redraw(); } });
      Z.GIFTS.concat(["Other"]).forEach(function (x) { g.append(el("option", gift === x ? { value: x, selected: "" } : { value: x }, x)); });
      var cell = el("td", {}, g, gift === "Other" ? el("input", { type: "text", id: "zb-o-" + r.id, maxlength: "40", "aria-label": "Write the prize for " + houseLabel(r.id), value: P.others[r.id] || "", oninput: function (e) { P.others[r.id] = e.target.value; } }) : null);
      tb.append(el("tr", { "data-prize": r.id }, el("td", { text: houseLabel(r.id) }), el("td", { "data-amount": r.id, text: b > 0 && Number.isFinite(b) ? money(r.amount, P.cur) : "–" }), cell));
    });
    box.append(el("div", { class: "zf-tablewrap" }, table));
    if (b > 0 && tooSmall(b, P.count)) box.append(el("p", { class: "zf-small", id: "zb-hint", text: SMALL(planRows().length) }));
    var go = el("button", { type: "button", class: "zf-go", id: "zb-save3", onclick: async function () {
      var bad = planProblem(false);
      if (bad) { msg.textContent = bad; return; }
      if (!st.eid) { msg.textContent = "Please save step 1 first."; return; }
      go.disabled = true; msg.textContent = "Saving…";
      try { await Z.call("PATCH", "/api/z/" + st.eid + "/settings", { tickets: prizes.tix, rewards: planRewards() }); ctx.done(3); }
      catch (e) { go.disabled = false; msg.textContent = e.message; }
    } }, "Save and continue");
    box.append(msg, go, el("p", { class: "zf-small", id: "zb-foot", text: FOOT }));
  };

  /* ---- OD-1: the Quick start, drawn in the place of step 1 while no game exists yet ---- */
  var ORIG1 = Z.registry[1];
  var randId = function () { return "E" + Array.from(crypto.getRandomValues(new Uint8Array(6)), function (x) { return "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]; }).join(""); }; // the same Game ID shape as the pack's step 1
  var zoneOfForm = function () { return form.zone === "other" ? form.zoneOther : form.zone; };
  var zoneLabel = function (z) { var x = (Z.ZONES || []).filter(function (y) { return y.id === z; })[0]; return x ? x.label : String(z).replace(/_/g, " "); };
  function quickSummary() {
    var z = zoneOfForm(), when = form.date && form.time && z ? Z.clockIn(Z.wallToMs(form.date, form.time, z), z) + " (" + zoneLabel(z) + ")" : "a day three days from today";
    return "The system fills the rest for you: " + Z.gameName(form.occ, form.oname) + " on " + when + "; the game is for your people, and each person waits for you to let them in; " + P.count + " prizes split from your budget; no company name and no message breaks. You can change every step before you publish.";
  }
  Z.registry[1] = function (box, ctx) {
    if (st.eid) return ORIG1(box, ctx); // a game exists: today's step 1
    var modes = el("div", { class: "zf-cards", role: "radiogroup", "aria-label": "How do you want to set up your game", id: "zb-modes" });
    var mcard = function (id, title, tags, line) { return el("button", { type: "button", role: "radio", class: "zf-card" + (Q.mode === id ? " on" : ""), "aria-checked": String(Q.mode === id), "data-qmode": id, onclick: function () { Q.mode = id; ctx.redraw(); } }, el("b", { text: title }), tags ? el("small", { text: " " + tags }) : null, el("span", { text: line })); };
    modes.append(mcard("quick", "Quick start: three answers", "(Popular) (Recommended)", "You answer three questions. The system fills every step, then you check and publish."), mcard("steps", "Step by step (customized)", "", "You go through the five steps yourself. Most of them are filled in for you."));
    box.append(modes);
    if (Q.mode === "steps") return ORIG1(box, ctx);
    queueMicrotask(function () { var h = document.getElementById("zf-h1"); if (h && !st.eid && Q.mode === "quick") h.textContent = "1. Quick start"; });
    if (!st.packs) { Z.call("GET", "/api/z/ai-manifest").then(function (j) { st.packs = (j && j.packs) || []; ctx.redraw(); }).catch(function () { st.packs = []; ctx.redraw(); }); }
    var msg = el("p", { class: "zf-msg", role: "status", id: "zb-qmsg" });
    box.append(el("p", { class: "zf-lead", text: "Answer three questions. You can change anything before you publish." }));
    box.append(el("h3", { text: "1. Cards for each participant" }));
    var tx = el("div", { class: "zf-chips", role: "radiogroup", "aria-label": "Cards for each participant", id: "zb-qtix" });
    TICKETS.forEach(function (n) { tx.append(el("button", { type: "button", role: "radio", class: "zf-chip" + (Q.tix === n ? " on" : ""), "aria-checked": String(Q.tix === n), "data-qtix": String(n), onclick: function () { Q.tix = n; ctx.redraw(); } }, n + (n === 1 ? " card" : " cards") + " for each participant")); });
    box.append(tx);
    box.append(el("h3", { text: "2. Your total budget for the prizes" }), el("label", { for: "zb-qbudget", class: "zf-small", text: "The system splits it across the prizes. Only you see this box." }), curSelect("zb-qcur", ctx.redraw), " ", budgetBox("zb-qbudget"));
    box.append(el("h3", { text: "3. How many participants?" }));
    var choices = Z.packChoices(st.packs || []);
    if (!who.upTo || !choices.some(function (k) { return k.upTo === Number(who.upTo); })) who.upTo = choices[0].upTo; // the smallest size is already chosen for you
    var sz = el("select", { id: "zb-qsize", "aria-label": "How many participants", onchange: function (e) { who.upTo = Number(e.target.value); } });
    choices.forEach(function (k) { sz.append(el("option", who.upTo === k.upTo ? { value: String(k.upTo), selected: "" } : { value: String(k.upTo) }, k.label)); });
    box.append(sz);
    box.append(el("p", { class: "zf-small", id: "zb-qsum", text: quickSummary() }));
    var go = el("button", { type: "button", class: "zf-go", id: "zb-quickgo", onclick: function () { quickGo(go, msg, ctx); } }, "Fill every step for you");
    box.append(msg, go);
  };
  /** Pressing the Quick start button: the same calls the five steps make, one after the other, then "Check and publish" opens. */
  async function quickGo(go, msg, ctx) {
    var bad = planProblem(true);
    if (bad) { msg.textContent = bad; var f = document.getElementById("zb-qbudget"); if (f && f.focus) f.focus(); return; }
    if (!form.date || !form.time || Z.whenProblems(form, Date.now()).length) Object.assign(form, startOf(Date.now())); // a day that has passed since the page opened is set again
    go.disabled = true; msg.textContent = "Setting up your game…";
    var at = 1;
    try {
      var z = zoneOfForm(), ms = Z.wallToMs(form.date, form.time, z), name = Z.gameName(form.occ, form.oname), id = randId();
      await Z.call("POST", "/api/z", { id: id, name: name, startRound: window.ZG.roundAt(ms), callSeconds: G.callSeconds || 12, cap: 10 }); // step 1 exactly as the pack saves it
      st.eid = id; try { window.history.replaceState(null, "", location.pathname + "?flow=new&e=" + id); } catch (e) { /* the address stays */ }
      st.when = { ms: ms, zone: z }; form.saved = { occ: form.occ, oname: form.oname, date: form.date, time: form.time, zone: form.zone, zoneOther: form.zoneOther }; form.tried = false; st.done[1] = true;
      at = 2; who.card = "people";
      await Z.call("PATCH", "/api/z/" + id + "/settings", Z.audienceSettings(who.card, who.upTo, G.idKind ? who.idKind : undefined)); st.done[2] = true;
      at = 3; prizes.tix = Q.tix; P.mode = "auto";
      await Z.call("PATCH", "/api/z/" + id + "/settings", { tickets: prizes.tix, rewards: planRewards() }); st.done[3] = true;
      st.done[4] = true; // Brand & Breaks is optional: nothing is added, as "Skip this step" does
      st.open = 5; st.view = "steps"; ctx.redraw();
      var s5 = document.getElementById("zf-sec5"); if (s5 && s5.scrollIntoView) { try { s5.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* not every browser */ } }
    } catch (e) {
      go.disabled = false;
      if (!st.eid) { msg.textContent = e.message; return; }
      st.open = at; st.view = "steps"; ctx.redraw(); // the game exists: the step that could not be saved opens with the reason, and the steps before it stay done
      var m = document.getElementById("zf-msg" + at) || document.getElementById("zb-msg3"); if (m) m.textContent = e.message;
    }
  }

  /* ---- OD-3: a new game starts three days ahead at 4 pm, in this device's time zone ---- */
  var startOf = function (now) { var u = usualStart(now, deviceZone(), (Z.ZONES || []).map(function (z) { return z.id; })); return { date: u.date, time: u.time, zone: u.zone, zoneOther: u.zoneOther }; };
  if (!st.eid && !form.date && !form.time) Object.assign(form, startOf(Date.now()));

  /* ---- OD-6: the e-mail at Publish starts with the sign-in's own e-mail; the mobile number stays typed ---- */
  var ORIG5 = Z.registry[5];
  function fillEmail(root) {
    var b = root && root.querySelector ? root.querySelector("#zf-pemail") : null;
    if (!b || !Q.email || String(b.value || "").trim()) return; // never over what is already there (an e-mail typed before, or kept from the last Publish)
    b.value = Q.email;
    var ev; try { ev = new window.Event("input", { bubbles: true }); } catch (e) { ev = document.createEvent("Event"); ev.initEvent("input", true, true); }
    b.dispatchEvent(ev); // the pack keeps what is in the box through its own input listener
  }
  Z.registry[5] = function (box, ctx) { ORIG5(box, ctx); fillEmail(box); };
  Z.call("GET", "/api/whoami").then(function (w) { if (w && typeof w.email === "string" && w.email.indexOf("@") > 0) { Q.email = w.email; fillEmail(document); } }).catch(function () { /* the box stays as it is */ });

  /* ---- Step 4: the colour swatches come from the server's one list (project corporate-bingo, after 1.9.11, 27 Dec 2026, REG-S0309) ----
     The shared pack offers its own six colours and the server refuses four of them ("Pick one of the brand colours from the list.").
     So the list is read from the public /api/z/ai-manifest (choices.brand_colors). The pack file is not edited.
     Until the list arrives, or if it cannot be read, only the two colours the pack and the server share are offered. Same rule as Corporate Tambola. */
  var SAFE_COLOURS = ["#0B3D91", "#B3261E"], colours = null, asked = null, ORIG4 = Z.registry[4];
  function askColours() {
    return asked || (asked = Z.call("GET", "/api/z/ai-manifest").then(function (m) {
      var c = m && m.choices && m.choices.brand_colors;
      if (Array.isArray(c) && c.length && c.every(function (x) { return /^#[0-9A-Fa-f]{6}$/.test(x); })) colours = c;
    }).catch(function () { /* keep the two shared colours */ }));
  }
  function swatches(group) {
    var b = Z.brandForm.brand;
    group.textContent = "";
    (colours || SAFE_COLOURS).forEach(function (c) {
      group.append(Z.el("button", { type: "button", role: "radio", class: "zf-swatch" + (b.color === c ? " on" : ""), "aria-checked": String(b.color === c), "aria-label": "Colour " + c, style: "background:" + c, "data-color": c, onclick: function () { b.color = c; Z.draw(); } }));
    });
  }
  Z.registry[4] = function (box, ctx) {
    ORIG4(box, ctx);
    var group = box.querySelector('[role="radiogroup"][aria-label="Colour"]');
    if (!group) return;
    swatches(group);
    if (!colours) askColours().then(function () { if (colours && group.isConnected) swatches(group); });
  };

  Z.draw(); // the pack drew once before this file ran: draw again with the Quick start, the day and time, and the planner
})();
