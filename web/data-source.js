// Capacity (Capacity chat, Nov 2026): where pages get published game files and the live block strip.
// Loaded first on every page, before any script that fetches data. docs/capacity/README.md explains it all.
//
// MIRROR: when on, a page's request for a published game file on GitHub
//   https://raw.githubusercontent.com/bawcejawn/KnodeGames2/<branch>/<file>.json
// goes to the same file on our Cloudflare mirror https://data.knodegames.com/<branch>/<file>.json (byte for byte the
// same file, kept 5 minutes like GitHub's). If the mirror fails, the page asks GitHub exactly as before and leaves the
// mirror alone for 10 minutes. Nothing else is touched: chain calls, wallets, same-site files and every other address
// go straight through.
// LIVE: when on, KGData.live() gives the "latest blocks" file https://live.knodegames.com/live.json (written every few
// seconds from the owner's own node), or null if it's off, older than 20 seconds, or can't be read; pages then read the
// chain as before. Live block strip and block counts only: scores, cards and voids come only from the published game
// files (Ruler chat, 12 Nov).
// RPC (M-1051, owner-approved Mon 30 Nov): the two public Koinos nodes the pages read, Armana and koinosblocks. A chain
// READ that one of them refuses (no answer, a CORS-blocked rate-limit reply, 429 or 5xx) is asked once of the other, and
// that node is left alone for 60 s. Sending a transaction is never resent (a lost reply may hide one that went through).
// Each switch goes on only after the owner has checked its Cloudflare step (docs/capacity/OWNER-STEPS.md).
(function () {
  "use strict";
  var ON = { mirror: true, live: false };   // mirror ON (owner's A3 check, Thu 12 Nov 11:28 PM ET); live waits for A4
  var RAW = "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/";
  var MIRROR = "https://data.knodegames.com/";
  var LIVE = "https://live.knodegames.com/live.json";
  var BRANCHES = { "games-data": 1, "race-data": 1, "blocks-data": 1, "names-data": 1, "stats-data": 1, "prize-settings": 1, "game-data": 1 };
  // Question files are not part of the website. They live on a data branch. deployment.json and game.json stay
  // with the site (they are the contract register, not the hourly bot output). Defaults match web/js/lib/config.js.
  var QUESTIONS = (window.KG && window.KG.questions) || { repo: "bawcejawn/KnodeGames2", ref: "game-data", prefix: "game-data/" };
  var FRESH_MS = 20000, SKIP_MS = 600000, LIVE_REUSE_MS = 3000;
  // Repo Lens #G-31 (G31-1): "fresh" also needs a recent block. If the owner's node gets stuck, the uploader's clock
  // keeps moving but the head block's own time doesn't, so a file whose head block is more than 30 s older than its
  // upload time is treated as stale (blocks come about every 3 s), and the page reads the chain as before.
  var STUCK_MS = 30000;
  var mirrorDownUntil = 0, liveDownUntil = 0, liveAt = 0, liveP = null, liveVal = null;
  var realFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : null;
  var RPCS = ["https://koinos.armana.io", "https://api.koinosblocks.com"], RPC_SKIP_MS = 60000, rpcDownUntil = {};

  // The index in RPCS of a chain read's address (a POST to one of the two nodes that isn't a send), or -1.
  function rpcRead(url, init) {
    if (typeof url !== "string" || !init || String(init.method || "").toUpperCase() !== "POST") return -1;
    var i = RPCS.indexOf(url.replace(/\/+$/, ""));
    if (i < 0 || typeof init.body !== "string" || /submit|send|broadcast/i.test(init.body.slice(0, 200))) return -1;
    return i;
  }
  // RL6 audit #3 (owner 2:45 PM, Wed 2 Dec; exact change from UI Hub): a node that never answers counts as a refusal.
  // Each try of a chain READ gets RPC_WAIT_MS; then the other node is asked once; if it also misses, the read fails with
  // a plain error, so the page shows its own "Couldn't reach the Koinos network" note and Retry instead of "Reading the
  // chain…" forever. Sends never come here (rpcRead), so a send is never timed out or resent.
  var RPC_WAIT_MS = 8000;
  var later = typeof setTimeout === "function" ? setTimeout : null, stop = typeof clearTimeout === "function" ? clearTimeout : null;
  function slowError() { var e = new Error("Couldn't reach the Koinos network (no answer in " + RPC_WAIT_MS / 1000 + " s)."); e.code = "RPC_TIMEOUT"; return e; }
  function timed(url, init) {
    if (!later || (init && init.signal)) return realFetch(url, init);   // the page's own cancel wins
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var opts = ctl ? Object.assign({}, init, { signal: ctl.signal }) : init;
    return new Promise(function (ok, fail) {
      var t = later(function () { if (ctl) ctl.abort(); fail(slowError()); }, RPC_WAIT_MS);
      realFetch(url, opts).then(function (r) { if (stop) stop(t); ok(r); }, function (e) { if (stop) stop(t); fail(e); });
    });
  }
  function rpcFetch(i, input, init) {
    var other = RPCS[1 - i], now = Date.now();
    var first = now < (rpcDownUntil[RPCS[i]] || 0) && now >= (rpcDownUntil[other] || 0) ? other : RPCS[i];
    var second = first === other ? RPCS[i] : other;
    var retry = function () { rpcDownUntil[first] = Date.now() + RPC_SKIP_MS; return timed(second, init); };
    return timed(first === RPCS[i] ? input : first, init).then(function (r) {
      return r.status === 429 || r.status >= 500 ? retry() : r;
    }, retry);
  }

  // The mirror address for a GitHub raw game-file URL, or null if it isn't one.
  function mirrorUrl(url) {
    if (typeof url !== "string" || url.indexOf(RAW) !== 0) return null;
    var rest = url.slice(RAW.length).split("#")[0].split("?")[0];
    var branch = rest.split("/")[0];
    if (!BRANCHES[branch] || !/\.json$/.test(rest) || rest.indexOf("..") >= 0 || rest.indexOf("//") >= 0) return null;
    return MIRROR + rest;
  }

  // A same-site question path (game-data/questions/… or game-data/index.json) is read from the data branch.
  function questionBranch(url) {
    if (typeof url !== "string") return null;
    var path = url.split("#")[0].split("?")[0];
    if (/^https?:/i.test(path)) return null;
    path = path.replace(/^\.\//, "").replace(/^\//, "");
    if (path.indexOf("game-data/") !== 0 || path.indexOf("..") >= 0) return null;
    var rest = path.slice("game-data/".length);
    if (!/^(questions\/[A-Za-z0-9_-]+\.json|index\.json)$/.test(rest)) return null;
    return "https://raw.githubusercontent.com/" + QUESTIONS.repo + "/" + QUESTIONS.ref + "/" + QUESTIONS.prefix + rest;
  }

  if (realFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && typeof input.url === "string" ? input.url : null);
      var ri = rpcRead(url, init);
      if (ri >= 0) return rpcFetch(ri, input, init);
      var branched = questionBranch(url);
      if (branched) { url = branched; input = branched; }
      var alt = ON.mirror && Date.now() >= mirrorDownUntil ? mirrorUrl(url) : null;
      if (!alt) return realFetch(input, init);
      return realFetch(alt, init).then(function (r) {
        if (r.ok || r.status === 404) return r;
        mirrorDownUntil = Date.now() + SKIP_MS;
        return realFetch(input, init);
      }, function () {
        mirrorDownUntil = Date.now() + SKIP_MS;
        return realFetch(input, init);
      });
    };
  }

  function isAddr(a) { return typeof a === "string" && /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a); }
  function goodLive(o, now) {
    if (!o || o.v !== 1 || !o.head || !Array.isArray(o.blocks) || !o.blocks.length) return false;
    if (!(now - o.at < FRESH_MS && o.at - now < FRESH_MS)) return false;
    if (!Number.isSafeInteger(o.head.time) || o.at - o.head.time > STUCK_MS || o.head.time - o.at > STUCK_MS) return false;
    var last = o.blocks[o.blocks.length - 1];
    if (!last || last.h !== o.head.height) return false;
    for (var i = 0; i < o.blocks.length; i++) if (!isAddr(o.blocks[i].signer) || !Number.isSafeInteger(o.blocks[i].h)) return false;
    return true;
  }
  // { v, at, head: { height, id, time }, blocks: [{ h, signer, time }] oldest first } or null.
  function live() {
    var now = Date.now();
    if (!ON.live || !realFetch || now < liveDownUntil) return Promise.resolve(null);
    if (liveVal && now - liveAt < LIVE_REUSE_MS) return Promise.resolve(goodLive(liveVal, now) ? liveVal : null);
    if (liveP) return liveP;
    liveP = realFetch(LIVE, { cache: "no-cache", credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (o) {
      liveAt = Date.now();
      if (goodLive(o, liveAt)) { liveVal = o; return o; }
      liveVal = null; liveDownUntil = Date.now() + 60000;   // old or broken: read the chain for a minute, then look again
      return null;
    }, function () { liveDownUntil = Date.now() + 60000; return null; }).then(function (v) { liveP = null; return v; });
    return liveP;
  }

  window.KGData = { on: { mirror: ON.mirror, live: ON.live }, mirrorUrl: mirrorUrl, questionBranch: questionBranch, live: live, rpcs: RPCS.slice() };
})();
