# Release reconciliation — MT4 Dashboard v158 (candidate 2, after "Hold v158 for the Friday winner screen")

Prepared 10 Dec 2026 for the Friday review (ends Sat 12 Dec 2026 00:00 Israel time). Decision screen: **Roster → Faders → One row per fader ↔ master**.
Nothing from this work is published (the published artifact is still v157). Both blocking findings of the hold decision are fixed in this candidate and have their own regression tests; the release checker was made strict and found one more display gap on its first run (fixed, section 5).

| | |
|---|---|
| Fix 1 — make the winner ranking comparable | done: named all-order / matched-first-copy sorts, the same two populations in the filter, the card, the Feed, Compare and Excel, unrounded values order the list. Regression: **12389 checks, 0 failures** (section 2) |
| Fix 2 — interrupted refreshes keep the last verified build | done for Google Drive and for the offline folder loader. Regression: **271 checks, 0 failures**; the same test on the reviewed candidate: **271 checks, 212 failures** (section 3) |
| Release checker | strict: a missing DD item fails, an eligible route without a Compare pair fails, a pair that throws fails, a populated route unknown to the ledger fails, exit code (section 4) |
| Four-surface table | all data 253/253, cutoff 2026.12.09 21:11:00 244/244, cutoff 2026.12.09 23:41:00 253/253, period from 2026.12.01 249/249 routes PASS, largest difference $0.00 (section 6) |
| Cross-account Compare on the common window | **10 pairs, 20 route sides compared, 442 checks, 0 failures** (section 7) |
| Still open | the repeat on a **staging artifact with the real Drive connector** (needs your go-ahead to publish a staging artifact); the winner list |

## 1. What was tested (candidate record)

| item | value |
|---|---|
| candidate revision | git `af3755a` on `claude/session-dxnzui` (repo `barxan-commits/rttg`; the last commit that changes the dashboard file), dashboard build string `v158 (2026-12-10)` |
| candidate file | `mt4-dashboard/index.html`, 2,115,917 bytes, SHA-256 `6a5bb3b0aba261bd390ee79c25d407ec69a735c2aceb5b6fc81e8a5b0bc398a6`, git blob `4b1bf44f249693f7e7c74a3c79f8f83e8866b282` |
| previously reviewed | `b769dd6` (SHA-256 `0920cc42…fa126`, 2,086,173 bytes); since then `d90fea9` (Last trade tile, section 9), `e15ea88` (ranking populations, strict checker), `af3755a` (interrupted refresh, manual import mode, cross-account check) |
| reviewed base | v157, SHA-256 `C0346A52…4B26B3` |
| data generation | `_DASHBOARD` files read 9 Dec 2026 ~23:26 UTC: trades of 48753031 (T15), 48754085 (T10), 48761286 (T30), 48763182 (T33 receiver), 48763186 (T33 source) = **59,499 closed trades**, first close 2026.10.16 15:43:13, last close 2026.12.10 00:15:12 |
| archive mode | history included (no `archive_` file in this set) |
| cutoffs / period tested | none (all data) · cutoff 2026.12.09 21:11:00 · cutoff 2026.12.09 23:41:00 · period from 2026.12.01 00:00 |
| winner list | **not supplied** — the check covers every route of these five accounts (253), which includes all seven acceptance routes |
| independent reference | `tools/verify/ledger2.py` (Decimal arithmetic, written from the handoff definitions, shares no code with the dashboard) |
| how to repeat | `tools/verify/run_all.sh <feed_dir> index.html roster_src.json <work_dir>` (README in that folder) |

## 2. Fix 1 — the ranking compares the same population everywhere

**What was wrong (your finding):** the Roster sorted and filtered on net and closed DD of *all* closed orders of a route, the Feed on *matched first copies*. For two routes that copy the same master (T15 7691 and 7692) the order reverses between the two.

**What the dashboard does now**

- *Sort by* names the population in every entry: Net ÷ closed DD, Net $ (highest / lowest first) and Closed DD (lowest first), each **— matched first copies** or **— all orders**. The route view (one row per fader ↔ master) opens on *Net ÷ closed DD — matched first copies* (the comparable measure); older saved sort names keep their old meaning (all orders). The header line says what the list is ranked by ("Ranked by: …"); the workbook's Info sheet repeats it.
- *Filters by result* use the same named measures (net, net first copies, closed DD, closed DD first copies, net ÷ DD, net ÷ DD first copies), so a threshold and the sort of the same name look at the same orders.
- Every card shows both: Net · all orders, Closed DD · all orders, Net ÷ closed DD · all orders **and** Net ÷ closed DD · first copies, Closed DD · first copies, Matched first-copy net. The Feed has both pairs of DD columns, Compare has both sets of rows, the workbook has *Closed DD, all orders*, *Net ÷ closed DD, all orders* and the three first-copy columns (all drawdowns written as negative amounts, like on the cards). All-order risk therefore stays visible next to the comparable number.
- The list is ordered by the **raw, unrounded** values (never the displayed text), unknown values last in both directions, ties by magic and route key.
- The card's section row and the all-order drawdown also show for a route with no matched first copy (the checker found that gap, section 5).

**The two T15 routes in this data (same master 2604172)**

| route | orders | net all orders | closed DD all orders | net ÷ DD all orders | matched parents | net matched first copies | closed DD first copies | net ÷ DD first copies |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 48753031 / 7691 ← 48753031 / 2604172 | 1,541 | 1,685.55 | −3,482.82 | 0.4840 | 886 | 958.23 | −1,797.46 | 0.5331 |
| 48753031 / 7692 ← 48753031 / 2604172 | 885 | 945.43 | −1,798.01 | 0.5258 | 885 | 945.43 | −1,798.01 | 0.5258 |

| Sort by | order on the screen and in the saved workbook | |
|---|---|---|
| Net ÷ closed DD — matched first copies: highest first (comparable route view) | 7691 → 7692 | matches the ledger |
| Net ÷ closed DD — all orders of the route: highest first | 7692 → 7691 | matches the ledger |
| Net $ — matched first copies: highest first | 7691 → 7692 | matches the ledger |
| Net $ — all closed orders: highest first | 7691 → 7692 | matches the ledger |
| Net $ — matched first copies: lowest first | 7692 → 7691 | matches the ledger |
| Net $ — all closed orders: lowest first | 7692 → 7691 | matches the ledger |
| Closed DD — matched first copies: lowest first | 7691 → 7692 | matches the ledger |
| Closed DD — all orders: lowest first | 7692 → 7691 | matches the ledger |

Against the reversal you reported: by all orders 7692 ranks first, by matched first copies 7691 — the same direction as in your full-fleet numbers (your values differ because that data holds more orders per route). The two populations agree on net and disagree on net ÷ DD and on closed DD, and every sort shows it.

**Regression test (`rank_collect.mjs` + `rank_check.py`)**: for each of the 8 named sorts the whole list (1,040 route cards: 251 with orders, 789 idle roster entries that sort last) is sorted by the ledger's unrounded value on the screen **and** in the saved workbook (same rows, same order, the Info row names the sort); both T15 routes are selected in every sort with the six values read back from Excel unrounded; a threshold on each population keeps exactly the routes the ledger says (screen and workbook); the Compare rows of the pair equal the ledger. Result: **12389 checks, 0 failures**.
Negative control: with the matched-first-copy sort silently ranking on all orders the test fails (32 ordering violations, the T15 pair in the wrong order).

## 3. Fix 2 — an interrupted refresh keeps the last verified build

**What was wrong (your findings):** with the manifest missing from the final listing, or the final listing failing, the candidate marked the new read complete and recorded a successful refresh signature; the folder loader turned an unreadable manifest into "local files, complete, no generation id"; after a count mismatch the previous trades stayed but the internal source pointed to the rejected manifest.

**What the dashboard does now (Google Drive and offline folder)**

1. Before anything new is assigned, the last **complete** generation is saved *together with its own source*.
2. A managed refresh needs a **valid manifest** (an object with a file list, a trade count and a build time) and a **final listing that succeeds and shows the same manifest** (same file id / path, same modified time, same size and the same content checksum / revision id when Drive gives one; a metadata-only change such as a version bump or a view time does not count) and the same data files. A missing manifest, a failed or thrown final listing, a changed manifest or a rewritten data file all make the read *unstable*; so do an unreadable / invalid manifest and a count mismatch.
3. A failed read puts the saved generation back **with its original source** (generation id, digest, manifest, trade list and source object are the previous ones), shows the reason (banner, header mark, Files tab: *Last refresh: FAILED …*), writes it into every export (CSV tail columns *Generation complete / Refresh status / Data source*, workbook Info rows *Data source / Refresh status / Generation complete*), records **no** refresh signature, and schedules the retry. An unusable manifest stops the refresh before any data file is downloaded.
4. With **no** complete generation on screen the result is marked **NOT complete** (banner, Files tab, exports say so); the folder loader never falls back to "local files".
5. An error in the middle of a read restores the saved generation too.
6. **Manual file import** ("Choose files") is its own labelled mode: *Manual file import (files you picked: not pinned to a build manifest)*, no refresh claim.
7. The archive-mode label names the mode of the generation on screen, not the pending switch.

**Regression test (`refresh_test.mjs`)**: a stub of the Drive connector and a stub of the File System Access folder handle serve two real accounts (271 checks, 0 failures). For every case it asserts the completion flag, generation id / digest / manifest / trade count, that the internal source is the **original object**, the reason in the banner, the header and the Files tab, the CSV and workbook provenance, that no refresh signature was stored, and that a retry is scheduled.

| case | Drive | offline folder |
|---|---|---|
| manifest missing from the **final** listing | D1 pass | F6 pass |
| the **final** listing throws | D2 pass | F5 pass |
| manifest changed while the files were read | D3 pass | F4 pass |
| manifest content changed with the **same** id, time and size (only its checksum differs) | D3b pass | — |
| a data file rewritten during the read | D4 pass | F7 pass |
| count mismatch (manifest declares +7) | D5 pass | F8 pass |
| unreadable manifest | D6 pass | F1 pass |
| manifest without a file list | D7 pass | F3 pass |
| no manifest in the folder | — | F2 pass |
| next read is complete (recovery: new generation, note cleared) | D8 pass | F9 pass |
| a metadata-only change of the manifest between the two listings (Drive version, view time) does **not** fail the read | D8b pass | — |
| first load, nothing complete on screen → flagged NOT complete | D9 pass | F10 pass |
| manual import is labelled and not "managed" | M1 pass | |
| manual import stays: the periodic refreshes are off, the archive switch re-reads the picked files, Refresh returns to the managed source | M2 / M3 pass | |

The same test run on the reviewed candidate: **271 checks, 212 failures** (the three failures you found and the cases around them).

## 4. The release checker is strict now

- A required column / tile / row / header (closed DD and net ÷ closed DD, both populations) that is **missing** is a FAIL (it used to be skipped when the surface had no such cell).
- An eligible route (roster fader with orders and an assigned master) that is in **no Compare pair** is a FAIL; a pair that **threw** fails both routes (it used to be dropped silently). The pairs now include routes without a matched master trade.
- A route that is populated on a Roster card or in the saved workbook but **unknown to the ledger** is a FAIL row.
- The run is only PASS when no route failed and no global requirement failed; the exit code is 1 otherwise.
- The ranking and cross-account checks are separate scripts with their own negative controls (above and section 7).

## 5. Defects found by the checks (all fixed in this candidate)

1. The Roster card's and Compare's closed drawdown of the matched first copies used a different tie order than the Feed and the Excel (e.g. route 48754085 / 7714 ← 260419822: card −406.39, ledger −405.96). One shared series (close time, then ticket) now feeds every surface.
2. Routes whose "master" is itself a fader (chains such as 7730 ← 7713) showed 0 eligible master trades; coverage now includes any trade as a master trade.
3. **New:** the strict checker's first run failed 19 routes: the card's section row "Closed drawdown: matched first copies → all orders" printed "–" for a route with no matched first copy, hiding the all-order drawdown there (the unassigned cards). Both values now show independently.
4. During test set-up: a leftover `//` comment had swallowed a statement in the By magic tab, and a line comment in the release collector swallowed the rest of its line — both caught by the page-error / syntax checks.

## 6. Release table (every route × four surfaces)

| case | routes | PASS | FAIL | Feed/Faders | Roster → Faders | Compare | saved Excel (read back) | largest $ difference |
|---|---:|---:|---:|---|---|---|---|---:|
| all data | 253 | 253 | 0 | 253 PASS | 251 PASS · 2 n/a | 232 PASS · 21 n/a | 251 PASS · 2 n/a | 0.00 |
| cutoff 2026.12.09 21:11:00 | 244 | 244 | 0 | 244 PASS | 242 PASS · 2 n/a | 232 PASS · 12 n/a | 242 PASS · 2 n/a | 0.00 |
| cutoff 2026.12.09 23:41:00 | 253 | 253 | 0 | 253 PASS | 251 PASS · 2 n/a | 232 PASS · 21 n/a | 251 PASS · 2 n/a | 0.00 |
| period from 2026.12.01 | 249 | 249 | 0 | 249 PASS | 247 PASS · 2 n/a | 231 PASS · 18 n/a | 247 PASS · 2 n/a | 0.00 |

What was compared, per route and per surface: parent and child ticket counts, coverage numerator and denominator, first-copy and linked-leg nets, matched master net, total and unassigned, capture % (and the same reason text when it is blank), closed drawdown and net ÷ DD of the matched first copies **and of all orders**, trading days, unique baskets, and every bucket (first / repeats / PREWIN / extras / PREWIN-only / extras-only / before the dates / awaiting master close / unresolved / not copies). Cash to 1 cent, counts exact. The saved workbook is read back and its Tickets sheet is compared **ticket by ticket** with the ledger: 0 differences. The per-route tables are the CSV / MD files next to this report.

"n/a" is stated, not skipped: Roster and Excel are n/a for **2 routes that are not roster faders** (their magics are not in the roster file); Compare is n/a for the **unassigned rows** (no master by definition) and for the same 2 routes. Every eligible route is in at least one same-account Compare pair that did not throw.
Negative control (earlier run, two injected defects: the old unsorted drawdown order, one first-copy ticket dropped from the Tickets sheet): 216 of 253 routes FAIL, largest difference $209.45, the missing tickets are named.

### The seven acceptance routes (all data)

| route (receiver / fader ← source / master) | matched master tickets | matched master net $ | first-copy net $ | loss captured | coverage copied / eligible | closed DD $ first copies | net ÷ closed DD first copies | closed DD $ all orders | net ÷ closed DD all orders | all-order net $ | result (4 surfaces) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 48761286 / 261122206 ← 48761286 / 261122162 (T30) | 265 | −5,559.97 | 5,204.57 | 93.6% | 265 / 265 | −957.85 | 5.43 | −957.85 | 5.43 | 5,204.57 | PASS |
| 48761286 / 261122206 ← 48761286 / 261122167 (T30) | 62 | −1,029.11 | 876.08 | 85.1% | 62 / 62 | −450.16 | 1.95 | −450.16 | 1.95 | 876.08 | PASS |
| 48754085 / 7713 ← 48754085 / 260419822 (T10) | 120 | −250.03 | 135.43 | 54.2% | 120 / 126 | −361.52 | 0.37 | −361.52 | 0.37 | 135.43 | PASS |
| 48763182 / 261129842 ← 48763186 / 261122304 (T33) | 24 | 204.42 | 291.75 | blank — Master profitable | 24 / 24 | −0.73 | 399.66 | −0.73 | 399.66 | 291.75 | PASS |
| 48763182 / 261129842 ← 48763186 / 261122305 (T33) | 27 | −140.10 | 74.82 | 53.4% | 27 / 27 | −3.45 | 21.69 | −3.45 | 21.69 | 74.82 | PASS |
| 48753031 / 7691 ← 48753031 / 2604172 (T15, PREWIN) | 886 | −2,443.67 | 958.23 | 39.2% | 912 / 978 | −1,797.46 | 0.53 | −3,482.82 | 0.48 | 1,685.55 | PASS |
| 48753031 / 7694 ← 48753031 / 2604171 (T15) | 1,435 | −166.11 | −206.05 | −124.0% | 1,435 / 2,975 | −380.52 | −0.54 | −380.52 | −0.54 | −206.05 | PASS |

7691: v157 counted PREWIN legs as first copies (912 parents, +1,681.18 against −2,792.87). v158 counts 886 base-copy parents; the 734 PREWIN orders (+812.56) sit in their own bucket (604 on matched parents +321.74, 51 orders on 26 PREWIN-only parents +405.58 — a separate population — and 79 unresolved, +85.24 on the unassigned row).

## 7. Compare across two accounts (their common window)

`cross_collect.mjs` puts the largest eligible route of every account side by side with that of every other account (10 pairs of the 5 accounts). The Compare panel counts both routes inside the **common window of the two accounts**; `cross_compare_check.py` derives that window from the data files (first open … last close of each account's loaded trades), re-runs the ledger limited to it, and compares every row: whole-period rows (net, closed DD and net ÷ DD of all orders, card coverage) with the whole-period ledger, common-window rows (matched parents, matched master / first-copy net, capture, linked legs, net of all orders, closed DD and net ÷ DD of the first copies, all-order DD) with the window ledger, and the window itself to the second. Result: **10 pairs, 20 route sides compared, 442 checks, 0 failures**. Negative controls (a window shifted by one hour, two edited cells) are caught.
Not covered: windows that come from account **snapshots** (this feed has none; with snapshots the dashboard's window can be wider than the trades).

## 8. The repeat cases the handoff asked for

| case | result |
|---|---|
| T15 truncated-ticket (PREWIN) case, forward and reverse read order | child 2057133074 stays **unresolved** (several candidates, none closes with it); child 2057141218 → parent 2057125233 by the close-time rule (marked reconstructed). Identical both ways; 419 truncated children = 320 one-candidate, 20 close-time, 79 unresolved, **0 order-dependent** |
| T33 historical cutoff | 21:11:00: route …304 has 23 matched parents, first +290.69, master −117.58, child 2057907948 is *awaiting master close* (+1.06). 23:41:00: 24 parents, first +291.75, master +204.42 → capture blank, child in *first copy*. The sibling's child 2057907953 never enters this route. Both match the ledger at the same cutoffs |
| open-sibling | an open order of route B no longer changes route A's coverage (A stays 265/265; B 62/63 → 63/63 once its open copy is counted) — v157 moved A to 266/267 |
| both T30 selections in Compare | 265 / −5,559.97 / +5,204.57 / 93.6% and 62 / −1,029.11 / +876.08 / 85.1%; coverage 265/265 and 62/62 |
| same-count data correction | changing one trade by $1.00 (same row count) changes the data digest (`1980f0a3…` → `48b41090…`), marks the cached audit stale and the re-run shows the $1.00; all caches are keyed by the data generation |
| file order | the same files read in three orders give the same digest and the same winner for a ticket that appears in two files (conflicts are counted and listed in the Files tab) |
| baskets | +10 then −30 with only the first leg selected: cash +10, **whole basket −20**, flagged partial, counted as a loser; basket across midnight, two masters with the same basket id (two baskets); real data split at the middle close time → 6 partial baskets, whole result unchanged, cash adds up to the selected net |
| sorting / variants / fader analysis | unknown sorts last in both directions (zero stays distinct); a $50 zero-DD row never competes with a 3.0 ratio; "Works: fader gains more than master loss" is gone, 0 false labels; master dollars counted once per distinct parent (7691 PREWIN vs HC172 ADD: −396.38, not +143.34) |
| equity drawdown | 110 then 90 one second apart = 20 (v157: 0); 90 then 110 = 0; across two slots = 20; a compressed feed without the ordered column is flagged as a lower bound |
| loader | the failure cases (manifest gone / final listing fails / manifest or data changed during the read / count mismatch / unreadable or invalid manifest / first load / manual import) are asserted for Drive **and** the offline folder in `refresh_test.mjs`: section 3. The exploratory `loader_test.mjs` (archive toggle: history 10,672 vs current-only 10,632 trades; identical digest for any file order; retry with unchanged file metadata) gives the same observations as before |


## 9. Added after the first package: "Last trade" on the Roster cards (same build)

The Roster → Faders (and Masters) cards show **Last trade** (age, verdict Trading / Quiet / Silent, exact server time) and, for a fader, **Master last trade** with a "fader behind" flag when the master traded after the fader's last trade.
It uses everything loaded (the date filter does not change it), counts to the newest data of any terminal and leaves Saturdays and Sundays out. Sort by "Last trade: oldest first", Show "Quiet or silent", a summary line, and five Excel columns.
Heartbeats from the Experts logs are tied to a magic through the order tickets in the EA's own log lines (on the real `health_events.csv.gz`: 32 of 526 roster faders on the loaded accounts show "Heartbeat seen", before 0; trade files of only five accounts were loaded, so the ticket lookup finds more with the full fleet).
All of the above, the regression scripts, the loader / refresh / basket / audit / equity tests and the 27-view smoke test were re-run on this build (tabs: 27 problems: 0 page errors total: 0).

## 10. Where each handoff item stands

| handoff item | status in v158 |
|---|---|
| Roster list: route = receiver + fader magic + source account + master magic everywhere; unassigned row; PREWIN as its own class; first copy = earliest base copy; per-child truncated-ticket resolver; capture definitions; cutoff time to the second; route-specific coverage; first-copy-only DD; Excel with a Tickets sheet | done, tested above |
| Hold decision, Fix 1 ranking populations | done (section 2) |
| Hold decision, Fix 2 interrupted refresh | done (section 3) |
| 1 / 2 Fader analysis labels, master dollars once, PREWIN parsing, coverage by distinct parents (no clipping) | done |
| 3 one data generation: manifest-pinned files, archive mode, row-count validation, keep last complete with its original source, retry, identical second load, generation + build + refresh status in header, Files tab and every export | done; tested against stubs of Drive and of the folder handle (section 3) |
| 4 equity drawdown inside one slot | dashboard side done; **`Build-DashboardData.equity-order.ps1` is an opt-in script that was not compiled or run here** |
| 5 master variants | done |
| 6 baskets (cash vs whole basket, partial/open flags, account + magic identity) | done |
| 7 strategy identity account + magic by default (fleet aggregate is a labelled toggle), Accounts chart follows the account filter, Compare sample counts per unit, currency warning | done |
| 8 sorting unknown last | done (also for the new named sorts) |
| 9 open positions: zero observed vs missing; collector health apart from EA attachment evidence; date validation; audit cache key = data generation; audit stage 9 reconciles feed ↔ grouping ↔ route ↔ export with actual deltas | done |
| 10 CSV times to the second (server time), source revision, generation and refresh status in online and offline builds | done |

## 11. Not tested — please read before relying on it

- **Winner list:** none was supplied. Give me the routes and I will print the table for exactly those (and a filtered workbook of them).
- **Staging artifact with the real Drive connector:** not done — it needs a published staging artifact (your go-ahead). The loader tests use stubs of the Drive connector and of the folder handle; a real connector, its authorisation and real network failures are untested by me. You loaded the full fleet through the folder loader with a test handle; I did not.
- **Full fleet:** only five accounts (59,499 trades) were loaded by me; speed and memory at the full size are untested here.
- **Offline folder picker** itself (the browser's directory chooser and permission prompt): the loader is exercised through a handle stub with the API's shape.
- **Archives:** real `archive_` files were not loaded; the archive toggle, orphan handling and conflict rule were tested with a synthetic archive file only. Default stays "history included" — it is labelled everywhere; say if the Friday ranking should use "current build only".
- **Build script variant:** not compiled or run (no PowerShell here); until you test and swap it in, drawdown inside one 5-minute slot is flagged "lower bound" for compressed feeds.
- **Health / EA evidence** beyond the 3 log days of the real `health_events.csv.gz` that was loaded with 5 accounts' trades.
- **Excel the program:** the workbook was read back with a zip/XML reader, not opened in Microsoft Excel. Workbooks with more than 150,000 child orders leave the Tickets sheet out by design.
- **Compare windows from snapshots**, **mixed currencies** (code-reviewed only) and **floating drawdown per route** (not recorded per magic, by design).
- **Your own scripts** (`test_all_tabs.py`, `replay_v157.py`, `verify_feed.py`) were not re-run against this build.

## 12. What I need from you

1. The winner list (or "all roster routes").
2. A go-ahead to publish a **staging artifact** (a separate private page, not v157) so the Friday-route repeat, a cross-account pair and the filtered workbook can be run through the real Drive connector.
3. "approved" to publish v158 to the existing artifact — only after you have seen the screenshots of the changed screens.
4. Whether to put this report and the tables into the reviewer's Drive folder.
