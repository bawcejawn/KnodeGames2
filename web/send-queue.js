/* One send at a time (M-891).
 *
 * Why: every transaction carries the account's next "nonce" (a counter the chain keeps for each wallet), read from the
 * chain when the transaction is built. When a player taps several answers quickly, the second one is built before the
 * first is in a block, so both carry the same nonce and the chain refuses the second: "invalid account nonce".
 *
 * What this does:
 *  1. Sends wait in line: the next one starts only after the one before it has finished (it is in a block, or failed).
 *  2. A send refused for its nonce is tried once more, a few seconds later, so it is built again with a fresh nonce.
 *     (A refused transaction was never included, so trying again can't send it twice.) Any other error is not retried.
 *  3. Each send reports its state: "waiting" (in line), "sending", "retrying", "done" or "failed".
 *  4. plainError(message) turns the errors a player can meet here into plain words.
 *
 * Usage (a page): const Q = KGSendQueue.create({ onState: (key, state) => … });
 *                 await Q.run(key, (attempt) => KWallet.send(label, ops));   // attempt is 1, then 2 on the retry
 * Loads as a plain script: window.KGSendQueue (the tests run it in a stand-in window).
 */
(function (root) {
  "use strict";
  var RETRY_MS = 6000;   // about two blocks: the earlier transaction is in a block by then, so the nonce has moved on

  function text(e) { return String((e && e.message) || e || ""); }
  /** Refused because of the account's transaction counter (two sends built at once, or one built before the last landed). */
  function isNonceError(e) { return /\bnonce\b/i.test(text(e)); }

  function create(opts) {
    opts = opts || {};
    var wait = opts.wait || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var retryMs = Number.isFinite(opts.retryMs) ? opts.retryMs : RETRY_MS;
    var onState = typeof opts.onState === "function" ? opts.onState : function () {};
    var tail = Promise.resolve(), pending = 0;
    function say(key, state) { try { onState(key, state); } catch (_) { /* a display error never stops a send */ } }

    function run(key, task) {
      pending++;
      say(key, "waiting");
      var p = tail.then(async function () {
        say(key, "sending");
        try {
          var out;
          try { out = await task(1); }
          catch (e) {
            if (!isNonceError(e)) throw e;
            say(key, "retrying");
            await wait(retryMs);
            out = await task(2);
          }
          say(key, "done");
          return out;
        } catch (e) {
          say(key, "failed");
          throw e;
        } finally { pending--; }
      });
      tail = p.catch(function () {});   // the line keeps moving after a failure
      return p;
    }
    return { run: run, pending: function () { return pending; } };
  }

  /** Plain words for the errors a player can meet while sending. Unknown text is passed back unchanged. */
  function plainError(msg) {
    var m = text(msg);
    if (/\bnonce\b/i.test(m)) return "your last answer was still being saved, so this one didn't go through. Wait a few seconds and tap it again.";
    if (/failed to fetch|networkerror|network request failed|load failed|timed? ?out|ECONN|ENOTFOUND/i.test(m)) return "the network didn't answer just now. Check your connection and tap it again.";
    return null;
  }

  var api = { create: create, isNonceError: isNonceError, plainError: plainError, RETRY_MS: RETRY_MS };
  root.KGSendQueue = api;
})(window);
