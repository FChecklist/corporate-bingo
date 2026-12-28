/* Corporate Tambola: staying signed in. Signing in proves the e-mail once; after that this phone or laptop stays signed in (no timeout) until the person taps "Sign out".
   Only the keys named below are kept on the device (they are listed in the storage notice); everything else stays per-visit. If the browser blocks long-term storage,
   the visit-only store is used, and the person simply signs in again with their e-mail. */
(function () {
  if (window.CTK) return;
  var KEEP = { "cbz-org": 1, "cbz-alt": 1, "cbz-email": 1 };
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  /* A tab opened by the master console (signin.js sets cbz-tab) holds a short-lived key for itself: this tab reads that key and never the one kept on the device, and never keeps it. A new sign-in in the tab ends this. */
  var TAB = { "cbz-org": 1, "cbz-alt": 1 };
  function tabOnly(k) { return !!TAB[k] && inTab(); }
  function endTab() { try { sessionStorage.removeItem("cbz-tab"); sessionStorage.removeItem("cbz-alt"); } catch (e) {} } // the console's key goes with the mark: it is never copied to the device later
  function inTab() { return sget("cbz-tab") === "1"; }
  window.CTK = {
    get: function (k) {
      if (!KEEP[k] || tabOnly(k)) return sget(k);
      var v = lget(k); if (v !== null && v !== "") return v;
      var s = sget(k); if (s !== null && s !== "") { try { localStorage.setItem(k, s); } catch (e) {} return s; } // a visit-only value from before: keep it from now on
      return v !== null ? v : s;
    },
    set: function (k, v) {
      if (tabOnly(k)) { // only a NEW sign-in typed or chosen in this tab ends the tab mode; clearing, the key already held and the "other role" key stay in this tab
        if (!v || k === "cbz-alt" || v === sget(k)) { try { sessionStorage.setItem(k, v); } catch (e) {} return; }
        endTab();
      }
      if (KEEP[k]) { try { localStorage.setItem(k, v); } catch (e) {} } try { sessionStorage.setItem(k, v); } catch (e) {} },
    remove: function (k) { if (tabOnly(k)) { try { sessionStorage.removeItem(k); } catch (e) {} return; } try { localStorage.removeItem(k); } catch (e) {} try { sessionStorage.removeItem(k); } catch (e) {} },
    signOut: function () {
      if (inTab()) { try { sessionStorage.setItem("cbz-org", ""); sessionStorage.removeItem("cbz-alt"); } catch (e) {} return; } // Sign out of a console tab: this tab is signed out, the device's own sign-in stays
      // Tell the server to end this sign-in too, so a copy of the key stops working. keepalive: the request goes on while the page moves to sign-in.
      try {
        var api = (new URLSearchParams(location.search).get("api") || "").replace(/\/$/, "");
        (String(window.CTK.get("cbz-org") || "") + " " + String(window.CTK.get("cbz-alt") || "")).replace(/cb[a-z]_[0-9a-f]{20,}/g, function (key) {
          fetch(api + "/api/signout", { method: "POST", headers: { "x-organizer": key }, keepalive: true }).catch(function () {}); return key; });
      } catch (e) {}
      ["cbz-org", "cbz-alt"].forEach(function (k) { window.CTK.remove(k); }); try { localStorage.removeItem("tb_org_token"); } catch (e) {} }
  };
})();
