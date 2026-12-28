/* The agreement notice (vanilla JS, no build). No tick-boxes anywhere. Going ahead (sign-in, publishing, joining) is the act; one small gentle line with three links
   sits where the boxes used to be, and the request still carries the version so the server keeps its proof (apps/edge/src/consent.ts: version, sha256 of the shown line, time; nothing personal). */
(function () {
  const C = (window.CBConsent = {});
  C.version = "2026-12-27";
  C.idVersion = "2026-12-28-id"; // the wording shown for joining with an ID (K4ID)
  C.listVersion = "2026-12-29-id"; // the wording shown for adding a list of IDs (K6ID)
  C.text = {
    K1: {
      A: "I have read and agree to the Terms & Conditions, the Privacy Policy and the Refund Policy.",
      B: "I confirm: participants pay nothing to play. I provide and hand over any prize. This game is allowed in my State. I am allowed to invite these guests.",
    },
    K2: { A: "I have read and agree to the Terms & Conditions and the Privacy Policy." },
    K3: { A: "I agree to the Terms and the Refund Policy. I understand there is no refund except as the Terms say; my payment stays as credit." },
    K4: {
      A: "I agree that my name (and my mobile number, only if this game asks for it) is used for this game only and deleted within 24 hours after it ends. I know who invited me is recorded until then. If I win, my name (and my mobile number, if I gave one) and prize record are kept for 365 days so the prize can be handed over. Billing data is kept for audit and tax reasons. This notice is available in Hindi on request.",
      B: "I am 18 or older.",
    },
    K4ID: { A: "My ID (and, if my ID is not on the list, my name and location) is used for this game only and deleted within 24 hours after it ends. I know who invited me is recorded until then. If I win, my ID and prize record (with my name and location if I gave them) are kept for 365 days so the prize can be handed over. Billing data is kept for audit and tax reasons.", B: "I am 18 or older." },
    K5: { A: "I will not charge any participant. I will hand over prizes as the organizer decides. I follow the Terms." },
    K6: { A: "I am allowed to use these names and numbers for this game. The people have been told." },
    K6ID: { A: "I am allowed to use these IDs for this game. The people have been told." },
  };
  const DOC = "https://bingo.corporatetambola.com"; // Bingo's own legal addresses (they redirect to the one document on the home site, so they keep working)
  C.notice = "By continuing, you agree to the Terms and Conditions, Privacy and Data, and Game rules.";
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const style = () => {
    if (document.getElementById("cbc-style")) return;
    const s = document.createElement("style"); s.id = "cbc-style";
    s.textContent = ".cbc{margin:10px 0;text-align:left}.cbc-note{margin:0;font-size:12px;line-height:1.45;color:#5b6b73}.cbc-note a{color:inherit;text-decoration:underline}.cbc-ver{margin:2px 0 0;font-size:11px;color:#5b6b73}.cbc-agree{margin:0 0 6px;font-size:13px;line-height:1.45}";
    document.head.appendChild(s);
  };
  /** The notice, as HTML: one small line with three links, and (1.8.3) the Bingo Terms version under it, because /terms itself redirects to the one legal document on the home site (owner, 1 Nov 2026). Nothing to tick. */
  C.html = (kind) => {
    style();
    // Plain-English note: at the payment step (K3) the approved sentence itself is shown above the usual line, so the
    // proof the server keeps (the hash of this exact sentence, apps/edge/src/consent.ts) is of words the buyer really saw.
    const agreed = kind === "K3" || kind === "K4ID" || kind === "K6ID" ? `<p class="cbc-agree" data-cbc-text="${kind}">${esc(C.text[kind].A)}</p>` : "";
    return `<div class="cbc" data-cbc="${esc(kind === "K6ID" ? "K6" : kind)}" role="note">${agreed}<p class="cbc-note">By continuing, you agree to the <a href="${DOC}/terms#terms" target="_blank" rel="noopener">Terms and Conditions</a>, <a href="${DOC}/privacy#privacy" target="_blank" rel="noopener">Privacy and Data</a>, and <a href="${DOC}/terms#game-rules" target="_blank" rel="noopener">Game rules</a>.</p><p class="cbc-ver">Corporate Bingo Terms, Version ${esc(C.version)}</p></div>`;
  };
  /** Going ahead is the agreement: every point counts as agreed. */
  C.ticked = (root, kind) => Object.keys(C.text[kind] || {});
  C.all = () => true;
  /** What to send with the request (the version, and the points the notice covers). */
  C.payload = (root, kind) => ({ v: kind === "K4ID" ? C.idVersion : kind === "K6ID" ? C.listVersion : C.version, boxes: C.ticked(root, kind), notice: true });
  /** Buttons of the point are never held back by a box; a button marked data-hold="1" stays disabled for another reason. Returns refresh(). */
  C.wire = (root, kind, store, btn) => {
    const targets = () => Array.from(root.querySelectorAll(`[data-needs="${kind}"]`)).concat(btn ? [btn] : []);
    const refresh = () => { targets().forEach((b) => { const off = b.dataset.hold === "1"; b.disabled = off; b.setAttribute("aria-disabled", off ? "true" : "false"); }); return true; };
    refresh();
    return refresh;
  };
  C.gate = (root, kind, btn, keep) => C.wire(root, kind, keep, btn);
})();
