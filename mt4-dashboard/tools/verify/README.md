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

## Candidate with observed copies (configured + observed routes on every surface)

The candidate that shows observed copy groups (faders that are not in the roster file) and the closed orders of configured faders without a recognised link changes which routes are listed, not
how they are matched. The checks therefore require **the union of observed and configured routes with orders on every surface** and have no Feed-only / Roster-only exemptions any more:

* `release_table.py` — every ledger route with orders must be on the Feed, on a Roster card and in the saved workbook (Compare when it has orders and an assigned source); a missing route, a route
  listed twice (Feed rows, Roster cards and workbook rows are counted, not just keyed) and a route that is not in the ledger and not a configured idle route (roster fader + one of its own source masters) are
  FAILs per surface even where the grand totals balance; the grand totals (orders, net) of Feed, Roster cards and workbook are compared with the ledger as well. Observed routes must say so: card name
  "Observed copy …", settings chip "unknown (not in the roster)", workbook Label / Status / blank "Source masters (roster)", and the Compare rows of the settings section blank / "not established" /
  "not stated" — a default is never presented as an observation. A route with no recognised copy order carries "unverified: no recognised copy orders" (all orders unrecognised) or
  "unassigned (no master link)". The release table has a `kind` column (configured / configured, unassigned / observed / observed, unassigned).
* `staging_run_release.sh <page> <gen> <out_root> <roster.json> base cut from narrow` — ledger + collection + table for the whole data, a cutoff (a master closing after it leaves its copies "awaiting
  master close"), a from-date and a window in which most routes have no order (idle rows: configured routes only, on the Roster and in the workbook, never on the Feed).
* `make_observed_variant.py` — the same page and roster file with chosen roster faders removed, so that the dashboard treats them as observed (used for an observed multi-master route, an observed T15 pair and an
  observed missing-source row; none of these exists as an observed route in the real data).
* `staging_switch.mjs` + `switch_check.py` — one open page, the stand-in connector pointed at the next generation and the page's own "Refresh from Drive" pressed: the route sets of Feed, Roster cards and the
  page's observed entries must equal the ledger of each generation, observed rows of a route that has no orders any more must be gone (also from the workbook), and a Compare selection made before the switch must
  neither throw nor show numbers for a vanished route. `make_gen_minus_account.py` derives such a generation from a real one (same files minus one account, new manifest).
* `legacy_analysis.py` — checks the reviewer's list of underscore-suffix copier candidates (`<PREFIX>_<ticket>` comments) against the trade files: ticket unique, account / magic, symbol, side, parent opened first,
  delay, parents used twice, whether the parent is itself a recognised copy; lists the remaining orders of the unassigned groups individually. It documents evidence only; no link is created.
* `staging_edge.mjs` — edge cases on a generation read by the page itself: no NaN / undefined / [object / Infinity on any Feed row, Roster card (details opened, tooltips included) or Compare panel (roster text that itself says
  "undefined" is counted and reported, not hidden); empty threshold filters keep every route, an impossible bound keeps none and nothing throws; Compare on a route without orders, on two such routes, on routes without a source,
  on an observed route next to a configured one; observed cards never say "Settings: saved", "roster says" or an EA version; accounts with orders and no equity snapshot render. `make_gen_minus_account.py <src> <dst> equity_<account> …`
  derives a generation without one account's equity snapshots for that case.
* `diff_surfaces.py <out_dir_build1> <out_dir_build2>` — differential of two builds on the same generation: every Feed cell, Roster tile / tooltip / chip / row, Compare row and every cell of the all-route and per-account workbooks.
  A NUMBER difference fails; wording differences are listed (used to prove that a label patch changes no number).
* `exceptions_report.py` — per-route account of a list of exception groups against the ledgers of several generations and the surfaces of the generation checked (substitutions, new / vanished routes, amounts that moved, labels shown).
* `make_gen_publication_window.py` / `make_gen_renamed.py` — the folder during and after the publication of the next generation when its trade files carry generation-specific names (suffix `trades_<a>_<ym>.<tag>.csv.gz` or
  prefix `<tag>_trades_<a>_<ym>.csv.gz`): before the manifest switch the page must keep reading the current generation; after it the page must read the new one. Results of this run are in the staging report.
* `probe_state.mjs <page> <gen_dir> <seconds>` — opens the page on a stand-in generation and prints what it says after a fixed time even when it never becomes complete (provenance, refresh text, problems, file kinds).

Result of the generation-name experiment (trades files only, generation of 2026-12-10T13:42:03Z, page build c): with the next generation's changed trade files next to the current one under names with the tag BEFORE the extension
(`trades_<a>_<ym>.<tag>.csv.gz`) and the current manifest, the page reads the current generation complete and ignores the unlisted files (it lists them as orphans); after the manifest switch (manifest lists the tagged names)
it reads the new generation complete with the same digest. With the tag as a PREFIX (`<tag>_trades_<a>_<ym>.csv.gz`) the page does not recognise the files as trade files: before the switch it ignores them, after the switch the count check
fails closed (manifest 673,876 vs 656,429 market rows read) and, with no earlier complete generation, the figures are shown as NOT complete.

## Drive listing with repeated ids (page build d)

The REAL `search_files` returns pages of uneven size and returns some files again at the start of the next page ("Duplicate results can occur across page boundaries"). Measured on the real folder: 4 pages of 5 / 69 / 100 / 86 records, 260 records for 256 distinct
Drive ids, 4 of them returned twice. A reader that concatenates the pages sums a repeated file twice: the private staging page (build c) read `trades_48750213_2026-10_p2.csv.gz` (10,000 market rows) and `trades_48747502_2026-11.csv.gz` (2,497) twice, so its count check
failed with +12,497 market rows although the unique-trade count was right. Build d counts each Drive id once, records Drive id / name / rows / times listed per file and flags a manifest file name that resolves to two Drive ids (`candidates/observed-routes/README.md`).

* `stage_drive.mjs` — new options. `paging` (or `STAGE_PAGING=real`) answers the page's own `search_files` with the real page sizes and records repeated at the page boundaries (`{sizes, then, repeats, repeatThen, extraRepeats: {pageIndex: [titles]}}`); `settle` waits for a finished
  read even when it is not complete; a listing record with `localPath` stands for another copy of the same file name under a second Drive id; `deviceScaleFactor` for screenshots. The meta it returns also holds `currentTradeFiles`, `fileRecords`, `filesWithoutDriveId`, `listing`, `nameClashes`, `filesTab`.
* `staging_load.mjs` — prints current trade files, current rows, what the manifest declares, unique trades with history, the listing and the name clashes; fails when a file record has no Drive id. `EXPECT='{"currentTradeFiles":161,"market":676788,"trades":691107}'` is an
  optional pass condition for one generation.
* `staging_listing_test.mjs <page> <out> <genB> <genF1> <genF2> [new|old]` — five scenarios on one generation: S0 no repeats; S1 the paging measured on the real folder; S2 the two trade files of the private-page failure returned twice; S3 one file name with two Drive ids and identical
  content (read once, flagged, complete); S4 two Drive ids and different content (neither copy used, NOT complete — the completeness check is kept). Mode `new` must meet every expectation; mode `old` (a page without the fix) must reproduce the failure of S2.
* `make_gen_dup_names.py <src_gen> <dst_gen> <title> <identical|different>` — derives the generations of S3 / S4: a second Drive id for one manifest file name, with the same bytes or with the last row removed.
* `staging_files_tab.mjs <page> <gen> <out>` — what the page records about the generation it read: the lines of the Data generation panel, the Files tab (Drive ID, Rows, Times listed for every file), the CSV that **Save the file list (CSV)** writes (one line per file, equal to the list
  in memory) and the Info sheet of the saved Excel.
* `stage_drive.mjs` option `paging: { recorded: true }` (`STAGE_PAGING=recorded`) replays `pages` of `connector_listing.json` — the ids of every page exactly as the REAL `search_files` returned them, repeats included — instead of a synthetic paging.
* `replay_real.mjs <page> <gen> <out> [shots]` — the page reads a real generation through that replay and prints what it records: complete or not, current trade files, current rows against what the manifest declares, unique trades with history, the listing (records
  returned, pages, distinct ids, repeated ids) and the Data generation panel; `shots` also saves the panel and the Files tab sorted by *Times listed* as 2x screenshots. The real generation is assembled from the connector's own answers (the listing pages as returned, the manifest and the files whose
  Drive modifiedTime / size differ from a verified earlier copy, downloaded through the connector).
* `offline_shim_test.mjs <page> <gen_dir> <dashboard-shim.js> <out>` — the OFFLINE path (Drive folder DASH_OFFLINE on a PC): a local server that behaves like `Serve-Dashboard.ps1` (page with the shim injected after `<head>`, `/shim.js`, `/fs/info`, `/fs/list`, `/fs/read`), the real
  `dashboard-shim.js` and a generation directory as the `_DASHBOARD` folder; prints whether the page reads it complete (current trade files, rows against the manifest, unique trades, the listing the shim gives, the Data generation panel). Run it before an "update offline" when the Drive loader changed.

## Candidate e: source coverage, load timings, one-pass loader (private staging)

Built from build d by `candidates/source-coverage/patches/build_candidate.sh`. These tools check it; none of them publishes anything.

* `e_coverage_test.mjs <page> <gen> <out> <ticket_layers.csv> <P411_confirmed_312.csv>` — Files → Source coverage on a real generation through the stand-in connector: the verdict line (PROOF UNAVAILABLE without a ledger), the unmapped / not-syncing counts, the
  data cutoff; the reference ledger (every ticket looked up in the loaded trades: 1,615 absent in the 09:02:02Z / 09:22:02Z generation); the exception export by type; the STAGED broker evidence: 312 eligible / 0 rejected, seven negative cases (already published,
  net identity, close before open, unknown account, currency, not a market close, duplicate line) each refused with its reason, default OFF, ON = reload with +312 trades (T30 +164.74, T44 +8.86, each fader arm −22.64), banner, exports refused, ledger "only through
  staged evidence", Refresh while ON, OFF = the published digest again; roster cards of accounts with a gap are marked and the Show filter splits them.
* `served_hash_test.mjs <page>` — "Check the served file" and the fingerprints: plain, with the offline connector tag, inside a document skeleton, one byte changed, a copy without the markers, a file:// page; the in-page fingerprints (main script, roster data) equal the values computed from the file.
* `fingerprint_page.py <index.html>` / `Fingerprint-Page.ps1 <index.html>` — the whole-file SHA-256 and the SHA-256 of the main script element and of the roster data element, the values Files → Data generation → *Fingerprints* shows.
* `e_equivalence_fader.mjs <page_old> <page_new> <gen/files>` — the shipped `faderInfo` of both pages on every (comment, magic) pair of the real generation plus the magic range edges.
* `digest_compare.mjs <page> <gen> <out.json>` — what a load produced: digest, per-file report (rows / new / duplicates of every file), money per account and per account + magic, Feed totals, conflicts. `diff` two outputs to prove a loader change moved nothing.
* `bench_load.mjs` (+ `bench_perf_inject.js`) — cold open, warm reopen, unchanged refresh, one changed file, interrupted sync on a real generation: phase timings, longest stall, heap; `bench_pairs.sh` alternates two builds (A1 B1 A2 B2 …) in fresh browsers and
  `bench_aggregate.mjs` prints the median and the worst of the pairs. `profile_load.mjs` = CPU profile of a load (self and inclusive time).
* `builder_equiv_test.sh <pwsh> <deployed builder> <measurement builder> <Compare-DashboardOutputs.ps1> <work_dir>` — the measurement builder (`../../Build-DashboardData.measure.ps1`) against the deployed builder on a synthetic project tree: byte-identical outputs with the defaults,
  a 1 MB read buffer, local staging, a warm cache and after one changed input; the guards; the output comparer (`../../Compare-DashboardOutputs.ps1`) accepts identical output, accepts one added ticket in NoLoss mode only, refuses a changed value and a missing file.

## Candidate f (reliability): consistency in both grouping modes, route scope, speed

Candidate f (`candidates/reliability/`) adds one definition of the fader population, route-level open inventory and activity dates, master relationships, the broader eligibility population, optional pending
historical references (never trades) and an in-page consistency check. These tools keep every one of those findings from coming back unnoticed. They read the generation through the page's own Drive loader
(`stage_drive.mjs`), exactly like the release harness above; nothing is published and no figure is typed in.

| step | script | what it proves |
|---|---|---|
| collect | `consistency_collect.mjs <index.html> <gen> <out> [pending_counts.csv]` (optional `CONS_FILTER='{"symbol":"EURUSD","from":"2026-12-01"}'`) | writes, for **both** grouping modes, the rows the Faders table is built from, the Roster cards as drawn (tiles and tooltips), the workbook that Export Excel saves, the Compare panel for 53 sample pairs (one observed fader included) and the page's own full consistency check |
| check | `consistency_check.py <out> [--ledger ledger2.json] [--fixtures <dir>]` | S1 in-page check · S2 key sets in both directions (Feed / Roster / workbook / independent ledger, also the rows with 50 or more closes) · S3 every value equal on the Faders table, the Roster card and the workbook (orders, net, closed DD, matched tickets and nets, coverage, copied of all source tickets, open positions, floating P/L, last activity, masters, roster entry, pending references) · S4 Compare = Faders table · S5 fader = sum of its routes (orders, net, matched tickets, copied) · S6 independent ledger (`ledger2.py`) per route and per fader · S7 the reviewer's fixtures (`union_grouped.csv`, `union_split.csv`, `route_scope.csv`, the 126 coverage rows) |
| synthetic cases | `scenario_test.mjs <index.html>` | open children (grouped coverage includes the open children of every route; a sibling route never gets one), unrecognised orders, absent parents, a stale open snapshot, an observed fader, the broader eligibility population: every expected number is derived from the data written in the script |
| speed | `bench_ui.mjs <index.html> <gen> <out.json> [passes]` and `profile_ui.mjs <index.html> <gen> <out> "<snippet>"` | the page-frozen time of 15 interactions (open tab, switch grouping, sort, page, Show filter, search, global filter), twice in one page; a CPU profile (self and inclusive time) of one interaction |

Further checks written for the reliability review (each reads a frozen generation read-only; none writes a trade, a fill or a P/L figure):

| script | what it proves |
|---|---|
| `lookup_keys_test.mjs <index.html> <gen> <out.json>` | on the Faders tab every two-part key (account\|magic) resolves to the entry of its own population (observed fader or roster fader), also when the key exists in the roster's masters / copiers / history lists; exits 1 on a failure |
| `alive_verdicts.mjs <index.html> <gen> <out.json>` | Trading / Quiet / Silent counts of whole faders, observed-only faders and route rows with 50+ closes, the page's verdict (route's own last trade) next to the verdict every route would inherit from its fader |
| `dd_convention_check.py <gen files> <ledger2.json> <out.json>` | closed drawdown with the tie convention of the dashboard (close time, then ticket) against orders of the same second added together: how many faders and routes the convention changes; the independent ledger's all-order drawdown equals the walk on every route |
| `check_recovered.py <gen files> <ticket_layers.csv> <broker evidence csv> <out.json>` | which reference-ledger tickets are in the published generation, their net by evidence class, and a field-by-field comparison of a broker-evidence file (ticket, magic, open / close time, symbol, type, cash) with the published rows |
| `check_pending_references.py <gen files> <ticket_layers.csv> <pending_counts.csv or ''> <out.json>` | the outstanding references: absent from closed (archive too) and open data, cited by no loaded order comment, counts by evidence class and account |

Notes: `e_coverage_test.mjs` hard-codes the reference-ledger counts of the 2026-12-13T09:22:02Z generation (1,615 absent); it is now a VERSIONED test (it says "not applicable" on any other generation, see the follow-up section; before, on a later generation ten of its expectations failed by design; it passes on that generation). `run_all.sh` takes the five-account set as `<feed_dir>`; its release steps use `release_collect.mjs`, which now records card names, chips and counts (an earlier
version did not, and reported every route as failed on every build). The fixtures are the expected outputs of a reviewer's local calculation: they are test cases, not an independent proof of the broker history.
Results on the real generation 2026-12-13T17:02:03Z are in `candidates/reliability/FINDINGS.md`.

## Candidate f follow-up (v161-f): By magic pairs, pending references by generation, generation age, current-data tests

Everything below reads a frozen generation through the page's own Drive loader (`stage_drive.mjs`, the stand-in connector, **not** the claude.ai transport) and writes nothing outside its output directory.

| script | what it proves |
|---|---|
| `gen_keys.py <gen files> <out.json>` | independent key list of a generation (standard library only): unique `account|ticket` of the current files and of history, the open tickets, the manifest time and the declared trade count |
| `current_data_test.mjs <page> <gen> <keys.json> <out> <reference_ledger.csv> [pending_counts.csv] [broker_evidence.csv]` | the **current-data** test: nothing is hard-coded to a generation. A: the page read the generation of the key list. B: no reference list = "not checked", never zero. C: the reference list looked up by account + ticket on THIS generation (present / absent, per account, panel, verdict, header, exceptions, no stale figure). D: the optional counts file is used exactly where its total equals the derived absent count. E: a counts file stamped for another generation is dated and left out. F: a counts file without a reference list is "not checked" (unstamped) or the file's own count (stamped). G: staged evidence rows already in the generation are rejected as such |
| `e_coverage_test.mjs` | the **versioned** twin: its expected values (1,615 ledger tickets all absent, 312 evidence rows eligible, T30 +164.74, T44 +8.86) belong to the 2026-12-13T09:22:02Z generation. On any other generation it prints "VERSIONED TEST NOT APPLICABLE" and stops with exit 0 (nothing was checked): use `current_data_test.mjs` there |
| `magic_pairs_collect.mjs` / `magic_pairs_check.py` | By magic "Master and fader pairs" on every account: the port against the reviewer's own build (every common field), internal sums, the two CSVs against the view, strategies against the raw files, pairs against the independent ledger and raw master aggregates, the Roster card tiles (`--surfaces`); optional selection (symbol, side, dates) on both builds. `M7` (the reviewer's 13 Dec acceptance values; run with `--acceptance`) applies only to the digest it was written for |
| `pairs_extras.mjs <page> <gen> <out>` | role filters partition the strategies on every account, role exports, cross-account routes, faders with several masters, standalone masters, routes and faders with no closed order (the caption counters against an independent derivation from the roster, the selection and the open positions, with and without a symbol selection, and against the in-page check), the "inspection only" warning (partial, staged) and the export refusal while staged evidence is shown, light and dark screenshots |
| `smoke_staged.mjs <page> <gen> <out.json>` | `smoke_tabs.mjs` for a whole generation (the page reads it itself): every tab and every Roster mode, with and without one row per route |
| `open_scope.mjs <page> <gen> <out.json>` | the section 3.4 analogue on any generation: open positions of the populated routes, each position attributed once to the route its own comment names, split by snapshot state (current / behind / stale / unknown) with the raw P/L and the positions without one; the repeated magic-level figure on the same scope; faders with open positions and no closed order; broader count; the coverage-gap counts (unmapped sources, accounts not syncing, accounts without trades); generation age |
| `pairs_report.py <magic_pairs_collect output dir>` | one-screen summary of the three By magic reference accounts (T29 48761260, T15 48753031, T30 48761286): closes, masters / faders / other, matched parent totals, the 7691 and 261122206 splits by source account and master |
| `diff_classify.py <out_dir_build1> <out_dir_build2> [--allow expected.json]` | which COLUMNS differ between two builds on the same generation (companion of `diff_surfaces.py`, which prints only the first examples): Feed per column, Roster per tile / row label, Compare per row label, workbooks per column header and the Info sheet by label. With `--allow` (e.g. `diff_classify_expected_v160f_v161f.json`) it lists what is outside the expected list and exits 1 when there is anything |
| `info_rows.mjs <page> <gen> <out.json> [ledger.csv] [counts.csv]` | the pass / fail and information rows of the in-page check as the page words them (open inventory, pending references, generation age, ...) |
| `bench_magic_panel.mjs <page> <gen> <out.json> [passes=2]` | what the By magic pairs panel costs on a real generation: `mpCollect`, the tab drawn in the pairs and all-strategies view, the role filter, the two CSV exports, for accounts of 738 to 34,101 orders (headless replay timings) |
| `screens_v161.mjs <page> <gen> <out_dir> [ledger.csv] [counts.csv]` | light / dark screenshots of what the follow-up changes (header marks, Data generation, Faders labels, Roster card badges, By magic caption, pending table) |
| `reference_movement.py` / `gen_integrity.py` | where the references of an earlier list are on a newer generation (published exactly once, archive only, open, absent; net; hash membership; terminal totals) and the integrity of a frozen generation (rows against the manifest, duplicates, conflicts, archive-only trades, open rows) |
| `ledger2.py` | the independent ledger now also resolves a ticket SHORTER than 10 digits as the complete ticket when exactly one trade of the receiving account has exactly that ticket, the same symbol and opened no later than the copy (servers with 8-digit tickets, e.g. account 7013972: its new faders are not in the 6 December roster, so a cut ticket could not be resolved before) |
| `../../candidates/open-snapshot/tools/run_differential.py` | the old and the staged builder on identical frozen inputs in separate directories (see that directory's README) |

`consistency_collect.mjs` accepts a reference ledger after the counts file (`[pending_counts.csv] [reference_ledger.csv]`): the pending references are then recomputed for the generation and the counts file is judged per account.
`consistency_check.py` adds: not checked is never zero (Feed = workbook), NEW and NOT VERIFIED are separate and equal on every surface, a coverage of 0 of 0 reads "unavailable" on the card and in the workbook,
and the population line of the workbook Info sheet is compared with the selection of the run (a filtered run is no longer compared with the unfiltered population).
