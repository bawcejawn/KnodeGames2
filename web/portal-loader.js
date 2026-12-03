/* Knode Games: loader for the mobile-wallet connection (Portal, D-1072). Loads one self-hosted WalletConnect client
 * file on demand. No page loads this file yet: the connect screens and the signing code come in later PRs, after the
 * real-phone test and Vault's and Security's looks. Nothing here talks to a wallet, signs, or sends.
 * Rules it keeps (Security P-2, P-5, P-6, P-7; Vault 4, 6):
 *   - exact version, our own copy under web/vendor/, checked by a hash in the script tag (and again in a test);
 *   - no inline script, no eval added; telemetry is switched off in the client options;
 *   - the project id is public; it is the only id in the code, and the allowed domain is set in the WalletConnect dashboard;
 *   - disconnect clears every WalletConnect key kept in this browser. */
(() => {
  "use strict";
  const FILE = "vendor/walletconnect-sign-client-2.26.1.js";
  const SRI = "sha384-HzyFH/YeoWsPaVyS56cbavD7XHJHciknJ+T78eENtr/TetgDKwNZiueFj4VwATQk";
  const PROJECT_ID = "3450f4e88807ee3ac810201924215583"; // public (WalletConnect/Reown); allowed domain: knodegames.com only
  // The mainnet chain id and the method names are pinned after the first real-phone test (Vault rule 4); until then null.
  const CHAIN = null;
  // Hosts a page needs in connect-src only on pages that open the connect sheet (added with that sheet, never before).
  const HOSTS = ["https://relay.walletconnect.com", "https://relay.walletconnect.org", "wss://relay.walletconnect.com", "wss://relay.walletconnect.org", "https://rpc.walletconnect.com", "https://rpc.walletconnect.org"];
  let pending = null;

  /** Load the client once; resolves with { SignClient }. Rejects with a plain error if the file cannot be loaded. */
  function load() {
    if (window.KWC && window.KWC.SignClient) return Promise.resolve(window.KWC);
    if (pending) return pending;
    pending = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = FILE; s.integrity = SRI; s.crossOrigin = "anonymous"; s.async = true;
      s.onload = () => (window.KWC && window.KWC.SignClient ? resolve(window.KWC) : reject(new Error("The phone-wallet file did not start.")));
      s.onerror = () => { pending = null; s.remove(); reject(new Error("The phone-wallet file did not load.")); };
      document.head.appendChild(s);
    });
    return pending;
  }

  /** Remove every WalletConnect key this browser keeps (sessions, pairings, keys). Safe to call at any time. */
  function clear() {
    try {
      const ls = window.localStorage;
      for (const k of Object.keys(ls)) if (/^(wc@2|WCM_|W3M_|@w3m)/.test(k)) ls.removeItem(k);
    } catch { /* storage blocked: nothing to clear */ }
    try { window.indexedDB.deleteDatabase("WALLET_CONNECT_V2_INDEXED_DB"); } catch { /* none */ }
  }

  /** Options for SignClient.init: public id, our own page as the app, no telemetry. */
  function clientOptions() {
    return { projectId: PROJECT_ID, telemetryEnabled: false, metadata: { name: "Knode Games", description: "Free and staked prediction games on Koinos", url: "https://knodegames.com", icons: [] } };
  }

  window.KPortal = { load, clear, clientOptions, FILE, SRI, HOSTS, get CHAIN() { return CHAIN; } };
})();
