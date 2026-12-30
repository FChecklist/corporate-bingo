// Project CORP_TAMBOLA. Date 2026-12-30. Purpose: the box of the optional human check, for the few forms that make the site send an e-mail to someone not signed in.
// The server says whether the check is set up (/api/auth/config). Not set up: nothing is loaded from anywhere else and every form works as before.
(() => {
  const PATHS = ["/api/start", "/api/auth/email", "/api/partner/enroll", "/api/partner/signin"];
  const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  const WAIT_MS = 90000; // long on purpose: a slow connection must not be taken for a failure
  const FAILED = "The human check did not finish. Please check your internet connection, then try again.";
  let asked = null, loading = null;

  const siteKey = () => (asked = asked || fetch("/api/auth/config", { cache: "no-store" })
    .then((r) => r.json()).then((j) => (j && j.turnstileSiteKey) || "")
    .catch(() => { asked = null; return ""; })); // not reachable: send as usual, the server has the last word

  const script = () => (loading = loading || new Promise((ok, no) => {
    if (window.turnstile) return ok();
    const s = document.createElement("script");
    s.src = SCRIPT; s.async = true; s.onload = () => ok(); s.onerror = () => { loading = null; s.remove(); no(new Error(FAILED)); };
    document.head.appendChild(s);
  }));

  // one fresh box per request: a token is good once
  const token = (key) => script().then(() => new Promise((ok, no) => {
    const box = document.createElement("div");
    Object.assign(box.style, { position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: "12px", zIndex: "2147483000" });
    (document.getElementById("sheet") || document.body).appendChild(box); // inside an open sheet, so it can be pressed there
    let id = null, done = false;
    const end = (value) => {
      if (done) return;
      done = true; clearTimeout(timer);
      setTimeout(() => { try { window.turnstile.remove(id); } catch { /* already gone */ } box.remove(); }, 300);
      if (value) ok(value); else no(new Error(FAILED));
    };
    const timer = setTimeout(() => end(""), WAIT_MS);
    try { id = window.turnstile.render(box, { sitekey: key, callback: (t) => end(t), "error-callback": () => end("") }); } catch { end(""); }
  }));

  window.CTHuman = {
    /** the request body, with the token added when this request needs one */
    async add(method, path, body) {
      if (method !== "POST" || !PATHS.includes(path)) return body;
      const key = await siteKey();
      return key ? { ...body, turnstileToken: await token(key) } : body;
    },
  };
})();
