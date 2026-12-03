# Producer Bracket runbook: "a week is not published"

> **Last updated:** Wed 2 Dec 2026 (Bracket chat). Game rules: `ProducerBracket.md`. Plain words for the owner; no keys, no `.env` values here.

## The two deadlines that matter
- **Next week's file** must be published before its week starts, **Monday 00:00 UTC (Sunday 7 PM ET)**. Its seeding is the Sunday 00:00 UTC before. If it isn't seeded and published within those 24 hours (`SEED_GRACE`), the week turns **void**. That happened to week 6 on 29 Nov.
- **A finished week** must be final by **Thursday 00:00 UTC (Wednesday 7 PM ET)**. Otherwise it closes with `vault: "missed"` and the Vault rolls the week over.

## 1. See it
- The alert email or the red run says one of these (#195):
  - "Producer Bracket: week N was seeded X h ago and still isn't published … turns void in Y h";
  - "week N started X h ago and has never been published";
  - "held, not published: bracket/…".
- Open the latest **KnodeGames recorders** run, then the **publish** job, then the step **Push games-data**. The line after "held, not published" gives the reason.

## 2. Common reasons and what to do
| The log says | What it means | Do |
|---|---|---|
| "the ruler switch moved from … to …" | the started-week rule refused a file | Fixed by #176 for new files. If it comes back: Bracket chat + Architecture. **Never** change `BRACKET_RULER_FROM_WEEK`. |
| "a day card … waits for the VHP ruler" / "late" | the ruler's data is late | Usually nothing: cards wait (alerts after 3 h; up to 48 h). Ruler chat if past 6 h. |
| "an unexpected file" / "files held" (allowlist) | a new file name isn't in the publish patterns | Architecture: add the name to `games.yml`'s publish patterns. |
| "the end-of-week stakes read differently" | two stake reads disagree | The next run usually agrees. If it repeats, the Bracket chat checks. `BRACKET_RELEASE = N` lets one run replace them (the owner sets it, then clears it). |
| "nodes disagree" / RPC errors | a node is behind or down | Wait one run. Architecture sets the spare RPC if it repeats. |
| "BRACKET_RULER_FROM_WEEK variable isn't …" | the variable is missing or wrong | The owner sets it back to its agreed value. Never another value. |

## 3. If the deadline is close
- **Next week, under 6 h to its start:** tell the Library at once. The only real fix is the cause above, merged and run before Sunday 7 PM ET. Don't hand-edit `games-data`.
- **A finished week near Wednesday 7 PM ET:** tell Vault and the Library. A week closed as "missed" is rolled over by the Vault (no one is paid by hand).

## 4. Prove the seeding path works (the rehearsal, #259)
`BRACKET_REHEARSE_WEEK=N` makes one recorder run a rehearsal instead of a normal run:
- it re-seeds the **already published** week N from the chain (two nodes);
- it hands the result to the publish job's own Bracket check as a brand-new next-week file, with the clock set to its seeding + 1 h.

It passes only if the new seeding's sha256 equals the published one **and** the check holds nothing. The last line reads:

`rehearsal week N: seeding sha matches, publish check held 0: PASS`

It publishes nothing and pushes nothing, and writes only into its own folder (`BRACKET_REHEARSE_OUT`, never inside `BRACKET_PREV` or `BRACKET_OUT`). Run it before any change to the Bracket recorder or its publish check, and before a risky week. The owner's step-by-step for a rehearsal lives in the Bracket chat's notes.

## 5. Never
- Hand-edit or hand-push `games-data`.
- Unset or move `BRACKET_RULER_FROM_WEEK`, or set any `*_RULER_MODE` / `*_RULER_VERSION`.
- Re-run or un-void a void week. Void is final; tell the players in one line (the page shows Vault's void-week words, #205).
- Send a chain transaction from a chat.

## 6. Who
- Bracket chat: cause and data.
- Architecture: workflow, allowlist, RPC.
- Repo Lens 1: review of workflow fixes.
- Ruler: late ruler data.
- Vault: the vault file and rollover.
- The owner: variables and merges.

## 7. What Golf reads from the Bracket
Golf's Bracket hole reads only the week file's **status** and **points**. It scores a Bracket week only when the week is final. It shows the week "skipped" (field 0) when it's void or has no bracket, as it did for week 6.

**Shape A (today's recorder, until the kit switch):** one file per week, `games-data:bracket/W<week, 3 digits>.json` (e.g. `W005.json`).
- `status`: `"waiting"`, `"none"`, `"void"`, `"open"`, `"locked"` or `"final"`. Only `"final"` scores. `"void"` and `"none"` mean no bracket that week (`seeding` is `null`).
- `points`: `[[player, points, championRight 0|1, rightPicks], …]`, sorted best first: points, then a right champion, then right picks, then the earlier bracket.
- `week` (number) and `v` (file version) are also in the file. Golf needs nothing else.

**Shape B (the kit, after the switch):** a folder per week, `games-data:bracket/W<week>/`, holding `manifest.json` plus content-addressed parts.
- `manifest.json`: `state` (`"final"` when final), `week`, `game`, and `parts` (name, sha256, bytes, rows).
- Read the parts only through the kit's own reader, which checks each part's sha256.
- The exact column names are set when the Bracket's kit module is written (batch 1). They're added here, and to Golf's module test, in that PR.

**Rule for both:** a week is scored once, when it first reads final, and never again (both shapes are write-once when final).
