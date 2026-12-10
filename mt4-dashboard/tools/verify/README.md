# Verification tools for the dashboard (v158)

Everything here reads data and the dashboard page only. Nothing publishes or changes the dashboard or Google Drive.

## Four-surface release check (every route, to the cent)

1. `ledger2.py` — independent ticket ledger written from the handoff definitions (shares no code with the dashboard; only the
   roster JSON is shared input). One entry per route: every bucket with its tickets, coverage, closed drawdown, baskets, days.

       python3 -I ledger2.py <feed_dir> roster_src.json out/ledger2.json ["YYYY.MM.DD HH:MM:SS" cutoff] ["YYYY.MM.DD HH:MM:SS" from] [member_from] [member_to]

   Per route it also carries the closed drawdown of the matched first copies (`dd`, `net_dd`) AND of every closed order of the route (`dd_all`, `net_dd_all`);
   `accounts` holds the first open / last close of each account's loaded trades (the data window the Compare panel intersects). `member_from` / `member_to`
   limit which orders are counted without changing the selected dates (used for the cross-account Compare check).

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

   The check is strict: a required column / tile / row / workbook header (closed DD and net ÷ closed DD, matched first copies AND all orders) that is **missing**
   is a FAIL, an eligible route (roster fader with orders and an assigned master) that is in no Compare pair is a FAIL, a Compare pair that **threw** fails both of its
   routes, a route that is populated on the Roster or in the workbook but unknown to the ledger is a FAIL row, and the exit code is 1 on any failure.

4. `rank_collect.mjs` + `rank_check.py` — the ranking regression: every named sort (net ÷ closed DD, net, closed DD; each for matched first copies and for all
   orders) on the screen AND in the saved workbook against the ledger's unrounded values (unknown last), both T15 routes (7691 / 7692 → master 2604172) in every
   sort with the six values read back from Excel, a threshold on each population keeping exactly the routes the ledger says, and the Compare rows.

       node rank_collect.mjs <feed_dir> <index.html> <out_dir> <ledger2.json> [routeA routeB]
       python3 -I rank_check.py <out_dir> <ledger2.json>

5. `cross_collect.mjs` + `cross_compare_check.py` — Compare of routes of two DIFFERENT accounts on their common window: the window is derived from the data files,
   the ledger is re-run limited to it, and every row of the panel is compared (whole-period rows against the whole-period ledger).

       node cross_collect.mjs <feed_dir> <index.html> <out_dir>
       python3 -I cross_compare_check.py <out_dir> <feed_dir> roster_src.json

6. `refresh_test.mjs` — interrupted / failed refreshes keep the last verified generation with its original source (Google Drive stub and offline folder-handle stub):
   manifest gone from the final listing, final listing throws, manifest changed during the read, data file rewritten during the read, count mismatch, unreadable
   and invalid manifest; plus recovery, a first load with nothing complete on screen, and the manual import mode. Asserts the completion flag, generation id /
   digest / manifest, the internal source, the reason on screen (banner, header, Files tab), the CSV and workbook provenance, the refresh signature and the retry.

       node refresh_test.mjs <feed_dir> <index.html>

`run_all.sh <feed_dir> <index.html> roster_src.json <work_dir>` runs the four release cases, the ranking, cross-account and refresh checks and the regressions below.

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
| `loader_test.mjs` | exploratory (prints observations): stubbed Drive, pinned generation, archive mode, incomplete reads kept behind the last complete generation, retry without a metadata change, file-order independence. The asserting version of the failure cases is `refresh_test.mjs` |
| `alive_test.js` (run with `dash_eval2.mjs`, which also feeds `health_events.csv.gz`, `status_all.txt`, `sync_all.txt`, `open_now.csv.gz`) | Last trade / alive verdict per fader, heartbeat attribution through order tickets, sort and filter on it |
| `smoke_tabs.mjs` | every tab and roster mode renders without a page error |

## Staging check on a REAL Google Drive generation (the page reads Drive by itself)

Nothing is pushed into the page. `stage_drive.mjs` opens `index.html` the way claude.ai opens a Drive-connected artifact: a stand-in for `claude.use('mcp')` answers the page's
own `search_files` / `download_file_content` calls from a folder of files that were downloaded through the real Google Drive connector (`<gen>/connector_listing.json` = the file
records, `<gen>/files/<title>` = their bytes, manifest and `archive_` files included), and a stand-in for `claude.use('downloads')` saves what the page saves. So the page runs its own
startup: manifest search -> folder listing -> pinned generation -> downloads -> validation -> load. It exercises the page's Drive loader code, not the claude.ai transport between the
artifact and the connector.

| step | script | checker |
|---|---|---|
| load + generation facts (complete, manifest, digest, history, orphans, calls made) | `staging_load.mjs <index.html> <gen> <out>` | asserts itself (exit 1) |
| Feed / Roster Faders / Compare / saved Excel for EVERY route (plus one workbook per receiver account, so the Tickets sheet is read back even above 150,000 child orders) | `staging_release.mjs <index.html> <gen> <out>` | `release_table.py <out> <ledger.json> <roster.json>` |
| every named sort on all route rows, T15 7691 / 7692, thresholds, Excel read-back | `staging_rank.mjs <index.html> <gen> <out> <ledger.json>` | `rank_check.py <out> <ledger.json> <roster.json>` |
| cross-account Compare on the common window (chosen pairs, or `accountA:accountB`, or `routeKeyA~routeKeyB`) | `staging_cross.mjs <index.html> <gen> <out> [pairs]` | `cross_compare_check.py <out> <gen>/files <roster.json>` |

The ledger (`ledger2.py <gen>/files roster.json out.json`) reads the same folder: trades and `archive_trades_` copies with the duplicate-ticket rule, `open_now.csv.gz` (a master trade that is
still open is "awaiting master close" and a master for coverage; open copies of a route count as copied), `equity_` / `archive_equity_` snapshots for the account windows, cut tickets only through the
roster source magics of the same account. Floating drawdown per route is not recorded: every card, the workbook column and the Compare panel must say so (`release_table.py` fails otherwise).
