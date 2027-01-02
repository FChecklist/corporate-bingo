// The page the sign-in e-mail's buttons open. Opening it (a GET, which mail scanners do too) changes nothing: it only shows a button. Pressing the button POSTs the single-use token,
// which starts the session (the same kind of key the 6-digit code gives) and goes to the AI-link page or the console.
(() => {
  const app = document.getElementById("app");
  const q = new URLSearchParams(location.search), hs = (() => { try { return history.state || {}; } catch { return {}; } })(), t = q.get("t") || hs.t || "", goParam = q.get("go") || hs.go, ce = q.get("e") || hs.e || "",
    consoleEid = goParam === "console" && /^[A-Za-z0-9_-]{4,40}$/.test(ce) ? ce : "", // a hand-off from the master console: opens THIS game's own screen (the console never shows a game itself)
    consoleFree = !!consoleEid && (q.get("free") || hs.free) === "1", // "Try a free game" in the console (with e=_new_)
    go = goParam === "ai" ? "/ai-link.html" : "/zc.html";
  try { history.replaceState({ t, go: go === "/ai-link.html" ? "ai" : consoleEid ? "console" : "", ...(consoleEid ? { e: consoleEid } : {}), ...(consoleFree ? { free: "1" } : {}) }, "", location.pathname); } catch {} // the token leaves the address bar at once
  // The console's link works once. A self-update reload (autoupdate.js) here would lose it ("This link has run out", or the home page), so the update waits: autoupdate.js holds while __ctDirty says so. The next page updates itself.
  if (consoleEid && t) window.__ctDirty = () => true;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  /** Where a hand-off lands. "_new_" is "Start a new game": no game exists yet, so the game's own first step opens (a free try makes the free game for up to 10 people, as the website's own demo link does). */
  const after = async (j) => {
    if (consoleEid === "_new_") {
      if (consoleFree) return "/zc.html?new=1&demo=1";
      let nu = false; try { nu = localStorage.getItem("cbz-zcflow") === "new"; } catch {} // a person who chose the new screens keeps them
      return nu ? "/zc.html?flow=new" : "/zc.html?new=1";
    }
    const page = "/zc.html?e=" + consoleEid;
    // a free game (up to 10 people) that is not published yet stays on the screens that know it is free: the new setup steps would save it as a paid size
    try { const r = await fetch("/api/z/" + consoleEid + "/info", { headers: { "x-organizer": j.key } }); const i = r.ok ? await r.json() : null; if (i && i.draft && Number(i.cap) <= 10) return page + "&demo=1"; } catch {}
    return page;
  };
  const handoff = async () => { // the link was made a moment ago by the console for a signed-in person and is opened by their own browser; it works once, for a minute, for this one game
    app.innerHTML = `<div class="zhead"><b>Corporate Bingo</b></div><div class="zcard zform"><h2>Opening your game</h2><p class="zsmall" id="hmsg">One moment.</p></div>`;
    try {
      const r = await fetch("/api/console/handoff/redeem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.key) throw new Error(j.message || j.error || "This link has run out.");
      try { sessionStorage.setItem("cbz-org", j.key); sessionStorage.removeItem("cbz-alt"); sessionStorage.setItem("cbz-tab", "1"); } catch {} // this tab only: a short-lived console key must never replace the lasting sign-in kept on the device (keep.js reads cbz-tab)
      location.replace(await after(j));
    } catch (e) { document.getElementById("hmsg").textContent = (e && e.name === "TypeError" ? "The service could not be reached. Please check your internet and try again." : "This link has run out. Please open the game again from your console.") + " Nothing was changed."; }
  };
  const draw = (msg) => {
    if (consoleEid && t) return handoff();
    app.innerHTML = `<div class="zhead"><b>Corporate Bingo</b></div><div class="zcard zform"><h2>${t ? "Press the button to sign in" : "This sign-in page needs its link"}</h2>
      ${t ? `<p class="zsmall" style="margin-top:0">This is Option 2 from your e-mail. It works once, for 10 minutes.</p>` : ""}
      ${msg ? `<div class="zbanner bad" role="alert">${esc(msg)}</div>` : ""}
      ${t ? `<button class="zbtn" id="go">Sign in</button>` : `<div class="zbanner bad" role="alert">This page lost your sign-in link, which can happen when it is reloaded or opened in another app. Open your e-mail and tap the button again, or type the 6-digit code from the same e-mail on the sign-in page. Both still work for 10 minutes.</div>`}
      <p id="gOr" class="gor" hidden>or</p><div id="gWrap" class="gwrap" hidden></div>
      <p class="zsmall">Something wrong? <a href="/#login">Go back to the sign-in page</a> and ask for a new e-mail.</p></div>`;
    const gw = document.getElementById("gWrap"); // "Continue with Google" shows only when the server has a Google client id; it signs in exactly like the e-mail does
    if (gw && window.TB && TB.google) TB.google.mount(gw, { intent: "signin", onDone: (j) => { try { CTK.set("cbz-org", j.token); } catch {} location.replace(go); }, onError: (m) => draw(m) }).then((shown) => { const o = document.getElementById("gOr"); if (o && shown) o.hidden = false; }).catch(() => {});
    const b = document.getElementById("go");
    if (b) b.onclick = async () => {
      b.disabled = true; b.textContent = "Signing you in...";
      try {
        const r = await fetch("/api/auth/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: t }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
        try { CTK.set("cbz-org", j.token); } catch {}
        location.replace(go);
      } catch (e) { draw(e && e.name === "TypeError" ? "The service could not be reached. Please check your internet and try again." : e && e.message ? e.message : "Something went wrong. Please try again."); }
    };
  };
  draw("");
})();
