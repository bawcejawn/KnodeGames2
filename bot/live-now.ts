/**
 * #79 (D-1115) live bars: now.json, "who's ahead right now", from the VHP Ruler's public hourly files only.
 *
 * Reads vhp-data p/producers.json (each producer's VHP share, ppm) and the last 24 hour files h/<n>.json (the signer of
 * every block in that 1,200-block hour). Writes, per producer, the blocks signed in each of those hours, so any page can
 * add up its own window (a VS day, a Survivor day, a 6-hour race leg, Last Node's finished hours) and compare it with
 * share × blocks ("expected"). Display only: an estimate a page labels "updated <time>"; final results still come from
 * the Ruler card. No node reads, no key, no money. Run hourly by .github/workflows/live-now.yml, published alone to live-data.
 *
 *   npm run live-now -- <outDir>          (VHP_DATA_URL overrides the vhp-data base URL, for tests)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOURS = 24, HOUR_BLOCKS = 1200;
const ADDR = /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/;
const BASE = process.env.VHP_DATA_URL || "https://raw.githubusercontent.com/bawcejawn/KnodeGames2/vhp-data/";

type Hour = { n: number; from: number; to: number; addrs: string[]; sig: number[] };

/** now.json from the producers file and the hour files (any order; missing hours are left out). */
export function buildNow(producers: any, hours: Hour[], now: number) {
  const asOfBlock = Number(producers?.asOfBlock);
  if (!Number.isInteger(asOfBlock) || asOfBlock <= 0) throw new Error("producers.json has no asOfBlock");
  const hs = hours.filter((h) => h && Number.isInteger(h.n) && h.from === h.n * HOUR_BLOCKS && h.to === h.from + HOUR_BLOCKS - 1 && h.to <= asOfBlock
    && Array.isArray(h.addrs) && Array.isArray(h.sig)).sort((a, b) => a.n - b.n).slice(-HOURS);
  const share = new Map<string, number>();
  for (const p of producers.producers || []) if (ADDR.test(p?.a)) share.set(p.a, Math.max(0, Math.min(1e6, Number(p.share) || 0)));
  const counts = new Map<string, number[]>();
  const row = (a: string) => { let r = counts.get(a); if (!r) { r = new Array(hs.length).fill(0); counts.set(a, r); } return r; };
  for (const a of share.keys()) row(a);
  hs.forEach((h, i) => { for (const s of h.sig) { const a = h.addrs[s]; if (Number.isInteger(s) && ADDR.test(a)) row(a)[i]++; } });
  const list = [...counts].map(([a, blocks]) => ({ a, share: share.get(a) ?? 0, blocks }))
    .sort((x, y) => y.blocks.reduce((s, b) => s + b, 0) - x.blocks.reduce((s, b) => s + b, 0) || (x.a < y.a ? -1 : 1));
  return { v: 1, updated: new Date(now).toISOString(), asOfBlock, hourBlocks: HOUR_BLOCKS, hours: hs.map((h) => ({ n: h.n, from: h.from, to: h.to })), producers: list };
}

/** The file's shape, or the first thing wrong with it ("" = fine). The publish job checks the same rules. */
export function checkNow(j: any): string {
  if (!j || j.v !== 1 || typeof j.updated !== "string" || !Number.isFinite(Date.parse(j.updated))) return "head";
  if (!Number.isInteger(j.asOfBlock) || j.asOfBlock <= 0 || j.hourBlocks !== HOUR_BLOCKS) return "asOfBlock";
  if (!Array.isArray(j.hours) || j.hours.length < 1 || j.hours.length > HOURS) return "hours";
  for (let i = 0; i < j.hours.length; i++) {
    const h = j.hours[i];
    if (!h || Object.keys(h).join() !== "n,from,to" || h.from !== h.n * HOUR_BLOCKS || h.to !== h.from + HOUR_BLOCKS - 1 || h.to > j.asOfBlock) return "hour";
    if (i && h.n <= j.hours[i - 1].n) return "hour order";
  }
  if (!Array.isArray(j.producers) || j.producers.length > 200) return "producers";
  const seen = new Set<string>();
  for (const p of j.producers) {
    if (!p || Object.keys(p).join() !== "a,share,blocks" || !ADDR.test(p.a) || seen.has(p.a)) return "producer";
    seen.add(p.a);
    if (!Number.isInteger(p.share) || p.share < 0 || p.share > 1e6) return "share";
    if (!Array.isArray(p.blocks) || p.blocks.length !== j.hours.length || !p.blocks.every((b: any) => Number.isInteger(b) && b >= 0 && b <= HOUR_BLOCKS)) return "blocks";
  }
  for (let i = 0; i < j.hours.length; i++) if (j.producers.reduce((s: number, p: any) => s + p.blocks[i], 0) > HOUR_BLOCKS) return "hour total";
  return "";
}

async function getJson(url: string): Promise<any> {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url).catch(() => null);
    if (r && r.ok) return r.json();
    if (r && r.status === 404) return null;
    await new Promise((res) => setTimeout(res, 2000 * (t + 1)));
  }
  throw new Error(`couldn't read ${url}`);
}

export async function run(out: string, now = Date.now()) {
  const producers = await getJson(BASE + "p/producers.json");
  if (!producers) throw new Error("no p/producers.json on vhp-data");
  const last = Math.floor((Number(producers.asOfBlock) + 1) / HOUR_BLOCKS) - 1;   // the newest hour that has ended
  const hours: Hour[] = [];
  for (let n = last; n > last - HOURS; n--) { const h = await getJson(`${BASE}h/${n}.json`); if (h) hours.push(h); }
  const j = buildNow(producers, hours, now);
  const bad = checkNow(j);
  if (bad) throw new Error(`now.json failed its own check: ${bad}`);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "now.json"), JSON.stringify(j));
  console.log(`now.json: ${j.hours.length} hours to block ${j.asOfBlock}, ${j.producers.length} producers.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) { console.error("usage: live-now <outDir>"); process.exit(2); }
  run(out).catch((e) => { console.error(`::error::${e?.message ?? e}`); process.exit(1); });
}
