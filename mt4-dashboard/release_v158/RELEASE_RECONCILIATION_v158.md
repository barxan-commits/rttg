# Release reconciliation — MT4 Dashboard v158 (candidate)

Prepared 10 Dec 2026 for the Friday review (ends Sat 12 Dec 2026 00:00 Israel time).
Decision screen: **Roster → Faders → One row per fader ↔ master**. Result: **every route PASS on every surface that can show it; 0 FAIL.**
Nothing from this work is published yet (the published artifact is still v157); the build below is the candidate.

## 1. What was tested (candidate record)

| item | value |
|---|---|
| candidate revision | git `b769dd6` on `claude/session-dxnzui` (repo `barxan-commits/rttg`), dashboard build string `v158 (2026-12-10)` |
| candidate file | `mt4-dashboard/index.html`, 2,086,173 bytes, SHA-256 `0920cc42c6f74ff4ee71f01af4a73412d111ed041b539d10d3326f9a371fa126` |
| reviewed base | v157, SHA-256 `C0346A52…4B26B3` (verified identical to the v157 we had published) |
| data generation | `_DASHBOARD` files read 9 Dec 2026 ~23:26 UTC: trades of 48753031 (T15), 48754085 (T10), 48761286 (T30), 48763182 (T33 receiver), 48763186 (T33 source) = **59,499 closed trades**, content digest `1980f0a3c033da6d` |
| archive mode | history included (no `archive_` file was in this set, so it equals "current build only" for this data) |
| broker-time interval | first close 2026.10.16 15:43:13 → last close 2026.12.10 00:15:12 |
| cutoffs / period tested | none (all data) · cutoff 2026.12.09 21:11:00 · cutoff 2026.12.09 23:41:00 · period from 2026.12.01 00:00 |
| filters | none (all accounts, magics, comments, symbols) |
| winner list | **not supplied** — so the check covers every route in these five accounts (253), which includes all seven acceptance routes |
| independent reference | `tools/verify/ledger2.py` (Decimal arithmetic, written from the handoff definitions, shares no code with the dashboard) |

## 2. Release table (summary; the full per-route tables are the CSV / MD files next to this report)

| case | routes | PASS | FAIL | Feed/Faders | Roster → Faders | Compare | saved Excel (read back) | largest $ difference |
|---|---:|---:|---:|---|---|---|---|---:|
| all data | 253 | 253 | 0 | 253 PASS | 251 PASS · 2 n/a | 232 PASS · 21 n/a | 251 PASS · 2 n/a | 0.00 |
| cutoff 2026.12.09 21:11:00 | 244 | 244 | 0 | 244 PASS | 242 PASS · 2 n/a | 232 PASS · 12 n/a | 242 PASS · 2 n/a | 0.00 |
| cutoff 2026.12.09 23:41:00 | 253 | 253 | 0 | 253 PASS | 251 PASS · 2 n/a | 232 PASS · 21 n/a | 251 PASS · 2 n/a | 0.00 |
| period from 2026.12.01 | 249 | 249 | 0 | 249 PASS | 247 PASS · 2 n/a | 231 PASS · 18 n/a | 247 PASS · 2 n/a | 0.00 |

What was compared, per route and per surface: parent and child ticket counts, coverage numerator and denominator, first-copy and linked-leg nets, matched master net,
total and unassigned, capture % (and the same reason text when it is blank), closed drawdown and net ÷ DD of the same first copies, trading days, unique baskets, and every
bucket (first / repeats / PREWIN / extras / PREWIN-only / extras-only / before the dates / awaiting master close / unresolved / not copies). Cash to 1 cent, counts exact.
The saved workbook is read back and its Tickets sheet is compared **ticket by ticket** with the ledger (child sets per bucket, parent set, row count, sum): 0 differences.

"n/a" is stated, not skipped: Roster and Excel are n/a for **2 routes that are not roster faders** (their magics are not in the roster file, so only the Feed tab can show them);
Compare is n/a for the **unassigned rows** (no master by definition: 19 in the all-data case) and for the same 2 non-roster routes.
Compare was read for pairs of routes of the same receiver account (common window = the account's data), so every other route appears in at least one pair.

**The check can fail.** Run on a copy with two injected defects (the old unsorted drawdown order, one first-copy ticket dropped from the Tickets sheet) it reports 216 of 253 routes FAIL,
largest difference $209.45, and names the missing tickets (e.g. `first: only ledger 2056395246 · parent 2056395237`).

## 3. The seven acceptance routes

| route (receiver / fader ← source / master) | matched master tickets | matched master net $ | first-copy net $ | loss captured | coverage copied / eligible | closed DD $ (first copies) | baskets | feed | roster | compare | Excel | largest $ diff | ticket diffs | result |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|---|---|---:|---:|---|
| 48761286 / 261122206 ← 48761286 / 261122162 (T30) | 265 | −5,559.97 | 5,204.57 | 93.6% | 265 / 265 | −957.85 | 95 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48761286 / 261122206 ← 48761286 / 261122167 (T30) | 62 | −1,029.11 | 876.08 | 85.1% | 62 / 62 | −450.16 | 22 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48754085 / 7713 ← 48754085 / 260419822 (T10) | 120 | −250.03 | 135.43 | 54.2% | 120 / 126 | −361.52 | 54 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48763182 / 261129842 ← 48763186 / 261122304 (T33) | 24 | +204.42 | 291.75 | blank — Master profitable | 24 / 24 | −0.73 | 24 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48763182 / 261129842 ← 48763186 / 261122305 (T33) | 27 | −140.10 | 74.82 | 53.4% | 27 / 27 | −3.45 | 27 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48753031 / 7691 ← 48753031 / 2604172 (T15, PREWIN) | 886 | −2,443.67 | 958.23 | 39.2% | 912 / 978 | −1,797.46 | 433 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |
| 48753031 / 7694 ← 48753031 / 2604171 (T15) | 1,435 | −166.11 | −206.05 | −124.0% | 1,435 / 2,975 | −380.52 | 269 | PASS | PASS | PASS | PASS | 0.00 | 0 | PASS |

7691: v157 counted PREWIN legs as first copies (912 parents, +1,681.18 against −2,792.87). v158 counts 886 base-copy parents; the 734 PREWIN orders (+812.56) sit in their own bucket
(604 on matched parents +321.74, 51 orders on 26 PREWIN-only parents +405.58 — a separate population — and 79 unresolved, +85.24 on the unassigned row).

## 4. The repeat cases the handoff asked for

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
| loader (stub Drive) | pinned to the manifest; archive toggle; manifest count mismatch, failed download or a folder that changes while it is read all keep the last complete generation on screen and retry (even with unchanged file metadata); first load with a failing file shows an incomplete state with a Retry button |

## 5. Defects the check itself found (all fixed in this candidate)

1. The Roster card's and Compare's closed drawdown of the matched first copies used a different tie order than the Feed and the Excel (e.g. route 48754085 / 7714 ← 260419822: card −406.39, ledger −405.96). One shared series now (close time, then ticket) feeds every surface.
2. Routes whose "master" is itself a fader (chains such as 7730 ← 7713) showed 0 eligible master trades; coverage now includes any trade as a master trade.
3. During test set-up: a leftover `//` comment had swallowed a statement in the By magic tab, and a partial paste unbalanced a bracket — both caught by the page-error check before this run.

## 6. Where each handoff item stands

| handoff item | status in v158 |
|---|---|
| Roster list: route = receiver + fader magic + source account + master magic everywhere; unassigned row; PREWIN as its own class; first copy = earliest base copy; per-child truncated-ticket resolver; capture definitions; cutoff time to the second; route-specific coverage; first-copy-only DD; Excel with a Tickets sheet | done, tested above |
| 1 / 2 Fader analysis labels, master dollars once, PREWIN parsing, coverage by distinct parents (no clipping) | done |
| 3 one data generation: manifest-pinned files, archive mode, row-count validation, keep last complete, retry, identical second load, generation + build in header, Files tab and every export | done in the dashboard; tested against a **stub** of Drive (see 7) |
| 4 equity drawdown inside one slot | dashboard side done; **`Build-DashboardData.equity-order.ps1` is an opt-in script that was not compiled or run here** |
| 5 master variants | done |
| 6 baskets (cash vs whole basket, partial/open flags, account + magic identity) | done |
| 7 strategy identity account + magic by default (fleet aggregate is a labelled toggle), Accounts chart follows the account filter, Compare sample counts per unit, currency warning | done |
| 8 sorting unknown last | done |
| 9 open positions: zero observed vs missing; collector health apart from EA attachment evidence; date validation; audit cache key = data generation; audit stage 9 reconciles feed ↔ grouping ↔ route ↔ export with actual deltas | done |
| 10 CSV times to the second (server time), source revision and generation in online and offline builds | done |

## 7. Not tested — please read before relying on it

- **Winner list:** none was supplied. Give me the routes and I will print the table for exactly those.
- **Full fleet:** only five accounts (59,499 trades) were loaded. A full-fleet load (≈667,000 trades, 86 accounts) was not run in a browser; speed and memory at that size are untested.
- **Real Google Drive:** the pinned-generation / retry / fallback logic was exercised against a stub of the Drive connector (search, download, listing changes, failures), not against the live connector, its authorisation or real network failures.
- **Offline folder picker** (File System Access API) and the 5-minute folder refresh: code path changed (same validation and fallback), not exercised.
- **Archives:** real `archive_` files (69,957 rows in the reviewer's scan) were not loaded; the archive toggle, orphan handling and conflict rule were tested with a synthetic archive file only. Default stays "history included" as before — it is now labelled everywhere; say if the Friday ranking should use "current build only".
- **Build script variant:** not compiled or run (no PowerShell here); until you test and swap it in, drawdown inside one 5-minute slot is flagged "lower bound" for compressed feeds.
- **Health / EA evidence** with a real `health_events.csv.gz` and `sync_all.txt`: only the status and open-positions files were loaded (6,868 open rows, 61 status accounts: 48 with positions, 14 observed at zero); log-based EA evidence shows "Unverified" in that test.
- **Excel the program:** the workbook was read back with a zip/XML reader, not opened in Microsoft Excel. Workbooks with more than 150,000 child orders leave the Tickets sheet out by design (not tested above that size).
- **Compare across accounts with different data windows:** only same-account pairs were checked; a cross-account pair uses the common window and is not covered by the table.
- **Currency:** all loaded rows are USD; the mixed-currency warning is code-reviewed only.
- **The reviewer's own scripts** (`test_all_tabs.py`, `replay_v157.py`, `verify_feed.py`) were not re-run against v158; `baskets()` keeps its call shape (`baskets(selected, allLegs)`) but its key is now account|magic|basket id.
- **Floating drawdown per route** is still "not recorded per magic" by design.

## 8. What I need from you

1. The winner list (or say "all roster routes").
2. "approved" to publish v158 to the existing artifact (I showed screenshots of the changed screens; nothing is published without it).
3. Whether to put this report and the tables into the reviewer's Drive folder.
