/* One countdown for every game (owner bot review bug 2, Wed 2 Dec; plan: claude/uihub/TO-HUB-COUNTDOWN-2026-12-02.md).
   Bots saw Block X "28 minutes" and Combo "6 minutes" at the same moment, each page with its own clock and rounding.
   Here: one clock per page (the chain's head-block time when the page has it, else this device), one rounding, one
   look. Each game gives its own lock as an absolute time; no page works out "minutes left" itself.
   Text only: no network, no wallet, no storage. */
(function () {
  "use strict";
  var offset = 0;   // chain time minus device time, ms (setChainOffset); 0 = the device clock
  var mounted = [], timer = null, TICK_MS = 15000, SOON_MS = 10 * 60000;

  /** When the lock is, as words after "lock(s)": "in 28 min", "in 1 h 5 min", "Wed 7:00 PM ET"; "" when past. Pure. */
  function text(lockMs, nowMs) {
    var left = lockMs - nowMs;
    if (!(left > 0)) return "";
    var min = Math.floor(left / 60000);
    if (min < 1) return "in under a minute";
    if (min < 60) return "in " + min + " min";
    if (min < 24 * 60) { var h = Math.floor(min / 60), m = min % 60; return "in " + h + " h" + (m ? " " + m + " min" : ""); }
    var d = new Date(lockMs);
    try {
      return "on " + d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replace(",", "") + " ET";
    } catch (e) { return "on " + d.toUTCString(); }
  }
  /** The whole line: "Picks lock in 28 min" / "Card locks in 6 min" / "Picks are locked". */
  function line(noun, lockMs, nowMs) {
    var plural = /s$/.test(noun), t = text(lockMs, nowMs);
    return t ? noun + (plural ? " lock " : " locks ") + t : noun + (plural ? " are locked" : " is locked");
  }
  function now() { return Date.now() + offset; }
  function paint() {
    var t = now();
    mounted = mounted.filter(function (m) { return m.el.isConnected !== false; });
    mounted.forEach(function (m) {
      var at = null; try { at = m.lockAt(); } catch (e) { at = null; }
      if (typeof at !== "number" || !isFinite(at)) { m.el.textContent = ""; m.el.hidden = true; return; }
      m.el.hidden = false;
      m.el.textContent = line(m.noun, at, t);
      var left = at - t;
      m.el.classList.toggle("soon", left > 0 && left < SOON_MS);
      m.el.classList.toggle("done", !(left > 0));
      if (!(left > 0) && !m.fired) { m.fired = true; if (typeof m.onLock === "function") { try { m.onLock(); } catch (e) { /* page's own */ } } }
      if (left > 0) m.fired = false;
    });
    if (!mounted.length && timer) { clearInterval(timer); timer = null; }
  }
  /** Show a countdown in el. o: { lockAt: () => ms or null, noun: "Picks", onLock }. One 15 s timer for the page. */
  function mount(el, o) {
    if (!el || !o || typeof o.lockAt !== "function") throw new Error("KCountdown.mount needs an element and lockAt.");
    el.classList.add("kg-countdown");
    el.setAttribute("aria-live", "off");   // no screen-reader message every 15 s
    var m = { el: el, lockAt: o.lockAt, noun: o.noun || "Picks", onLock: o.onLock, fired: false };
    mounted.push(m);
    paint();
    if (!timer && typeof setInterval === "function") timer = setInterval(paint, TICK_MS);
    return { refresh: paint, stop: function () { mounted = mounted.filter(function (x) { return x !== m; }); } };
  }
  /** Pages that read the head block: give its timestamp (ms) so every countdown uses the chain's clock. */
  function setChainOffset(chainMs, deviceMs) {
    if (typeof chainMs !== "number" || !isFinite(chainMs)) return;
    offset = chainMs - (typeof deviceMs === "number" ? deviceMs : Date.now());
    paint();
  }
  var api = { text: text, line: line, mount: mount, setChainOffset: setChainOffset, now: now };
  if (typeof window !== "undefined") window.KCountdown = api;
  if (typeof module !== "undefined") module.exports = api;
})();
