# Tonight's card (the Daily Card)

Spec: [docs/new-games/09-daily-loop.md](../new-games/09-daily-loop.md). Page: `web/daily-card.html` (and later the top of Home). Rules: `web/js/lib/daily-card-math.js`.

## What it is
One screen with tonight's first picks from the games that are open, sent together. It takes under two minutes. It is free. It has no game of its own: each row writes to its own game, with that game's id, round and pick, and each game scores it by its own rules.

## How a night works
- The card shows only the **next** open round of each game. Every other open round is under **Play the rest**, which is optional.
- Make the calls you want. Blank rows are skipped. The card never fills a pick for you.
- Tap **Send**, check the one-line list, and confirm once. Your wallet asks to sign. A first pick is paid by Knode's Mana sponsor.
- The card never changes a pick. A change is made on that game's own page and uses your own Mana. Guests can't change picks.
- If a row's current pick can't be read, that row is left out of the send. It is never treated as "no pick".
- A row that locks before the send is left out ("That round has locked. It wasn't included in this send.").

## Free Mana
The meter shows the free Mana you have left today, read live from the sponsor (`would_pay`, `left_today`; the cap from `get_config` `max_mana_per_account_day`). It resets at 00:00 UTC (7 PM ET). For a guest wallet, a send that would go over the cap is refused, and nothing is sent. A wallet with its own Mana may pay for itself; its wallet decides.

## Streak, shield, week ribbon (cosmetic)
- A UTC day counts as played when you send at least one first pick from the card. A partial card counts.
- One streak shield a week (the Monday 00:00 UTC week). It covers exactly one missed day. Unused shields don't carry over. Shields are free and can't be bought.
- Play 5 days in a week: the title "Week N regular". All 7: "Week N gold". Titles are names only.
- A broken streak takes nothing away: points, stamps and titles you earned stay.
- Saved in this browser, keyed to the current wallet or guest address. Nothing is written on chain. If the browser forgets the guest, the streak resets; on-chain picks and points are unchanged.

## Sunday
Sunday is review day: results are checked, and rewards can be collected once the week's results are final (by Thursday). Sunday rounds stay each game's fun rounds. A Sunday play still counts for the ribbon.

## What we will not do
No entry fees, wagers, odds language, player-funded prizes, loot boxes, or paid randomness. No paid season pass and no paid streak freeze. No taking away earned points. No fake timers or false urgency. No extra points for getting the whole card right. No auto-sent picks the player didn't choose. No keys or wallet addresses in code.

## Phase 1 (PR 1) scope
Rows: More or Fewer (the next open game). Race, Block X, Last Node Standing, Daily Questions and Fantasy are listed under Play the rest with a link to their page until their rows land in PR 2. The same-producer bonus (the spec's "Thesis points"), the producer album, Today's extra and the friend bar are Prompt 2 work.

## If it fails
- The card shows "Loading…" for long: a node or a data file is slow; the card tries again every minute.
- A row says "Couldn't check this call": the Picks read failed for that row. Nothing is sent for it. Try again in a moment, or use the game's own page.
- The meter shows no number: the sponsor read failed. Sends still work; the wallet asks the sponsor before signing.
