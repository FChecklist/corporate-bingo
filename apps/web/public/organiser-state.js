// Project CORP_TAMBOLA. New-work plan step 12 (owner's signed-in walk, 30 Dec 2026), written 31 Dec 2026.
// What the organiser sees:
//   - if the sign-in has run out, a message says so with one "Sign in again" button (never a bare "Not allowed.");
//   - a button that is working says "Working…", cannot be pressed twice, and the page is not redrawn under the finger.
// It sits between the organiser page and the service, so both the new and the previous organiser screens get the same behaviour.
// Reloading the page changes nothing here: the key is removed only when the person presses "Sign in again".
(function (W) {
  "use strict";
  var D = W.document;
  if (!D || W.OrgState || !W.fetch) return;
  var KEY = "cbz-org", NEXT = "cbz-next";
  var real = W.fetch, pressed = false, clicked = null, clickedAt = 0, busy = null, pending = 0, release = 0;
  var OUT = "Your sign-in has run out. Please sign in again.", NONE = "You are not signed in. Please sign in.";

  function header(opts, name) {
    var h = opts && opts.headers;
    if (!h) return null;
    if (typeof h.get === "function") return h.get(name);
    return Object.prototype.hasOwnProperty.call(h, name) ? String(h[name]) : null;
  }

  function banner(hasKey) {
    if (D.getElementById("org-signin") || !D.body) return;
    var box = D.createElement("div");
    box.id = "org-signin";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483646;max-width:520px;margin:0 auto;background:#fff;color:#14233f;border:2px solid #7A1010;border-radius:12px;padding:12px;box-shadow:0 8px 24px rgba(0,0,0,.3)";
    var p = D.createElement("p");
    p.style.cssText = "margin:0 0 8px;font-weight:700";
    p.textContent = hasKey ? "Your sign-in has run out. Sign in again to carry on." : "You are not signed in.";
    var b = D.createElement("button");
    b.type = "button";
    b.id = "org-signin-again";
    b.style.cssText = "min-height:48px;width:100%;font:inherit;font-weight:700;border:0;border-radius:10px;background:#0B3D91;color:#fff;cursor:pointer";
    b.textContent = hasKey ? "Sign in again" : "Sign in";
    b.onclick = function () {
      try { if (W.CTK) W.CTK.set(KEY, ""); else W.sessionStorage.setItem(KEY, ""); } catch (e) { /* the sign-in page still opens */ }
      try { W.sessionStorage.setItem(NEXT, W.location.pathname + W.location.search); } catch (e) { /* optional */ }
      W.location.href = "/#login";
    };
    box.appendChild(p);
    box.appendChild(b);
    D.body.appendChild(box);
  }

  // A refusal is "signed out" only when the service also refuses to say who we are. Somebody else's game is refused too, and that keeps its own message.
  function checkSignIn(url, opts, res) {
    if (res.status !== 401 && res.status !== 403) return res;
    return res.clone().json().then(function (j) {
      if (res.status === 403 && !(j && j.error === "Not allowed.")) return res;
      var key = header(opts, "x-organizer");
      var say = function (text) {
        banner(!!key);
        return new W.Response(JSON.stringify({ error: text, code: "signed-out" }), { status: res.status, headers: { "content-type": "application/json" } });
      };
      if (!key) return say(NONE);
      var who = String(url).replace(/\/api\/.*$/, "") + "/api/whoami";
      return real.call(W, who, { headers: { "x-organizer": key } }).then(function (r) {
        if (r.status === 401) return say(OUT);
        if (r.status !== 403) return res;
        return r.clone().json().then(function (w) { return w && w.error === "Not allowed." ? say(OUT) : res; });
      });
    }).catch(function () { return res; });
  }

  function mark(button) {
    busy = { el: button, was: button.innerHTML };
    button.setAttribute("aria-busy", "true");
    button.textContent = "Working\u2026";
  }
  function done() {
    if (!busy || pending > 0) return;
    var el = busy.el;
    el.removeAttribute("aria-busy");
    if (el.textContent === "Working\u2026") el.innerHTML = busy.was; // a label the page set itself stays
    busy = null;
  }

  W.fetch = function (url, opts) {
    var mine = opts && header(opts, "x-organizer") !== null;
    if (!mine) return real.apply(W, arguments);
    var saving = String(opts.method || "GET").toUpperCase() !== "GET";
    if (saving && !busy && clicked && Date.now() - clickedAt < 1500) mark(clicked);
    var counted = saving && !!busy;
    if (counted) { pending++; W.clearTimeout(release); }
    var finish = function () { if (counted) { pending--; if (!pending) release = W.setTimeout(done, 250); } };
    return real.apply(W, arguments).then(function (res) {
      finish();
      return checkSignIn(url, opts, res);
    }, function (e) { finish(); throw e; });
  };

  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!b) return;
    if (b.getAttribute("aria-busy")) { e.preventDefault(); e.stopImmediatePropagation(); return; } // already working
    clicked = b;
    clickedAt = Date.now();
  }, true);
  D.addEventListener("pointerdown", function (e) { pressed = !!(e.target && e.target.closest && e.target.closest("button")); }, true);
  ["pointerup", "pointercancel"].forEach(function (t) { D.addEventListener(t, function () { W.setTimeout(function () { pressed = false; }, 100); }, true); });

  // the page's own timed refresh asks this first, so it never replaces a button that is being pressed or is working
  W.OrgState = { holdRedraw: function () { return pressed || !!(busy && busy.el.isConnected); } };
})(window);
