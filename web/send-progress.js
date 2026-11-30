/* Send progress line (UI Hub, M-904 item 4). While a pick or answer is being sent (15–20 s on Koinos), a thin line at the
   bottom of the screen says what is happening, so the page never looks stuck.
   Display only: it listens for the "kwallet:status" event that wallet.js fires (Hub's W1 PR, M-903):
     window.dispatchEvent(new CustomEvent("kwallet:status", { detail: { phase, text } }))
     phase: "signing" (waiting for the wallet), "sent" (waiting for the block), "done", "failed".
     Repo Lens 4 (M-980): "done" says it's on the chain only when detail.inBlock === true, else "Sent. It can take a minute to
     show."; a guest send (window.KWallet.kind === "guest", read only: no wallet to confirm in) says "Sending…" instead of
     "Confirm in your wallet…" (Library M-997).
   Until wallet.js fires that event this file shows nothing. It changes no wallet code (it only reads KWallet.kind), stores
   nothing, no HTML strings.
   It shows only its own plain words for each phase, never the text the event carries (Hub, M-929). On phones it sits above the
   bottom menu (nav.tabbar, 66 px; Repo Lens 3/4, M-929).
   On "failed" it simply hides: the page's own message says what happened. */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var EXPECT_MS = 20000, DONE_MS = 4000;
  var bar = null, textEl = null, fill = null, timer = null, hideT = null, t0 = 0;
  var WORDS = {
    signing: "Confirm in your wallet…",
    sending: "Sending…",
    sent: "Sent. Waiting for the next block (about 15–20 seconds)…",
    done: "Done! It's on the chain.",
    unseen: "Sent. It can take a minute to show.",
  };

  function build() {
    if (bar) return;
    bar = document.createElement("div");
    bar.className = "sp-bar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    bar.hidden = true;
    textEl = document.createElement("span");
    textEl.className = "sp-text";
    var track = document.createElement("span");
    track.className = "sp-track";
    fill = document.createElement("span");
    fill.className = "sp-fill";
    track.appendChild(fill);
    bar.appendChild(textEl);
    bar.appendChild(track);
    var css = document.createElement("style");
    css.id = "sp-css";
    css.textContent = ".sp-bar{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:950;width:min(440px,calc(100vw - 24px));box-sizing:border-box;padding:10px 14px 12px;border-radius:14px;background:var(--navy,#14213D);color:var(--navy-ink,#fff);font-size:14px;line-height:1.35;box-shadow:0 10px 30px rgba(0,0,0,.3)}" +
      "@media (max-width:760px){.sp-bar{bottom:calc(66px + 10px + env(safe-area-inset-bottom,0px))}}" +
      ".sp-bar[hidden]{display:none}.sp-text{display:block}.sp-track{display:block;height:5px;margin-top:8px;border-radius:999px;background:rgba(255,255,255,.22);overflow:hidden}" +
      ".sp-fill{display:block;height:100%;width:0;border-radius:999px;background:#3CF2A5;transition:width .5s linear}";
    document.head.appendChild(css);
    document.body.appendChild(bar);
  }
  function isGuest() { try { return !!(window.KWallet && window.KWallet.kind === "guest"); } catch (e) { return false; } }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function hide() { stopTimer(); if (bar) bar.hidden = true; }
  function show(phase, d) {
    build();
    clearTimeout(hideT);
    bar.hidden = false;
    textEl.textContent = phase === "signing" && isGuest() ? WORDS.sending
      : phase === "done" && d.inBlock !== true ? WORDS.unseen : WORDS[phase];
    if (phase === "signing") { stopTimer(); fill.style.width = "8%"; }
    else if (phase === "sent") {
      t0 = Date.now(); stopTimer();
      var tick = function () { var p = Math.min(0.95, (Date.now() - t0) / EXPECT_MS); fill.style.width = Math.round(10 + p * 85) + "%"; };
      tick(); timer = setInterval(tick, 500);
    } else if (phase === "done") { stopTimer(); fill.style.width = "100%"; hideT = setTimeout(hide, DONE_MS); }
  }
  window.addEventListener("kwallet:status", function (e) {
    var d = (e && e.detail) || {};
    var phase = typeof d.phase === "string" ? d.phase : "";
    if (phase === "failed") { hide(); return; }
    if (phase === "signing" || phase === "sent" || phase === "done") show(phase, d);   // our own words only: the event text is never shown
  });
})();
