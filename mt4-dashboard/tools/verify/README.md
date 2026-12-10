# Verification tools for the dashboard (v158)

Everything here reads data and the dashboard page only. Nothing publishes or changes the dashboard or Google Drive.

## Four-surface release check (every route, to the cent)

1. `ledger2.py` — independent ticket ledger written from the handoff definitions (shares no code with the dashboard; only the
   roster JSON is shared input). One entry per route: every bucket with its tickets, coverage, closed drawdown, baskets, days.

       python3 -I ledger2.py <feed_dir> roster_src.json out/ledger2.json ["YYYY.MM.DD HH:MM:SS" cutoff] ["YYYY.MM.DD HH:MM:SS" from]

   `<feed_dir>` holds `trades_<account>_<yyyy-MM>[_pN].csv.gz` files exactly as in the `_DASHBOARD` folder.

2. `release_collect.mjs` — loads the same files into `index.html` in a headless browser and reads what each surface shows:
   Feed/Faders (rendered cells), Roster → Faders → one row per fader ↔ master (card tiles and the opened capture / bucket
   sections), Compare (pairs of routes of one receiver account) and the workbook that **Export Excel** saves.

       node release_collect.mjs <feed_dir> <path/to/index.html> <out_dir> [cutoffDate YYYY-MM-DD cutoffTime HH:MM:SS] [fromDate YYYY-MM-DD]

   Needs Node 18+ and Playwright (`PLAYWRIGHT_PATH` can point at its `index.mjs`).

3. `release_table.py` — compares each surface, route by route, with the ledger and writes the release table:

       python3 -I release_table.py <out_dir> <out_dir>/ledger2.json roster_src.json

   Output: `release_table.md` / `.csv` (route | feed | roster | compare | Excel | largest dollar difference | ticket differences | PASS/FAIL)
   and `failures.txt` (every mismatching value, and the mismatching tickets where the workbook's Tickets sheet is involved).
   Cash is compared to one cent, counts and ticket sets exactly; a blank capture must carry the same reason on every surface.

## Regression cases (run with `dash_eval.mjs <feed_dir> <index.html> <case.js> [file-regex]`)

| script | what it proves |
|---|---|
| `replay_new.js` | T15 truncated-ticket (PREWIN) children resolve identically when read forwards and backwards |
| `routes_new.js` | the acceptance routes (T30 162/167, T10 7713, T33 304/305, 7691, 7694) and their bucket sums |
| `cutoff_t33.js` | historical cutoff: a master closing after the cutoff leaves its copy "awaiting master close" |
| `open_sibling.js` | an open order of a sibling route never enters another route's coverage |
| `basket_test.js` | +10 / −30 basket cut at the first leg, basket across midnight, same basket id on two magics, partial baskets at a date split |
| `audit_test.js` | audit stage 9 reconciles feed ↔ grouping ↔ route ↔ export; a same-count data correction invalidates the audit |
| `identity_test.js` | account + magic is the default strategy identity; fleet aggregates are labelled; Compare shows sample counts per unit |
| `fa_check.js`, `variants_sort.js` | Fader analysis labels / master dollars once; unknown sorts last; net ÷ DD never mixes with dollars |
| `equity_test.mjs` | peak then trough inside one 5-minute slot, trough then peak, compressed feed flagged as lower bound |
| `loader_test.mjs` | stubbed Drive: pinned generation, archive mode, incomplete reads kept behind the last complete generation, retry without a metadata change, file-order independence |
| `alive_test.js` (run with `dash_eval2.mjs`, which also feeds `health_events.csv.gz`, `status_all.txt`, `sync_all.txt`, `open_now.csv.gz`) | Last trade / alive verdict per fader, heartbeat attribution through order tickets, sort and filter on it |
| `smoke_tabs.mjs` | every tab and roster mode renders without a page error |
