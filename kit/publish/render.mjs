// Shared Game Kit: renders the kit games' record and publish jobs for one data branch (design §A, GAME_KIT.md §1).
// The publish job runs NO repository code: it runs kit/publish/check.inline.mjs copied here byte for byte (a heredoc),
// with the games' settings as a literal. tools/kit-render-workflows.mjs writes the result between markers in the
// workflow; a test fails if the committed workflow differs from what this renders.
import fs from "node:fs";
import { DATA_BRANCHES, JOB_WAIT_MS } from "./check.inline.mjs";

export const BEGIN = "  # ── BEGIN kit-rendered jobs (tools/kit-render-workflows.mjs; edit kit/, never these lines) ──";
export const END = "  # ── END kit-rendered jobs ──";
export const HEREDOC = "KIT_CHECK_INLINE";
/** Audit AB-058: the seal lines every publish job runs before it writes its tree (the same text in race.yml, games.yml,
 *  golf.yml and combo.yml; tests/audit/results-seal.test.mjs checks every copy). */
export const SEAL_SH = fs.readFileSync(new URL("./results-seal.sh", import.meta.url), "utf8").replace(/\n$/, "");
const CHECKOUT = "actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0";
const NODE = "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0";
const UP = "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2";
const DOWN = "actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4.3.0";

/** Phase 1b (G3, the Ruler chat 11–12 Nov): a ruler game's cards are rebuilt in the publish job by the WHOLE vhp_ruler.py,
 *  embedded byte for byte (as vhp-ruler.yml and race.yml embed it; a test keeps the copy equal), plus this small glue
 *  (also embedded, never read from the checkout). For each file the run would publish that isn't already published
 *  byte for byte (a W<week>.json or inputs/W<week>.json), it rebuilds every listed card from the published vhp-data
 *  (make_card + score_card + card_json, the game's settings as listed) and writes the sha256 values that match to
 *  $KIT_CARDS_DIR/<slug>.json; the check then holds any file whose cards aren't all there. Already-published files
 *  aren't rebuilt again, so data pruned later (VHP_KEEP_DAYS) never holds an old final. */
export const RULER_HEREDOC = "KIT_RULER_PY", GLUE_HEREDOC = "KIT_CARDS_PY";
export const KIT_CARDS_PY = `import sys, os, json, hashlib, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vhp_ruler as V
data, ind, pubd, outp = sys.argv[1:5]
def names(d):
    out = []
    if os.path.isdir(d):
        out += [f for f in sorted(os.listdir(d)) if re.fullmatch(r"W([0-9]{3}|[1-9][0-9]{3})[.]json", f)]
    i = os.path.join(d, "inputs")
    if os.path.isdir(i):
        out += ["inputs/" + f for f in sorted(os.listdir(i)) if re.fullmatch(r"W(0|[1-9][0-9]{0,3})[.]json", f)]
    # Rolling rounds (R-5): a schedule file's cards (the line, a roster) are rebuilt like an inputs file's
    sd = os.path.join(d, "schedule")
    if os.path.isdir(sd) and not os.path.islink(sd):
        out += ["schedule/" + f for f in sorted(os.listdir(sd)) if re.fullmatch(r"r[0-9]{5}[.]json", f)]
    # KG parts v1: a parts week's cards are in its wk part (extra.opt.cards)
    if os.path.isdir(d):
        for w in sorted(os.listdir(d)):
            wd = os.path.join(d, w)
            if re.fullmatch(r"W([0-9]{3}|[1-9][0-9]{3})", w) and os.path.isdir(wd) and not os.path.islink(wd):
                out += [w + "/" + f for f in sorted(os.listdir(wd)) if re.fullmatch(r"wk[.][0-9a-f]{12}[.]json", f)]
    return out
HEX = re.compile(r"[0-9a-f]{64}")
def entries(j):
    """A file's cards, only if the file is well formed: a dict whose cards is a list of [settings dict, sha256] with no
    sha256 twice (the check holds anything else; nothing from a malformed file is rebuilt)."""
    if isinstance(j, dict) and j.get("kgparts") == 1:
        o = j.get("extra", {}).get("opt") if isinstance(j.get("extra"), dict) else None
        try:
            j = json.loads(o) if isinstance(o, str) else None
        except ValueError:
            j = None
    if not isinstance(j, dict) or not isinstance(j.get("cards"), list):
        return None
    seen, out = set(), []
    for x in j["cards"]:
        if not (isinstance(x, list) and len(x) == 2 and isinstance(x[0], dict) and isinstance(x[1], str) and HEX.fullmatch(x[1])):
            return None
        if x[1] in seen:
            return None
        seen.add(x[1]); out.append((x[0], x[1]))
    return out
refs = {}
for rel in names(ind):
    p, q = os.path.join(ind, rel), os.path.join(pubd, rel)
    if os.path.islink(p) or not os.path.isfile(p):
        continue
    raw = open(p, "rb").read()
    if os.path.isfile(q) and open(q, "rb").read() == raw:
        continue
    try:
        j = json.loads(raw)
    except ValueError:
        continue
    for s, h in entries(j) or []:
        # #G-24 G24-1: every entry is rebuilt against ITS OWN settings: the key is the pair, never the sha256 alone.
        refs[json.dumps([s, h], sort_keys=True, separators=(",", ":"))] = (s, h)
ok, bad, to = [], {}, None
# #G-78 G78-4: the last block of the ruler data this job read, so the check can refuse a week file's vhpTo past it
try:
    L, _ = V.load_ledger(data)
    to = int(L.to)
except Exception:
    L = None
if refs and L is None:
    L, _ = V.load_ledger(data)
if refs:
    for key, (s, h) in sorted(refs.items()):
        try:
            V.check_settings(s)
            card = V.make_card(L, s["game"], s["round"], s["window"], int(s["c"]), s["ownRule"], s["paying"], s["pooled"], s["minK"], s["poolRule"], mode=s.get("mode"), include=s.get("include"), version=s.get("version", V.RULE_VERSION))
            got = hashlib.sha256(V.card_json(V.score_card(L, card)).encode("utf-8")).hexdigest()
            if got == h:
                ok.append([s, h])
            else:
                bad[key] = "the ruler's data gives " + got
        except Exception as e:
            bad[key] = str(e)[:200]
os.makedirs(os.path.dirname(outp), exist_ok=True)
with open(outp, "w") as fh:
    json.dump({"ok": ok, "bad": bad}, fh, sort_keys=True)
# #G-78 G78-4: the data's last block, beside it (the check refuses a week file's vhpTo past it)
with open(outp[:-5] + ".to.json" if outp.endswith(".json") else outp + ".to.json", "w") as fh:
    json.dump({"to": to}, fh)
print("%d card(s) rebuilt, %d differ or failed" % (len(ok), len(bad)))
`;
/** The publish job's ruler step: vhp-data read-only, then vhp_ruler.py and the glue written from the workflow itself. */
const RULER_STEP = (ruler) => `      - name: Take the ruler's data and code (vhp-data read-only; vhp_ruler.py embedded, no repository code)
        run: |
          set -euo pipefail
          git init -q "$RUNNER_TEMP/vhp-data"
          if git -C "$RUNNER_TEMP/vhp-data" fetch -q --depth 1 "https://github.com/\${GITHUB_REPOSITORY}.git" vhp-data 2>/dev/null; then
            git -C "$RUNNER_TEMP/vhp-data" checkout -q FETCH_HEAD
          else
            echo "::error::vhp-data couldn't be fetched: ruler games' new files are held this run"
          fi
          mkdir -p "$RUNNER_TEMP/ruler-code" "$RUNNER_TEMP/kit-cards"
          cat > "$RUNNER_TEMP/ruler-code/vhp_ruler.py" <<'${RULER_HEREDOC}'
${ind("# BEGIN vhp_ruler.py\n" + ruler.replace(/\n$/, "") + "\n# END vhp_ruler.py", 10)}
          ${RULER_HEREDOC}
          cat > "$RUNNER_TEMP/ruler-code/kit_cards.py" <<'${GLUE_HEREDOC}'
${ind(KIT_CARDS_PY.replace(/\n$/, ""), 10)}
          ${GLUE_HEREDOC}
`;

/** vhp_ruler.py as the publish job embeds it, checked like the kit's own script. */
export function rulerPy(root) {
  const src = fs.readFileSync(new URL("ruler/vhp_ruler.py", root), "utf8");
  if (src.includes("${{")) throw new Error("vhp_ruler.py may not contain an Actions expression");
  for (const m of [RULER_HEREDOC, GLUE_HEREDOC]) if (src.split("\n").some((l) => l.trim() === m)) throw new Error(`vhp_ruler.py may not contain a line "${m}"`);
  return src;
}

/** The check script exactly as the publish job runs it: the kit's file, then one line that runs it. */
export const TRAILER = "\nmain();\n";
export function inlineScript(root) {
  const src = fs.readFileSync(new URL("kit/publish/check.inline.mjs", root), "utf8");
  // KG parts v1: kit/parts byte for byte, as a data: module (it too imports only node:fs, node:path and node:crypto).
  const parts = fs.readFileSync(new URL("kit/parts/parts.inline.mjs", root), "utf8");
  if (/^\s*import\s.+from\s+["'](?!node:(fs|path|crypto)["'])/m.test(parts) || /\bimport\s*\(/.test(parts)) throw new Error("parts.inline.mjs may import only node:fs, node:path and node:crypto");
  if (/^\s*import\s.+from\s+["'](?!node:(fs|path|crypto)["'])/m.test(src)) throw new Error("check.inline.mjs may import only node:fs, node:path and node:crypto");
  if (src.includes("${{")) throw new Error("check.inline.mjs may not contain an Actions expression");
  if (src.split("\n").some((l) => l.trim() === HEREDOC)) throw new Error(`check.inline.mjs may not contain a line "${HEREDOC}"`);
  return PARTS_PREFIX(parts) + src + TRAILER;
}
/** The line before the check that loads the embedded kit/parts (base64, so its bytes pass through unchanged). */
export const PARTS_PREFIX = (parts) => `globalThis.__KITPARTS = await import("data:text/javascript;base64,${Buffer.from(parts, "utf8").toString("base64")}");\n`;

const ind = (s, n) => s.split("\n").map((l) => (l ? " ".repeat(n) + l : l)).join("\n");

/** The kit's own workflow file for the kit games of a hand-written host workflow (Mon 16 Nov 2026: games.yml passed
 *  GitHub's 500 KB limit with the kit block inside it, and every run failed at startup). */
export const kitFileName = (host) => {
  if (!/^[a-z][a-z0-9-]*\.yml$/.test(host)) throw new Error(`bad host workflow file ${host}`);
  return `kit-${host}`;
};
/** The whole kit workflow file: a header, then the kit block. Its own hourly time, KIT_CRON, ten minutes after the host's
 *  :47; it has its own queue (`<host group>-kit`, M-950 / AB-072): the host and the kit may run at the same time, and
 *  each publish job retries a refused push on the new tip, keeping the other's folders (#164, #165).
 *  No workflow_run and no actions: write (audit L-9 and bot/workflow.test.ts forbid both). */
export const KIT_CRON = "27,57 * * * *";   // twice an hour (D-355): a game whose schedule file must be written in a 78-minute window gets 2 chances, not 1
export function renderKitFile({ host, hostName, group, block }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9 ()&.,!+-]{1,63}$/.test(hostName)) throw new Error(`bad host workflow name ${JSON.stringify(hostName)}`);
  if (!/^[a-z][a-z0-9-]{1,63}$/.test(group)) throw new Error(`bad concurrency group ${group}`);
  return `# GENERATED by tools/kit-render-workflows.mjs (npm run kit:render): never edit by hand.
# The Shared Game Kit's jobs (.ai/standards/GAME_KIT.md) for the kit games of ${host} ("${hostName}"). They used to sit
# inside ${host}; GitHub refuses a workflow file over 500 KB, so the kit has its own file (Mon 16 Nov 2026).
# It runs twice an hour, at :27 and :57 (D-355), in its own queue (${group}), so a long kit run never delays ${host};
# both publish jobs retry a refused push on the new tip (M-950, AB-072).
# To run it by hand: Actions -> this workflow -> Run workflow (main).
name: ${q(`${hostName} (kit games)`)}

on:
  schedule:
    - cron: "${KIT_CRON}"     # twice an hour (D-355); :57 is ten minutes after ${host} (:47); its own queue, so it may run beside it
  workflow_dispatch: {}

concurrency:
  group: ${group}
  cancel-in-progress: false

permissions:
  contents: read

jobs:
${block}`;
}

/** A YAML-safe quoted string (names are validated too, KC-14). */
const q = (s) => JSON.stringify(String(s));
const up = (slug) => slug.toUpperCase().replace(/-/g, "_");
// A game's budget is at most 20 min (tools/game-manifest.mjs BUDGET_MAX); a read started just before the end can take
// ~4 min more (6 tries), and checkout, setup-node, npm ci and the fetch ~3: 20 + 4.1 + 3 ≤ 30 (#B-12 NK-15).
export const RECORD_TIMEOUT_MIN = 30;
export const SETUP_MIN = 3;
// The hand-written jobs publish-kit waits for may take at most this long (record + publish), so a kit game's files are
// checked within the publish check's JOB_WAIT_MS of its record job's start (#B-12 NK-11). kitGames refuses more.
export const LEGACY_WAIT_MAX_MIN = JOB_WAIT_MS / 60000 - 5;
export const PUBLISH_KIT_TIMEOUT_MIN = 10;
/** KIT-MIGRATION-PLAN §3 (part 2): a game with "shadow": true in game.json records as usual but publishes ONLY here, a
 *  branch nothing reads (no page, no bot, no vault payout). It is not a data branch (DATA_BRANCHES, KC-23) and can't be one. */
export const SHADOW_BRANCH = "kit-shadow";
export const SHADOW_TIMEOUT_MIN = 10, COMPARE_TIMEOUT_MIN = 15, COMPARE_KEEP_DAYS = 30;
/** The week-file name in the shell's [[ =~ ]] tests: the check's own rule (W004 … W999, W1000 … W9999; NK-20). */
const WEEK_SH = "W([0-9]{3}|[1-9][0-9]{3})";

/** The fetch of last run's files for ONE game (a public branch, read without a token; allow-listed names only). */
/** Phase 1b: the VHP ruler's published data (public branch vhp-data, read without a token), for a vhpData game. Read-only:
 *  the recorder loads and checks it with the ruler's own checks (kit/recorder/sources/vhp-ruler.ts); a failed fetch
 *  leaves the folder empty, so the game's ruler rounds stay pending this run (never a guess). */
const VHP_FETCH = `      - name: Take the ruler's data (vhp-data, read-only)
        run: |
          set -euo pipefail
          git init -q "$RUNNER_TEMP/vhp-data"
          if git -C "$RUNNER_TEMP/vhp-data" fetch -q --depth 1 "https://github.com/\${GITHUB_REPOSITORY}.git" vhp-data 2>/dev/null; then
            git -C "$RUNNER_TEMP/vhp-data" checkout -q FETCH_HEAD
          else
            echo "::warning::vhp-data couldn't be fetched this run"
          fi`;

function fetchStep(branch, slug, dest = "prev", label = `Take ${slug}'s last files`) {
  return `      - name: ${label}
        run: |
          set -euo pipefail
          P="$RUNNER_TEMP/${dest}"; mkdir -p "$P/vault" "$P/inputs" "$P/schedule"
          if git fetch -q --depth 1 "https://github.com/\${GITHUB_REPOSITORY}.git" ${branch} 2>/dev/null; then
            { git ls-tree --name-only FETCH_HEAD:${slug} 2>/dev/null || true; } | while IFS= read -r f; do
              if [[ "$f" =~ ^(board|alltime|health|${WEEK_SH})\\.json$ ]]; then git show "FETCH_HEAD:${slug}/$f" > "$P/$f"; fi
              # KG parts v1: a parts week's folder (manifest, parts, p/ shards)
              if [[ "$f" =~ ^${WEEK_SH}$ ]]; then
                mkdir -p "$P/$f/p"
                { git ls-tree -r --name-only "FETCH_HEAD:${slug}/$f" 2>/dev/null || true; } | while IFS= read -r x; do
                  if [[ "$x" =~ ^(manifest|(wk|d[1-7]|r[0-9]{3,5})[.][0-9a-f]{12}|p/[0-9a-f]{1,2}[.][0-9a-f]{12})\\.json$ ]]; then git show "FETCH_HEAD:${slug}/$f/$x" > "$P/$f/$x"; fi
                done
                rmdir "$P/$f/p" 2>/dev/null || true
              fi
            done
            { git ls-tree --name-only FETCH_HEAD:${slug}/vault 2>/dev/null || true; } | while IFS= read -r f; do
              if [[ "$f" =~ ^((HOLD-|RELEASE-)?W(0|[1-9][0-9]{0,3}))\\.json$ ]]; then git show "FETCH_HEAD:${slug}/vault/$f" > "$P/vault/$f"; fi
            done
            { git ls-tree --name-only FETCH_HEAD:${slug}/inputs 2>/dev/null || true; } | while IFS= read -r f; do
              if [[ "$f" =~ ^W(0|[1-9][0-9]{0,3})\\.json$ ]]; then git show "FETCH_HEAD:${slug}/inputs/$f" > "$P/inputs/$f"; fi
            done
            # Rolling rounds: the published schedule files (write-once)
            { git ls-tree --name-only FETCH_HEAD:${slug}/schedule 2>/dev/null || true; } | while IFS= read -r f; do
              if [[ "$f" =~ ^r[0-9]{5}\\.json$ ]]; then git show "FETCH_HEAD:${slug}/schedule/$f" > "$P/schedule/$f"; fi
            done
          else
            set +e; git ls-remote --exit-code --heads "https://github.com/\${GITHUB_REPOSITORY}.git" refs/heads/${branch} >/dev/null 2>&1; rc=$?; set -e
            if [ "$rc" -ne 2 ]; then echo "::error::The ${branch} branch could not be fetched (git ls-remote exit $rc). Nothing recorded this run."; exit 1; fi
            echo "No ${branch} branch yet."
          fi
          touch "$P/.fetched"`;
}

/** Part 2 (shadow): the names a shadow run may write, the same allow-list publish-kit's push uses (one game's folder). */
const SHADOW_NAME_SH = `(board|live|alltime|${WEEK_SH})|vault/(HOLD-|RELEASE-)?W(0|[1-9][0-9]{0,3})|inputs/W(0|[1-9][0-9]{0,3})|schedule/r[0-9]{5}|${WEEK_SH}/(manifest|(wk|d[1-7]|r[0-9]{3,5})[.][0-9a-f]{12}|p/[0-9a-f]{1,2}[.][0-9a-f]{12})`;

/** The alerts kit-alerts adds when a game shadows: failing is what emails the owner (as for the other kit alerts). */
const SHADOW_ALERTS = `      - name: Alert on a shadow publish that didn't finish
        if: \${{ needs.publish-shadow.result == 'failure' || needs.publish-shadow.result == 'cancelled' }}
        run: |
          echo "::error::The shadow publish (branch ${SHADOW_BRANCH}) failed or was cancelled: see publish-shadow. Nothing live is affected."
          exit 1
      - name: Alert on a shadow week that differs from the live files
        if: \${{ needs.kit-compare.result == 'failure' }}
        run: |
          echo "::error::A shadowing game's kit files differ from its live files: see kit-compare (one line per difference) and its report artifact."
          exit 1
`;

/**
 * Part 2 (KIT-MIGRATION-PLAN §3, claude/architecture/KIT-SHADOW-PART2-DESIGN-2026-12-01.md): two jobs for the games with
 * "shadow": true.
 * - publish-shadow puts each shadow game's files on SHADOW_BRANCH under <slug>/. It holds NO secret (no seal key), runs
 *   no repository code, writes only allow-listed names inside the game's own folder, and never touches a data branch.
 * - kit-compare runs `npm run kit:compare` (read-only, contents: read, no secret) on each shadow game's final files
 *   against the same game's live files, keeps the reports COMPARE_KEEP_DAYS days, and fails on any difference.
 */
function shadowJobs({ branch, shadows, job, art }) {
  const slugs = shadows.map((g) => g.slug).join(" ");
  const downloads = shadows.map((g) => `      - uses: ${DOWN}
        if: \${{ needs.${job(g)}.outputs.files != '0' && needs.${job(g)}.outputs.files != '' }}
        continue-on-error: true
        with:
          name: ${art(g)}
          path: \${{ runner.temp }}/incoming/${g.slug}`).join("\n");
  const ran = shadows.map((g) => `needs.${job(g)}.result == 'success'`).join(" || ");
  return `
  publish-shadow:
    # Shadow games only (${shadows.map((g) => g.name).join(", ")}): their files go to ${SHADOW_BRANCH}, which nothing reads.
    # No secret here: nothing is sealed, and no data branch is pushed.
    needs: [${shadows.map(job).join(", ")}]
    if: \${{ always() && github.ref == 'refs/heads/main' && (${ran}) }}
    runs-on: ubuntu-latest
    timeout-minutes: ${SHADOW_TIMEOUT_MIN}
    permissions:
      contents: write         # push the ${SHADOW_BRANCH} branch (never main, never a data branch)
    steps:
${downloads}
      - name: Push the shadow games' files to ${SHADOW_BRANCH} (no repository code)
        env:
          GH_TOKEN: \${{ github.token }}
          IN: \${{ runner.temp }}/incoming
        run: |
          set -euo pipefail
          if [ ! -d "$IN" ]; then echo "Nothing to publish."; exit 0; fi
          remote="https://x-access-token:\${GH_TOKEN}@github.com/\${GITHUB_REPOSITORY}.git"
          git init -q work && cd work
          git config user.name "knode-games-bot"; git config user.email "knode-games-bot@users.noreply.github.com"
          for try in 1 2 3; do
            parent=""
            if git fetch -q --depth 1 "$remote" ${SHADOW_BRANCH} 2>/dev/null; then
              parent=$(git rev-parse FETCH_HEAD); git read-tree FETCH_HEAD
            else
              set +e; git ls-remote --exit-code --heads "$remote" refs/heads/${SHADOW_BRANCH} >/dev/null 2>&1; rc=$?; set -e
              if [ "$rc" -ne 2 ]; then echo "::error::The ${SHADOW_BRANCH} branch could not be fetched (git ls-remote exit $rc): nothing published."; exit 1; fi
              git read-tree --empty
            fi
            n=0
            for g in ${slugs}; do
              [ -d "$IN/$g" ] || continue
              # A parts week written this run replaces its whole folder, as on the data branch.
              while IFS= read -r -d '' d; do
                git ls-files -z -- "$g/$(basename "$d")/" | xargs -0 -r git update-index --force-remove --
              done < <(find "$IN/$g" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/${WEEK_SH}' -print0)
              while IFS= read -r -d '' f; do
                rel="\${f#"$IN/$g/"}"
                if [[ ! "$rel" =~ ^(${SHADOW_NAME_SH})\\.json$ ]]; then echo "::warning::$g: not a kit file name, skipped: $rel"; continue; fi
                git update-index --add --cacheinfo "100644,$(git hash-object -w "$f"),$g/$rel"; n=$((n + 1))
              done < <(find "$IN/$g" -type f -print0 | sort -z)
            done
            tree=$(git write-tree)
            if [ -n "$parent" ] && [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then echo "No changes."; exit 0; fi
            commit=$(git commit-tree "$tree" \${parent:+-p "$parent"} -m "kit shadow: record $(date -u +%Y-%m-%dT%H:%MZ)")
            if git push -q "$remote" "$commit:refs/heads/${SHADOW_BRANCH}"; then echo "Published $n shadow file(s) to ${SHADOW_BRANCH}."; exit 0; fi
            sleep $((try * 5))
          done
          echo "::error::Couldn't push ${SHADOW_BRANCH} (3 tries): the next run tries again."; exit 1

  kit-compare:
    # Read-only: the shadow games' final files against the same games' live files on ${branch} (npm run kit:compare).
    needs: [publish-shadow]
    if: \${{ always() && github.ref == 'refs/heads/main' && needs.publish-shadow.result == 'success' }}
    runs-on: ubuntu-latest
    timeout-minutes: ${COMPARE_TIMEOUT_MIN}
    permissions:
      contents: read
    steps:
      - uses: ${CHECKOUT}
        with:
          ref: main
          persist-credentials: false
      - uses: ${NODE}
        with:
          node-version: 22
      - run: npm ci --no-audit --no-fund --ignore-scripts
      - name: Compare each shadow game with its live files
        run: |
          set -uo pipefail
          R="$RUNNER_TEMP/compare"; mkdir -p "$R/reports"
          repo="https://github.com/\${GITHUB_REPOSITORY}.git"
          git init -q "$R/git"
          if ! git -C "$R/git" fetch -q --depth 1 "$repo" ${branch}:refs/heads/live ${SHADOW_BRANCH}:refs/heads/shadow; then
            echo "::error::${branch} or ${SHADOW_BRANCH} could not be fetched: nothing compared this run."; exit 1
          fi
          bad=0
          for g in ${slugs}; do
            for side in live shadow; do
              mkdir -p "$R/$side"
              if git -C "$R/git" rev-parse -q --verify "$side:$g" >/dev/null; then git -C "$R/git" archive "$side" "$g" | tar -x -C "$R/$side"; else mkdir -p "$R/$side/$g"; fi
            done
            agreed=(); if [ -f "games/$g/agreed.txt" ]; then agreed=(--agreed "games/$g/agreed.txt"); fi
            npm run -s kit:compare -- "$g" "$R/live/$g" "$R/shadow/$g" --final-only "\${agreed[@]}" --report "$R/reports/$g.json" | sed "s/^$g: /::error::$g: /" || bad=1
          done
          exit $bad
      - uses: ${UP}
        if: \${{ always() }}
        with:
          name: kit-compare-\${{ github.run_id }}
          path: \${{ runner.temp }}/compare/reports/
          retention-days: ${COMPARE_KEEP_DAYS}
          if-no-files-found: ignore
`;
}

/**
 * The jobs for the kit games on one branch. games: [{ slug, name, enabledVar, cfg }] (cfg = manifest.publishConfig).
 * ONE record job per game, with its own timeout and its own artifact (KC-4, KC-13): a slow or broken game stops only
 * itself, and can't write another game's files. The publish job takes each game's files only from that game's artifact.
 */
export function renderJobs({ branch, games, script, ruler = null }) {
  if (!games.length) return `${BEGIN}\n${END}\n`;
  let vhpGames = games.filter((g) => g.cfg?.vhpData);
  if (vhpGames.length && typeof ruler !== "string") throw new Error("a ruler game (vhpData) needs vhp_ruler.py embedded in the publish job (G3)");
  if (!DATA_BRANCHES.includes(branch)) throw new Error(`not a data branch: ${branch} (KC-23)`);
  for (const g of games) {
    if (!/^[a-z][a-z0-9-]{1,23}$/.test(g.slug)) throw new Error(`bad slug ${g.slug}`);
    if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(g.enabledVar)) throw new Error(`bad variable ${g.enabledVar}`);
    if (!/^[A-Za-z0-9][A-Za-z0-9 ()&.,!+-]{1,39}$/.test(g.name)) throw new Error(`bad name ${JSON.stringify(g.name)} (KC-14)`);
  }
  const job = (g) => `record-${g.slug}`;
  // Part 2 (shadow): shadow games record like the others but never reach publish-kit (no data branch, no seal).
  const art = (g) => `${g.shadow ? SHADOW_BRANCH : `kit-${branch}`}-${g.slug}`;
  const all = games;
  games = games.filter((g) => !g.shadow);
  const shadows = all.filter((g) => g.shadow);
  if (!games.length) throw new Error("every kit game on this branch is a shadow: at least one game must publish (publish-kit and its alerts)");
  vhpGames = vhpGames.filter((g) => !g.shadow);
  const recordJobs = all.map((g) => `  ${job(g)}:
    name: ${q(`Record ${g.name} (kit)`)}
    if: \${{ vars.${g.enabledVar} == 'true' && github.ref == 'refs/heads/main' }}
    runs-on: ubuntu-latest
    timeout-minutes: ${RECORD_TIMEOUT_MIN}
    permissions:
      contents: read
    outputs:
      rc: \${{ steps.rec.outputs.rc }}
      files: \${{ steps.rec.outputs.files }}
    steps:
      - uses: ${CHECKOUT}
        with:
          ref: main
          persist-credentials: false
      - uses: ${NODE}
        with:
          node-version: 22
      - run: npm ci --no-audit --no-fund --ignore-scripts
${fetchStep(g.shadow ? SHADOW_BRANCH : branch, g.slug)}${(g.published ?? []).map((o) => "\n" + fetchStep(branch, o, `published-${o}`, `Take ${o}'s published files (read-only)`)).join("")}${g.cfg.vhpData ? "\n" + VHP_FETCH : ""}
      - name: Record
        id: rec
        # GitHub runs this as bash -e: the recorder's exit code is captured, never fatal, so the files it wrote (a HOLD
        # included) are always uploaded and outputs.rc always carries 0, 1 or 2 (#B-12 NK-1).
        run: |
          set -uo pipefail
          O="$RUNNER_TEMP/out"; rm -rf "$O"; mkdir -p "$O"
          rc=0; npm run kit -- ${g.slug} || rc=$?
          echo "rc=$rc" >> "$GITHUB_OUTPUT"
          if [ "$rc" -ne 0 ] && [ "$rc" -ne 1 ]; then rm -rf "$O"; mkdir -p "$O"; echo "rc $rc: a stop, nothing uploaded"; fi
          # M-538: how many files this run hands to publish-kit; 0 means no artifact, which publish-kit reports as a notice.
          echo "files=$(find "$O" -type f | wc -l | tr -d ' ')" >> "$GITHUB_OUTPUT"
        env:
          RPC: \${{ vars.RPC || 'https://koinos.armana.io' }}
          RPC_CHECK: \${{ vars.RPC_CHECK || 'https://api.koinosblocks.com' }}
          RPC_SPARE: \${{ vars.RPC_SPARE }}
          KIT_PREV: \${{ runner.temp }}/prev
          KIT_OUT: \${{ runner.temp }}/out
${(g.published ?? []).map((o) => `          KIT_PUBLISHED_${up(o)}: \${{ runner.temp }}/published-${o}\n`).join("")}${g.cfg.vhpData ? "          KIT_VHP_DATA: \${{ runner.temp }}/vhp-data\n" : ""}          # The owner's holds (GAME_KIT.md §3): weeks kept pending, and the one-off release of a held week ("<week>:<code>").
          ${up(g.slug)}_HOLD_WEEKS: \${{ vars.${up(g.slug)}_HOLD_WEEKS }}
          ${up(g.slug)}_RELEASE: \${{ vars.${up(g.slug)}_RELEASE }}
          ${up(g.slug)}_RESET_FROM_WEEK: \${{ vars.${up(g.slug)}_RESET_FROM_WEEK }}
      - uses: ${UP}
        if: \${{ steps.rec.outputs.rc == '0' || steps.rec.outputs.rc == '1' }}
        with:
          name: ${art(g)}
          path: \${{ runner.temp }}/out/
          retention-days: 1
          if-no-files-found: ignore`).join("\n\n");
  // M-538: a game whose recorder wrote 0 files (before its first week, a week still open) has no artifact: say so as a
  // notice instead of the download's "Artifact not found" error, so a real missing artifact stays an error.
  const downloads = games.map((g) => `      - name: No files from ${g.slug} this run
        if: \${{ needs.${job(g)}.outputs.files == '0' }}
        run: echo "::notice title=${g.slug}::nothing to publish this run (its recorder wrote 0 files)"
      - uses: ${DOWN}
        if: \${{ needs.${job(g)}.outputs.files != '0' && needs.${job(g)}.outputs.files != '' }}
        continue-on-error: true
        with:
          name: kit-${branch}-${g.slug}
          path: \${{ runner.temp }}/incoming/${g.slug}`).join("\n");
  const releaseEnv = games.map((g) => `          KIT_RELEASE_${up(g.slug)}: \${{ vars.${up(g.slug)}_RELEASE }}`).join("\n");
  const kitGames = JSON.stringify(games.map((g) => g.cfg));
  const ran = games.map((g) => `needs.${job(g)}.result == 'success'`).join(" || ");
  const stopped = all.map((g) => `(needs.${job(g)}.result == 'success' && needs.${job(g)}.outputs.rc != '0' && needs.${job(g)}.outputs.rc != '1') || needs.${job(g)}.result == 'failure' || needs.${job(g)}.result == 'cancelled'`).join(" || ");
  const owner = all.map((g) => `needs.${job(g)}.outputs.rc == '1'`).join(" || ");
  return `${BEGIN}
  # Games on the Shared Game Kit (.ai/standards/GAME_KIT.md): ${all.map((g) => g.name).join(", ")}. One record job per game
  # (its own timeout and artifact); each runs only when its own variable is on. The publish job runs no repository code.
${recordJobs}

  publish-kit:
    # This file and the hand-written host run in separate queues (M-950); if the host (or Last Node, Golf, Combo) pushed
    # ${branch} meanwhile, the push below is retried on the new tip with only the kit games' folders changed (#164).
    needs: [${games.map(job).join(", ")}]
    if: \${{ always() && github.ref == 'refs/heads/main' && (${ran}) }}
    runs-on: ubuntu-latest
    environment: seal           # SEC-01: RESULTS_SEAL_KEY lives in the "seal" environment, which only main may use
    timeout-minutes: ${PUBLISH_KIT_TIMEOUT_MIN}
    permissions:
      contents: write         # push the ${branch} branch (never main)
    steps:
${downloads}
      - uses: ${NODE}
        with:
          node-version: 22
${vhpGames.length ? RULER_STEP(ruler) : ""}      - name: Check and push the kit games' files (no repository code)
        env:
          KIT_CARDS_DIR: \${{ runner.temp }}/kit-cards
          GH_TOKEN: \${{ github.token }}
          # Audit AB-058: seals the vault results files and boards it publishes (kit/publish/results-seal.sh).
          RESULTS_SEAL_KEY: \${{ secrets.RESULTS_SEAL_KEY }}
          SEAL_BRANCH: ${branch}
          IN: \${{ runner.temp }}/incoming
          LIST: \${{ runner.temp }}/kit-publish.txt
          KIT_GAMES: '${kitGames}'
          CHECK_NOW_MS: ""      # the job's own clock, always (KC-29)
          # The owner's releases, read by the check itself: a recorder run can't release its own hold (KC-3).
${releaseEnv}
        run: |
          set -euo pipefail
          if [ ! -d "$IN" ]; then echo "Nothing to publish."; exit 0; fi
          remote="https://x-access-token:\${GH_TOKEN}@github.com/\${GITHUB_REPOSITORY}.git"
          PUB=$(mktemp -d)
          git init -q work && cd work
          git config user.name "knode-games-bot"; git config user.email "knode-games-bot@users.noreply.github.com"
          parent=""
          if git fetch -q --depth 1 "$remote" ${branch} 2>/dev/null; then
            parent=$(git rev-parse FETCH_HEAD); git read-tree FETCH_HEAD
            for g in ${games.map((g) => g.slug).join(" ")}; do
              mkdir -p "$PUB/$g/vault" "$PUB/$g/inputs" "$PUB/$g/schedule"
              { git ls-tree --name-only "$parent:$g" 2>/dev/null || true; } | while IFS= read -r f; do
                if [[ "$f" =~ ^(board|alltime|health|${WEEK_SH})\\.json$ ]]; then git show "$parent:$g/$f" > "$PUB/$g/$f"; fi
                if [[ "$f" =~ ^${WEEK_SH}$ ]]; then
                  mkdir -p "$PUB/$g/$f/p"
                  { git ls-tree -r --name-only "$parent:$g/$f" 2>/dev/null || true; } | while IFS= read -r x; do
                    if [[ "$x" =~ ^(manifest|(wk|d[1-7]|r[0-9]{3,5})[.][0-9a-f]{12}|p/[0-9a-f]{1,2}[.][0-9a-f]{12})\\.json$ ]]; then git show "$parent:$g/$f/$x" > "$PUB/$g/$f/$x"; fi
                  done
                  rmdir "$PUB/$g/$f/p" 2>/dev/null || true
                fi
              done
              { git ls-tree --name-only "$parent:$g/inputs" 2>/dev/null || true; } | while IFS= read -r f; do
                if [[ "$f" =~ ^W(0|[1-9][0-9]{0,3})\\.json$ ]]; then git show "$parent:$g/inputs/$f" > "$PUB/$g/inputs/$f"; fi
              done
              { git ls-tree --name-only "$parent:$g/schedule" 2>/dev/null || true; } | while IFS= read -r f; do
                if [[ "$f" =~ ^r[0-9]{5}\\.json$ ]]; then git show "$parent:$g/schedule/$f" > "$PUB/$g/schedule/$f"; fi
              done
              { git ls-tree --name-only "$parent:$g/vault" 2>/dev/null || true; } | while IFS= read -r f; do
                if [[ "$f" =~ ^((HOLD-|RELEASE-)?W(0|[1-9][0-9]{0,3}))\\.json$ ]]; then git show "$parent:$g/vault/$f" > "$PUB/$g/vault/$f"; fi
              done
            done
          else
            set +e; git ls-remote --exit-code --heads "$remote" refs/heads/${branch} >/dev/null 2>&1; rc=$?; set -e
            if [ "$rc" -ne 2 ]; then echo "::error::The ${branch} branch could not be fetched (git ls-remote exit $rc): nothing published."; exit 1; fi
            git read-tree --empty
          fi
${vhpGames.length ? `          # G3: rebuild every new ruler card with the embedded vhp_ruler.py (no repository code); the check holds the rest.
          for g in ${vhpGames.map((g) => g.slug).join(" ")}; do
            python3 -I -B "$RUNNER_TEMP/ruler-code/kit_cards.py" "$RUNNER_TEMP/vhp-data" "$IN/$g" "$PUB/$g" "$RUNNER_TEMP/kit-cards/$g.json" || echo "::error::$g: its ruler cards couldn't be rebuilt this run; its new files are held"
          done
` : ""}          # The kit's publish check, inline (kit/publish/check.inline.mjs byte for byte): it judges every file against the
          # published copy and this job's own clock, and lists only what may be published.
          node --input-type=module - "$IN" "$PUB" "$LIST" <<'${HEREDOC}'
${ind(script, 10).replace(/\n$/, "")}
          ${HEREDOC}
          # KG parts v1: a parts week published again (pending or open) replaces its whole folder, so no stale part stays.
          # "|| true": a list with no week folder (only a price list, a vault file or a board) is normal; under pipefail a
          # grep with no match would end the job before anything is published (Fantasy W5 price list, Fri 20 Nov).
          { grep -oE '^[a-z][a-z0-9-]{1,23}/W([0-9]{3}|[1-9][0-9]{3})/' "$LIST" || true; } | sort -u | while IFS= read -r dir; do
            git ls-files -z -- "$dir" | xargs -0 -r git update-index --force-remove --
          done
          while IFS= read -r name; do
            [[ "$name" =~ ^[a-z][a-z0-9-]{1,23}/((board|live|alltime|health|${WEEK_SH})|vault/(HOLD-|RELEASE-)?W(0|[1-9][0-9]{0,3})|inputs/W(0|[1-9][0-9]{0,3})|schedule/r[0-9]{5}|${WEEK_SH}/(manifest|(wk|d[1-7]|r[0-9]{3,5})[.][0-9a-f]{12}|p/[0-9a-f]{1,2}[.][0-9a-f]{12}))\\.json$ ]] || { echo "::error::bad name from the check: $name"; exit 1; }
            h=$(git hash-object -w "$IN/$name")
            git update-index --add --cacheinfo "100644,$h,$name"
          done < "$LIST"
${ind(SEAL_SH, 10)}
          tree=$(git write-tree)
          if [ -n "$parent" ] && [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then echo "No changes."
          else
            msg="kit: record $(date -u +%Y-%m-%dT%H:%MZ)"
            commit=$(git commit-tree "$tree" \${parent:+-p "$parent"} -m "$msg")
            # Wed 25 Nov (M-822): another recorder (Last Node, Golf, Combo) may push ${branch} while this job checks. Only
            # this workflow writes the kit games' folders, so if they are unchanged on the new tip, the checked folders are
            # put on that tip and pushed again (up to 3 tries). Anything else on the branch is kept as the tip has it.
            for try in 1 2 3; do
              if git push -q "$remote" "$commit:refs/heads/${branch}"; then break; fi
              if [ "$try" = 3 ] || [ -z "$parent" ]; then echo "::error::Couldn't push ${branch} (tried $try time(s)): nothing published this run; the next run tries again."; exit 1; fi
              sleep $((try * 5))
              git fetch -q --depth 1 "$remote" ${branch}; tip=$(git rev-parse FETCH_HEAD)
              for g in ${games.map((g) => g.slug).join(" ")}; do
                if [ "$(git rev-parse -q --verify "$parent:$g" || true)" != "$(git rev-parse -q --verify "$tip:$g" || true)" ]; then
                  echo "::error::$g changed on ${branch} while this run checked it: nothing published this run; the next run tries again."; exit 1
                fi
              done
              git read-tree "$tip"
              for g in ${games.map((g) => g.slug).join(" ")}; do
                git rm -r -q --cached --ignore-unmatch "$g" >/dev/null
                if git rev-parse -q --verify "$tree:$g" >/dev/null; then git read-tree --prefix="$g/" "$tree:$g"; fi
              done
              tree=$(git write-tree); parent="$tip"
              commit=$(git commit-tree "$tree" -p "$parent" -m "$msg")
              echo "Retrying the push on the new tip $(git rev-parse --short "$tip") (try $((try + 1)))."
            done
            echo "Published $(wc -l < "$LIST") file(s) to ${branch}."
          fi
          if [ -f "$LIST.alert" ]; then echo "::error::Some kit files were held (see above): the rest was published."; exit 1; fi
${shadows.length ? shadowJobs({ branch, shadows, job, art }) : ""}
  kit-alerts:
    # Its own job, always run (#B-12 NK-16): the alerts fire even when publish-kit is skipped (every kit job failed,
    # timed out or was cancelled). Failing this job is what emails the owner; the two cases say different things (KC-28).
    needs: [${all.map(job).join(", ")}, publish-kit${shadows.length ? ", publish-shadow, kit-compare" : ""}]
    if: \${{ always() && github.ref == 'refs/heads/main' }}
    runs-on: ubuntu-latest
    timeout-minutes: 2
    permissions: {}
    steps:
      - name: Alert on a kit recorder that stopped
        if: \${{ ${stopped} }}
        run: |
          echo "::error::A kit game's recorder stopped (or its job failed, timed out or was cancelled): nothing from that game was recorded this run. See its record job."
          exit 1
      - name: Alert on a kit recorder that needs the owner
        if: \${{ ${owner} }}
        run: |
          echo "::error::A kit game's recorder raised an alert that needs the owner (see its record job). Its files were checked and published as usual."
          exit 1
      - name: Alert on a publish job that didn't finish
        if: \${{ needs.publish-kit.result == 'failure' || needs.publish-kit.result == 'cancelled' }}
        run: |
          echo "::error::The kit's publish job failed or was cancelled (held files, or the push): see publish-kit."
          exit 1
${shadows.length ? SHADOW_ALERTS : ""}${END}
`;
}
