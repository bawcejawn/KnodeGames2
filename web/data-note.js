/* "Couldn't load" line (UI Hub, Library M-1025 item 3 / M-1055: option a). When a game page can't read its board or week
   files, it says so in one plain line instead of showing nothing, and tries again in a minute:
     "Couldn't load this game's board. Trying again in a minute."
   Each page calls KDataNote.set(box, ok, retry) once after its board read:
     box   = the page's board (or week) card; the line goes first inside it, and a hidden card is shown so the line is seen;
     ok    = false only when the read FAILED (KDataNote.failed(error)): a file that isn't published yet (404) is not a failure,
             the page's own empty text covers that;
     retry = the page's own load function; it runs once, 60 s later (never more than one waiting retry per card).
   Display only: no network, no storage, no HTML strings. data-source.js is not touched. */
(function () {
  "use strict";
  var TEXT = "Couldn't load this game's board. Trying again in a minute.";
  var RETRY_MS = 60000;
  var waiting = typeof WeakMap === "function" ? new WeakMap() : null;

  /** A read failed (network, server error, bad file), as opposed to "not published yet" (HTTP 404). */
  function failed(err) {
    if (!err) return false;
    var m = String((err && err.message) || err);
    return !/^404$|: 404$/.test(m);
  }
  function css() {
    if (document.getElementById("data-note-css")) return;
    var s = document.createElement("style");
    s.id = "data-note-css";
    s.textContent = ".data-note{margin:0 0 10px;padding:8px 12px;border-radius:10px;border:1px solid var(--line,#E2E4EA);" +
      "background:var(--paper,#F4F5FB);color:var(--ink,#15122B);font-size:14px;line-height:1.4}";
    document.head.appendChild(s);
  }
  function set(box, ok, retry) {
    if (!box || typeof box.querySelector !== "function") return;
    var note = null;
    for (var c = box.firstElementChild; c; c = c.nextElementSibling) if (c.classList && c.classList.contains("data-note")) { note = c; break; }
    if (ok) { if (note) note.remove(); return; }
    if (!note) {
      css();
      note = document.createElement("p");
      note.className = "data-note";
      note.setAttribute("role", "status");
      note.textContent = TEXT;
      box.insertBefore(note, box.firstChild);
    }
    if (box.hidden) box.hidden = false;
    if (typeof retry === "function" && waiting && !waiting.has(box)) {
      waiting.set(box, setTimeout(function () {
        waiting.delete(box);
        try { Promise.resolve(retry()).catch(function () { /* the page's next call to set() says what happened */ }); } catch (e) { /* same */ }
      }, RETRY_MS));
    }
  }
  window.KDataNote = { TEXT: TEXT, RETRY_MS: RETRY_MS, failed: failed, set: set };
})();
