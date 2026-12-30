/* First-party visit tracking for our PUBLIC pages only (home, legal pages, partner page, sign-in, payment entry). Read apps/edge/src/visits.ts for what the server keeps.
   Never runs in the game (play, z, zc, big, screen, report): the page list below is the whole list. No names, no mobile numbers, no page query string is ever sent.
   Global Privacy Control / Do Not Track: no visitor id is made or stored, and the server only adds to anonymous counters.
   Events are batched: sent every ~15 s, when the page is hidden, and straight away for the key actions; at most 20 per message. */
(function () {
  var path = (location.pathname || "/").toLowerCase().replace(/\.html$/, "").replace(/\/index$/, "/") || "/";
  if (",/,/legal,/terms,/dpa,/subprocessors,/partner-terms,/organizer-guide,/partner,/signin,/pay,".indexOf("," + path + ",") < 0) return;
  if (window.TBV) return;
  var nav = navigator, doc = document, MAX_PAGE_EVENTS = 150, BATCH = 20;
  var gpc = nav.globalPrivacyControl === true || nav.doNotTrack === "1" || window.doNotTrack === "1" || nav.msDoNotTrack === "1";
  // Live check 30 Dec 2026 (REG-S0521): nothing is recorded before the visitor taps OK; With Do Not Track / Global Privacy Control no question is asked: no visitor id, anonymous counts only, as before.
  var CHOICE = "tb-visit-choice", chosen = "";
  try { chosen = localStorage.getItem(CHOICE) || ""; } catch (e) {}
  if (!gpc && chosen === "no") return;
  if (!gpc && chosen !== "ok") {
    var ask = function () {
      if (doc.getElementById("tb-visit-ask")) return;
      var box = doc.createElement("div"); box.id = "tb-visit-ask"; box.setAttribute("role", "region"); box.setAttribute("aria-label", "Navigation data");
      box.style.cssText = "margin:16px auto;max-width:34rem;padding:12px 16px;border:1px solid currentColor;border-radius:12px;text-align:center";
      var line = doc.createElement("p"); line.textContent = "Navigation data is collected to improve the games."; box.appendChild(line);
      [["ok", "OK"], ["no", "No, thanks"]].forEach(function (c) {
        var b = doc.createElement("button"); b.type = "button"; b.setAttribute("data-visit", c[0]); b.textContent = c[1]; b.style.cssText = "min-height:44px;min-width:96px;margin:0 6px";
        b.onclick = function () {
          try { localStorage.setItem(CHOICE, c[0]); } catch (e) {}
          box.parentNode.removeChild(box);
          if (c[0] === "ok") { var again = doc.createElement("script"); again.src = "/v.js?ok"; (doc.head || doc.documentElement).appendChild(again); }
        };
        box.appendChild(b);
      });
      doc.body.appendChild(box); // in the page's own flow, so it never covers a button
    };
    if (doc.body) ask(); else doc.addEventListener("DOMContentLoaded", ask);
    return;
  }
  function rnd(n) { var a = new Uint8Array(n); (window.crypto || crypto).getRandomValues(a); var s = ""; for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? "0" : "") + a[i].toString(16); return s; }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} return null; }
  var vid = "", sid = "", fresh = true;
  if (!gpc) {
    var m = (doc.cookie || "").match(/(?:^|;\s*)cbv=([a-f0-9]{32})(?:;|$)/);
    vid = ls("cbv_id") || (m && m[1]) || "";
    // The visitor code lasts at most one year from the day it was made (as the Terms say). Its birth time is kept beside it as "<code>.<milliseconds>".
    // A code with no birth time (saved by an older version) or a year old is dropped and a new one is made; later visits never push the date back.
    var YEAR = 31536000000, nowMs = Date.now(), ma = (doc.cookie || "").match(/(?:^|;\s*)cbv_at=([a-f0-9]{32}\.\d{1,15})(?:;|$)/);
    var born = 0, dead = "";
    [ls("cbv_at"), ma && ma[1]].forEach(function (s) { var x = /^([a-f0-9]{32})\.(\d{1,15})$/.exec(s || ""); if (!born && x && x[1] === vid) born = Number(x[2]); });
    if (!(born > 0 && born <= nowMs && nowMs - born < YEAR)) { dead = vid; vid = ""; born = 0; }
    // a visitor code handed over by one of our other sites (#cv=<32 hex>): taken once, removed from the address bar, and the earlier code is told to the server once (ov) so both stay one person
    var hm = /(?:^#|&)cv=([a-f0-9]{32})(?:&|$)/.exec(location.hash || ""), oldVid = "";
    if (hm && hm[1] !== dead) { // an expired code is not taken back from a link
      if (/^[a-f0-9]{32}$/.test(vid) && vid !== hm[1]) oldVid = vid;
      vid = hm[1];
    }
    if (hm) try { var h2 = (location.hash || "").replace(/(^#|&)cv=[a-f0-9]{32}(&|$)/, function (x, a, b) { return b ? a : ""; }); history.replaceState(history.state, "", location.pathname + location.search + (h2 && h2 !== "#" ? h2 : "")); } catch (e) {}
    if (!/^[a-f0-9]{32}$/.test(vid)) { vid = rnd(16); born = 0; }
    if (!born) born = nowMs;
    ls("cbv_id", vid);
    ls("cbv_at", vid + "." + born);
    try { var tail = "; Max-Age=" + Math.floor((born + YEAR - nowMs) / 1000) + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : ""); doc.cookie = "cbv=" + vid + tail; doc.cookie = "cbv_at=" + vid + "." + born + tail; } catch (e) {}
    // Max-Age=31536000 at most: both cookies end one year after the code was made.
    // one session = one browsing visit: it ends after 30 minutes of nothing
    var last = Number(ss("cbv_t") || 0), now0 = Date.now();
    sid = ss("cbv_sid") || "";
    if (/^[a-f0-9]{24}$/.test(sid) && now0 - last < 30 * 60000) fresh = ss("cbv_sent") !== "1"; else { sid = rnd(12); ss("cbv_sid", sid); ss("cbv_sent", ""); }
    ss("cbv_t", String(now0));
  } else sid = rnd(12);
  window.TBV = { vid: vid, sid: sid, gpc: gpc };

  // Sales funnel (apps/edge/src/funnel.ts, packages/beacon/src/funnel-browser.ts): OFF until the owner has audited the numbers; flipped together with FUNNEL_ENABLED on the server.
  // funnel.js is core's makeReporter: same-site address, no cookie, nothing stored, nothing sent with Global Privacy Control or Do Not Track. Steps wait here until it has loaded.
  var FUNNEL = false, fq = [];
  function fr(ev, props) { try { if (window.CBF) window.CBF.report(ev, props); else if (FUNNEL) fq.push([ev, props]); } catch (e) {} }
  if (FUNNEL && !gpc) { var fs = doc.createElement("script"); fs.src = "/funnel.js?v=1"; fs.async = true; fs.onload = function () { while (fq.length) { var x = fq.shift(); fr(x[0], x[1]); } }; (doc.head || doc.documentElement).appendChild(fs); }

  var q = [], total = 0, sections = {}, inView = [], curSec = "", maxScroll = 0, visSince = Date.now(), visMs = 0, exits = 0;
  function push(e) { if (total >= MAX_PAGE_EVENTS) return; e.p = path; q.push(e); total++; if (q.length >= BATCH) flush(); }
  function send(body) {
    var t = JSON.stringify(body);
    try { if (nav.sendBeacon && nav.sendBeacon("/api/v/b", new Blob([t], { type: "text/plain" }))) return; } catch (e) {}
    try { fetch("/api/v/b", { method: "POST", body: t, keepalive: true, headers: { "content-type": "text/plain" } }).catch(function () {}); } catch (e) {}
  }
  function flush() {
    collect();
    while (q.length) {
      var b = { s: sid, g: gpc ? 1 : 0, dv: innerWidth < 700 ? "mobile" : innerWidth < 1100 ? "tablet" : "desktop", l: (nav.language || "").slice(0, 12), e: q.splice(0, BATCH) };
      if (!gpc) b.d = vid;
      if (!gpc && typeof oldVid === "string" && oldVid) { b.ov = oldVid; oldVid = ""; }
      if (fresh) { // what only the first message of a visit needs: where it came from
        b.lp = path; fresh = false; ss("cbv_sent", "1");
        try { b.r = doc.referrer ? new URL(doc.referrer).hostname : ""; } catch (e) { b.r = ""; }
        var sp = new URLSearchParams(location.search);
        b.u = { s: sp.get("utm_source") || "", m: sp.get("utm_medium") || "", c: sp.get("utm_campaign") || "" };
        var pc = sp.get("ref") || ""; if (/^[A-Za-z2-9]{8}$/.test(pc)) b.pc = pc;
      }
      send(b);
    }
  }
  // ---- sections: which parts of the page were really on screen, and for how long ----
  function nameOf(el) { return (el.getAttribute("data-sec") || el.id || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24); }
  function touch(name, on) {
    var s = sections[name] || (sections[name] = { since: 0, total: 0, sent: 0, told: false });
    var t = Date.now();
    if (on && !s.since) s.since = t; else if (!on && s.since) { s.total += t - s.since; s.since = 0; }
  }
  function collect() { // turns the running clocks into events (only what is new since the last message)
    var t = Date.now();
    Object.keys(sections).forEach(function (n) {
      var s = sections[n]; if (s.since) { s.total += t - s.since; s.since = t; }
      if (s.total > s.sent || (!s.told && s.viewed)) { push2({ k: "sec", n: n, m: s.total - s.sent }); s.sent = s.total; s.told = true; }
    });
  }
  function push2(e) { if (total >= MAX_PAGE_EVENTS) return; e.p = path; q.push(e); total++; }
  function start() {
    var els = doc.querySelectorAll("[data-sec], header[id], main section[id], section[id], footer[id]"), seen = {};
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var n = nameOf(en.target); if (!n) return;
          var big = en.rootBounds ? en.intersectionRect.height >= en.rootBounds.height * 0.4 : false;
          var on = en.isIntersecting && (en.intersectionRatio >= 0.35 || big);
          var s = sections[n] || (sections[n] = { since: 0, total: 0, sent: 0, told: false });
          if (on) { s.viewed = true; curSec = n; if (inView.indexOf(n) < 0) inView.push(n); } else { var i = inView.indexOf(n); if (i >= 0) inView.splice(i, 1); }
          if (document.visibilityState !== "hidden") touch(n, on); else if (!on) touch(n, false);
        });
      }, { threshold: [0, 0.2, 0.35, 0.5, 0.75, 1] });
      for (var i = 0; i < els.length; i++) { var n = nameOf(els[i]); if (n && !seen[n]) { seen[n] = 1; io.observe(els[i]); } }
    }
    push({ k: "pv" });
    fr("viewed"); if (path === "/pay") fr("payment_page_opened");
    var sc = function () { var h = Math.max(doc.documentElement.scrollHeight, 1), y = (window.scrollY || window.pageYOffset || 0) + innerHeight; maxScroll = Math.max(maxScroll, Math.min(100, Math.round((y / h) * 100))); };
    sc(); addEventListener("scroll", sc, { passive: true });
    setInterval(function () { if (doc.visibilityState !== "hidden") flush(); }, 15000);
  }
  function exitNow() {
    if (!visSince && exits > 0) { flush(); return; } // already counted when the page was hidden
    var t = Date.now(); if (visSince) { visMs += t - visSince; visSince = 0; }
    Object.keys(sections).forEach(function (n) { touch(n, false); });
    if (exits < 3) { exits++; push2({ k: "exit", n: inView.length ? inView[inView.length - 1] : curSec, m: visMs, x: maxScroll }); }
    flush();
  }
  doc.addEventListener("visibilitychange", function () {
    if (doc.visibilityState === "hidden") exitNow();
    else { visSince = Date.now(); inView.forEach(function (n) { touch(n, true); }); }
  });
  addEventListener("pagehide", exitNow);

  // ---- actions: the choices a visitor makes (a handful of named ones; the server drops anything else) ----
  function shown() { var t = doc.querySelector(".pcard .tot"), m = t && t.textContent.replace(/,/g, "").match(/(₹|US\$)\s*([\d.]+)/); return m ? (m[1] === "₹" ? "INR " : "USD ") + m[2] : ""; }
  function act(n, size, v, now) {
    push({ k: "act", n: n, z: size, v: v });
    if (n === "pack" || n === "create") fr("size_chosen", { size: size || 0 });
    if (n === "create" || n === "start_submit") fr("signup_started");
    if (now) flush();
  }
  doc.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var c = t.closest("[data-buy]");
    if (c) return act("create", +c.getAttribute("data-buy") || 0, shown(), true);
    if (t.closest("#payBtn")) { var p = doc.getElementById("pack"); return act("create", p ? +p.value || 0 : 0, shown(), true); }
    var cu = t.closest("[data-c]"); if (cu) return act("cur", null, cu.getAttribute("data-c"), false);
    if (t.closest("#loginLink")) return act("signin_open", null, "", true);
    var a = t.closest("a[href]"); if (!a) return;
    var h = a.getAttribute("href") || "";
    if (h.indexOf("/partner") === 0) act("partner_click", null, "", false);
    else if (t.closest(".fl") && h.indexOf("/") === 0) act("legal_click", null, h.replace(/[?#].*$/, "").slice(0, 40), false);
  });
  doc.addEventListener("change", function (e) {
    var t = e.target; if (!t || (t.id !== "pack" && t.id !== "pack2")) return;
    var size = +t.value || 0;
    setTimeout(function () { act("pack", size, shown(), false); }, 0); // after the page has redrawn the price card
  });
  doc.addEventListener("submit", function (e) {
    var id = e.target && e.target.id;
    if (id === "frForm") act("start_submit", null, "", true); else if (id === "lgForm") act("signin_submit", null, "", true);
  }, true);

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start); else start();
  window.TBV.flush = flush;
})();
