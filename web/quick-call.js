/* Quick Call (UI Hub, M-889 item 3): one practice call on Home, no wallet, result in seconds, from real chain data.
   The player picks which computer (producer) builds the next block. Choices are the 3 that built the most of the last 40 blocks.
   After the tap it waits for the next block (about 3 seconds) and shows who really built it.
   Read only: it asks a public Koinos node for the head block and a few recent blocks. Nothing is signed or sent, nothing is
   stored, no HTML strings. Practice calls never count for points. If the network can't be reached it says so plainly with a
   Retry button; if the chain library didn't load, the card stays hidden (Home still works). */
(function () {
  "use strict";
  var box = document.getElementById("quick-call");
  if (!box) return;
  var lib = window.koilib || window.koinos || (window.Provider ? window : null);
  if (!lib || typeof lib.Provider !== "function") return;   // no chain library: keep the card hidden
  var RPCS = ["https://koinos.armana.io", "https://api.koinos.io"];
  var LOOK = 40, WAIT_MS = 30000, POLL_MS = 1000;
  var picksEl = document.getElementById("qc-picks"), outEl = document.getElementById("qc-out");
  var provider = null, busy = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function short(a) { return a ? a.slice(0, 5) + "…" + a.slice(-4) : ""; }
  function nameOf(a) {
    try { var n = window.KNames && window.KNames.name && window.KNames.name(a); if (n) return n; } catch (e) { /* no names */ }
    return short(a);
  }
  function fmt(n) { return Number(n).toLocaleString("en-US"); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function prov() { if (!provider) provider = new lib.Provider(RPCS); return provider; }

  async function head() {
    var h = await prov().getHeadInfo();
    return { height: Number(h.head_topology.height), id: h.head_topology.id };
  }
  async function blocks(from, n, headId) {
    var r = await prov().call("block_store.get_blocks_by_height", {
      head_block_id: headId, ancestor_start_height: String(from), num_blocks: n, return_block: true, return_receipt: false,
    });
    return ((r && r.block_items) || []).map(function (it) {
      return { height: Number(it.block_height), signer: it.block && it.block.header && it.block.header.signer };
    }).filter(function (b) { return typeof b.signer === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(b.signer); });
  }

  function problem(text, retry) {
    outEl.replaceChildren(el("p", "qc-err", text));
    var b = el("button", "btn qc-retry", "Retry");
    b.type = "button";
    b.addEventListener("click", retry);
    outEl.appendChild(b);
  }

  async function loadChoices() {
    outEl.replaceChildren();
    picksEl.replaceChildren(el("p", "muted qc-wait", "Loading the latest blocks…"));
    try {
      var h = await head();
      var list = await blocks(Math.max(1, h.height - LOOK + 1), LOOK, h.id);
      if (!list.length) throw new Error("no blocks");
      var count = new Map();
      list.forEach(function (b) { count.set(b.signer, (count.get(b.signer) || 0) + 1); });
      var top = Array.from(count.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
      picksEl.replaceChildren();
      box.hidden = false;
      top.forEach(function (e) {
        var b = el("button", "qc-pick");
        b.type = "button";
        b.appendChild(el("b", "", nameOf(e[0])));
        b.appendChild(el("span", "", "Built " + e[1] + " of the last " + list.length + " blocks"));
        b.title = e[0];
        b.addEventListener("click", function () { call(e[0], b); });
        picksEl.appendChild(b);
      });
    } catch (err) {
      picksEl.replaceChildren();
      problem("Couldn't reach the Koinos network just now. Nothing was lost.", loadChoices);
    }
  }

  async function call(addr, btn) {
    if (busy) return;
    busy = true;
    Array.prototype.forEach.call(picksEl.querySelectorAll("button"), function (b) { b.disabled = true; b.classList.toggle("on", b === btn); });
    var started = Date.now();
    try {
      var h = await head(), want = h.height + 1;
      outEl.replaceChildren(el("p", "qc-wait", "You picked " + nameOf(addr) + ". Watching for block " + fmt(want) + "…"), el("div", "qc-bar"));
      var now = h;
      while (now.height < want) {
        if (Date.now() - started > WAIT_MS) throw new Error("slow");
        await sleep(POLL_MS);
        now = await head();
      }
      var got = (await blocks(want, 1, now.id))[0];
      if (!got) throw new Error("no block");
      var secs = Math.max(1, Math.round((Date.now() - started) / 1000));
      var win = got.signer === addr;
      outEl.replaceChildren(
        el("p", win ? "qc-win" : "qc-miss", win ? "You called it!" : "Not this time."),
        el("p", "", "Block " + fmt(got.height) + " was built by " + nameOf(got.signer) + ". That took " + secs + " seconds."),
        el("p", "muted", "Practice calls don't count for points."));
      var again = el("button", "btn qc-again", "Call again");
      again.type = "button";
      again.addEventListener("click", function () { busy = false; loadChoices(); });
      var real = el("a", "btn btn-primary qc-real", "Play free for the weekly board");
      real.href = "race.html#pick-zone";
      var row = el("div", "qc-row");
      row.appendChild(again); row.appendChild(real);
      outEl.appendChild(row);
    } catch (err) {
      problem("The next block didn't reach us in time. Nothing was lost; try again.", function () { busy = false; loadChoices(); });
    }
  }

  // Owner bot review bug 7 (2 Dec): the box stays hidden until its three picks arrive, so a slow chain never leaves a
  // big empty card on Home. Once shown, it stays (a later retry shows its own "Couldn't reach" line).
  loadChoices();
})();
