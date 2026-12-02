// Speed (Wed 2 Dec): add ?v=<commit> to same-site file links in each published page, at build time.
// Why: GitHub Pages sends every file with a 10-minute cache. A Cloudflare rule (claude/speed/CACHE-PLAN-NOTE-2026-11-30.md)
// may keep a file for 30 days ONLY when its request carries ?v=, so a new publish (a new ?v=) is always a new file and
// nothing can go stale. Source pages in web/ are not changed; only the published copy is.
// Left as they are: outside URLs, data:/#/mailto: links, .html links, anything that already has a "?", font files (the
// stylesheet fetches them by plain name, so a versioned preload would download them twice), and module scripts and
// their modulepreload hints (other modules import them by plain name; two names would load two copies).
//   import { addVersion } from "./cache-version.mjs";  addVersion(html, "a1b2c3d") -> html
const EXT = /\.(js|css|svg|png|webp|ico)$/;
const TAG = /<(script|link|img)\b[^>]*>/g;

export function addVersion(html, v) {
  if (!/^[0-9a-f]{7}$/.test(v)) throw new Error(`cache-version: bad version "${v}"`);
  return html.replace(TAG, (tag, name) => {
    if (name === "script" && / type="module"/.test(tag)) return tag;
    if (name === "link" && / rel="modulepreload"/.test(tag)) return tag;
    return tag.replace(/ (src|href)="([^"]*)"/, (whole, attr, url) => {
      if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url) || url.includes("?") || !EXT.test(url)) return whole;
      return ` ${attr}="${url}?v=${v}"`;
    });
  });
}

// The version for this build: GITHUB_SHA in Actions, else the local commit.
export async function buildVersion(root) {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  const { execFileSync } = await import("node:child_process");
  try { return execFileSync("git", ["-C", root, "rev-parse", "--short=7", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return "0000000"; }   // not a git checkout (a test copy): any fixed version is fine there
}
