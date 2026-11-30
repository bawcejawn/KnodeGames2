/* Home "Play free" (UI Hub, M-889 item 1, owner D-959). The big "Play free" on the home page and the "Play free" button in the
   top banner start play in ONE popup, not two:
   - Nobody connected yet: it asks the wallet layer to start a guest. When wallet.js offers KWallet.startGuest (Hub's PR), the
     guest is made and connected at once with no popup; until then it opens the wallet's own chooser, whose first, big option
     is "Play as a guest (free)", with Kondor and KOIN Vault below it. Once someone is connected, it goes straight to the picks.
   - Someone already connected on this device (or the chooser was closed): nothing extra; a connected player follows the link.
   Free play is never gated: if this script, wallet.js or the chain library does not load, or on the ?demo preview, "Play free"
   stays a plain link to the picks. This file touches no wallet code (it only calls KWallet's public connect / startGuest),
   and uses no network, no storage and no HTML strings. */
(function () {
  "use strict";
  // The big "Play free" on the home page and the "Play free" button in the top banner behave the same.
  var triggers = [document.getElementById("welcome-go"), document.querySelector(".top .btn-play-free")].filter(Boolean);
  if (!triggers.length) return;
  var busy = false;

  function someone(W) {
    try { return !!(W.address || (typeof W.accounts === "function" && W.accounts().length)); } catch (e) { return false; }
  }
  function goTo(dest) {
    if (!dest) return;
    if (dest.charAt(0) === "#") location.hash = dest;
    else location.assign(dest);
  }
  function start(W) {
    // One popup at most: startGuest (instant guest) when wallet.js has it, else the wallet's own chooser (guest first).
    return typeof W.startGuest === "function" ? W.startGuest() : W.connect();
  }

  triggers.forEach(function (t) {
    t.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // new tab etc.: plain link
      var W = window.KWallet;
      if (!W || typeof W.connect !== "function" || /[?&]demo\b/.test(location.search)) return;          // plain link
      if (someone(W)) return;                                                                           // already playing: plain link
      e.preventDefault();
      if (busy) return;
      busy = true;
      var dest = t.getAttribute("href");
      Promise.resolve()
        .then(function () { return start(W); })
        .then(function (addr) { if (addr || W.address) goTo(dest); })
        .catch(function () { /* the wallet layer shows its own message; stay on this page */ })
        .then(function () { busy = false; });
    });
  });
})();
