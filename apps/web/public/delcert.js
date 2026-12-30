/* Project CORP_TAMBOLA, 30 Dec 2026, G-01: shows the Deletion certificate on the organiser page, with a Download button.
   Self-contained so the three games use the same file. It shows nothing until the server has a certificate for this game. */
(function () {
  const q = new URLSearchParams(location.search), base = (q.get("api") || "").replace(/\/$/, "");
  const KEY = "cbz-org";
  const secret = () => { try { return (window.CTK ? window.CTK.get(KEY) : sessionStorage.getItem(KEY)) || ""; } catch { return ""; } };
  const real = window.fetch;
  async function show() {
    const eid = new URLSearchParams(location.search).get("e"), key = secret();
    if (!eid || !key) return;
    const r = await real.call(window, base + "/api/z/" + encodeURIComponent(eid) + "/certificate", { headers: { "x-organizer": key } });
    if (!r.ok) return;
    const { certificate, text } = await r.json();
    if (!certificate) return;
    let box = document.getElementById("delcert");
    if (!box) { box = document.createElement("section"); box.id = "delcert"; box.style.cssText = "max-width:32rem;margin:16px auto;padding:12px;border:1px solid currentColor;border-radius:8px"; (document.getElementById("app") || document.body).after(box); }
    const pre = document.createElement("pre"); pre.style.cssText = "white-space:pre-wrap;font:inherit"; pre.textContent = text;
    const btn = document.createElement("button"); btn.type = "button"; btn.id = "delcert-download"; btn.textContent = "Download certificate";
    btn.onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain" })); a.download = "deletion-certificate-" + eid + ".txt"; a.click(); };
    box.replaceChildren(pre, btn);
  }
  // after the delete button has done its work, show the new certificate without a reload
  window.fetch = function (u, i) { const p = real.apply(this, arguments); if (/\/erase$/.test(String((u && u.url) || u))) p.then((r) => { if (r.ok) show().catch(() => {}); }, () => {}); return p; };
  show().catch(() => {});
})();
