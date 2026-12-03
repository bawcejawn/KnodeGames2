// RL6 audit #4 (owner 2:45 PM, Wed 2 Dec): if the Koinos code library (koilib from cdn.jsdelivr.net) didn't load
// (an ad-blocker or a phone network blocks it), the page script can't read the chain and froze on "Reading the
// chain…". This runs after koilib and the wallet scripts, just before the page script: it says so plainly and offers Reload.
// Style and words only: no network, no wallet, no chain call.
(function () {
  "use strict";
  var lib = window.koilib || window.koinos || window;
  if (lib && typeof lib.Provider === "function") return;
  window.KG_NO_CHAIN_LIB = true;
  var MSG = "Couldn't load the game code. Check your connection or ad-blocker, then reload.";
  function show() {
    var st = document.getElementById("status");
    if (!st) return;
    st.textContent = MSG;
    st.classList.add("kg-lib-fail");
    if (document.getElementById("kg-lib-reload")) return;
    var b = document.createElement("button");
    b.type = "button"; b.id = "kg-lib-reload"; b.className = "btn"; b.textContent = "Reload";
    b.addEventListener("click", function () { location.reload(); });
    st.parentNode.insertBefore(b, st.nextSibling);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
  // The page script may still write its loading line before it stops; say it again once everything has run.
  window.addEventListener("load", show);
})();
