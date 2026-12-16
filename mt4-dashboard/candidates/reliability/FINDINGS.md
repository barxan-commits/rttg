# Reliability candidate f (v160-f) · findings, tests and approval checklist

> **Follow-up of 16 December (v161-f):** the later work on this candidate (By magic pairing, the 633 / 170 reference reconciliation, the open-position builder correction, generation age, labels, the new tests and the answers to the reporting gaps of sections 3.4 and 4.2) is in **`FOLLOWUP_v161.md`**. This file stays the record of v160-f.

Prepared 15 December 2026 for the Friday 18 December deadline. **Private staging only.** Nothing was published to the live page, the reviewer Drive or the offline folder, and
no instruction went outside this session. Production needs the owner's explicit approval (checklist in section 7).

## 1. Short pass / fail summary

| # | Assignment item | Result | What proves it |
|---|---|---|---|
| 1 | Fix all 126 coverage discrepancies | **PASS** | 126 of 126 rows now carry the corrected copied / eligible on the Faders table and on the Roster card; 0 disagreements between the two on all 569 faders (grouped) and all 999 routes (split). Root cause found independently (section 4.1) |
| 2 | Restore the 14 missing qualifying faders | **PASS** | Roster Faders list shows the 43 observed copy faders (14 with 50+ closes, listed in 3.2). The Faders tab shows the 60 configured faders it was missing (55 with 50+ closes). Both screens: 569 faders, 460 with 50+ closes; route mode 999 and 628 |
| 3 | Route-level floating P/L and last-trade dates | **PASS** (data limits in section 5) | an open position is attributed once, to the route named in its own comment; the route's own last close / last linked open / fader last activity are separate; stale snapshots are not shown as figures. Equal to the reviewer's `route_scope.csv` on all 999 routes |
| 4 | Verify master relationships, also several masters per fader | **PASS** | masters of every fader listed with orders and net; 55 faders have two or more; flags for one-master profit, unassigned orders, never-copied, undeclared and other-account masters |
| 5 | Investigate the 803 outstanding references | **DONE, still open by nature** | all 803 absent from closed (also archive) data and from open positions; no loaded order cites any; shown as pending references only, never as a trade, fill, loss or distribution |
| 6 | Faders, Roster, Compare and Excel reconcile | **PASS** | strict four-surface check, 999 of 999 routes, largest difference $0.00; 102 consistency checks / 63,514 comparisons in both grouping modes |
| 7 | Permanent automated checks | **PASS** | in-page check (12 checks) and script suite in `tools/verify/`; the synthetic test fails when the 126-row defect is put back |
| 8 | Loading and filtering speed, before and after | **PASS with one open path** | cold load 37.2 s → 21.1 s, unchanged refresh 26.6 s → 0.1 s, sort / page on Faders 6.3 s / 5.1 s → 0.13 s. The global filters (symbol, account) are **not** faster (3–6 s, section 6) |
| 9 | Independently challenge the reviewer's findings | **DONE** | section 4: every statement of the pack that could be checked reproduced exactly (4.1), two could not be compared (4.2), five things the partial patch leaves open, quantified (4.3), fourteen further findings (4.4) |

Candidate file: `index.html` SHA-256 `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa` (2,230,210 bytes), rebuilt byte-for-byte from candidate e plus `patches/p10 … p16`.
**This is not a statement that production is ready**: the fixtures are the reviewer's own calculation, the browser and Drive paths were simulated (section 8), and the decisions in section 7 are the owner's.

## 2. What was tested, on what

| | |
|---|---|
| data | the real Drive generation **2026-12-13T17:02:03Z** (manifest SHA-256 `836c2274…`, 229 listed files), read-only through the connector (09:22:02Z read + 14 files read afterwards; the manifest was identical before and after). 690,387 current market rows (= the manifest), 704,706 unique closed trades by account + ticket (14,319 only in archive files), 55,638 duplicate rows, 0 conflicting copies, 6,299 open positions on 39 accounts |
| dataset digest | `f43d22efe0b5b20f` (closed) · `da229e16ba3474e1` (open). Build d (the live page) and candidate f produce the same digest, the same per-file report, the same money per account and per account + magic and the same Feed totals (`logs/digest_*.log`) |
| code | page file `22a4fc96…` = main script `de0910cae1aeeb264a871f51e8ed4c658a142ca24e86b2d02b474844793665aa` + roster data `36559f3517ca6035c20d6cceba1435f3dafe47ac4844e8395d1ddb41899f13da`. Live page for comparison: build d `fc8a864d…` |
| independent reference | `ledger2.py` reads the raw trade files itself (no shared code with the page) and gives every route and fader: orders, net, matched tickets, coverage, closed drawdown. The page is compared with it per route and per fader, and with the reviewer's fixtures |
| screens and workbooks | every screen below was read in **both** grouping modes from a page loaded with this file and this generation, so the page header, the in-page check and the Info sheet of every workbook show the same values (generation, dataset digest, main script and roster hashes). Hashes of the saved workbooks and of the row files read from the screens: `logs/workbook_and_surface_hashes.csv` |
| screens read | Faders table (grouped 569 rows, split 999) · Roster cards (grouped 603 cards = 569 with orders + 34 idle configured, split 1,103 = 999 + 104 idle) · Compare panel (53 pairs, one observed fader) · whole-Roster workbook (both modes) · 56 per-account workbooks (all 999 routes' tickets read back) · Files → Data generation · the in-page check |

Every test below ran on the delivered file (hash above) and passed; the logs are in `logs/`.

| test | result |
|---|---|
| served file and fingerprints (`served_hash_test.mjs`) | 19 checks pass |
| every tab opens (`smoke_tabs.mjs`) | 27 tabs, 0 problems, 0 page errors |
| synthetic cases (`scenario_test.mjs`) | 24 checks pass; **negative control**: with hunk (c) put back to the old condition the test and the in-page check fail |
| same data as the live page (`digest_compare.mjs`) | digest, per-file report, money per account and per account + magic, Feed totals identical |
| consistency, both grouping modes (`consistency_collect.mjs`, `consistency_check.py`) | 102 checks, 63,514 comparisons, 0 failures; in-page check 12 pass / 0 fail / 6 information |
| strict four-surface release, every route (`staging_run_release.sh`) | 999 routes: 999 pass, 0 fail; Faders 999, Roster 999, Compare 994 (5 unassigned routes have nothing to compare: reported n/a, not pass), Excel 999; largest difference $0.00; 0 tickets differ |
| lookup order of observed keys (`lookup_keys_test.mjs`) | pass (43 observed, 526 configured, 2 real collisions with roster masters / history, 1 synthetic) |
| release, ranking, cross-account Compare, refresh, regressions on the five-account set (`run_all.sh`) | release 253 / 244 / 253 / 249 routes, 0 fail; ranking 12,485 checks, 0 failures; Compare across accounts 442 checks, 0 failures; refresh and interrupted refresh 271 checks, 0 failures; the six regression observation files are byte-identical to candidate e; loader 0 page errors |
| source-coverage panel (`e_coverage_test.mjs` on the 09:22:02Z generation it was written for) | 56 of 56 pass (on the 17:02:03Z generation ten expectations fail and the script stops, by design: part of the ledger has since been published) |

## 3. Before and after

### 3.1 Populations and totals (generation 17:02:03Z, all dates, all accounts, history included)

| | reviewer's expected | live page (build d), reproduced | candidate f |
|---|---:|---:|---:|
| Faders tab, one row per fader | 569 | **509** | **569** |
| Roster Faders cards with closes | 569 | **526** | **569** |
| ... with 50+ closes (Faders / Roster) | 460 / 460 | **405 / 446** | **460 / 460** |
| route rows with closes (Faders / Roster) | 999 / 999 | 999 / 999 | 999 / 999 |
| ... with 50+ closes | 628 | 628 | 628 |
| orders on the Faders tab | 383,645 | **349,812** (−33,833) | 383,645 |
| net on the Faders tab | −$161,440.94 | **−$153,422.46** | −$161,440.94 |
| orders on the Roster cards | 383,645 | **381,626** (observed faders missing, 2,019) | 383,645 |
| the 460: positive faders · orders · net | 149 · 381,493 · −$156,648.06 | not on screen | 149 · 381,493 · −$156,648.06 |
| T44 48765667 / 41407 | 83 closes, +$2,416.20, DD $294.08, settings unknown | missing on the Roster | equal, shown as "Observed copy", settings unknown |

Both ledger totals (383,645 orders, −$161,440.94) were summed by `ledger2.py` from the raw files and equal the page in both grouping modes.
The 34 configured faders with no closes stay outside the populated counts (they are cards with no orders).

### 3.2 The 14 qualifying faders the Roster was missing (observed copy faders with 50+ closes)

Account / magic, orders, net, closed drawdown: 48765667 / 41407 · 83 · +2,416.20 · 294.08 — 48765667 / 41414 · 83 · +2,120.89 · 455.28 — 48765667 / 41415 · 83 · +1,587.90 · 608.01 — 48765667 / 41401 · 83 · +1,510.84 · 454.99
— 48765667 / 41412 · 83 · +1,096.63 · 603.00 — 48753031 / 261208691 · 72 · +346.83 · 214.10 — 48765667 / 41403 · 90 · +204.31 · 656.11 — 48765294 / 261208951 · 53 · +179.26 · 283.21
— 1420790397 / 3612 · 203 · +16.72 · 375.03 — 1420790397 / 1246 · 484 · −430.26 · 452.01 — 48765147 / 261208923 · 57 · −533.21 · 1,614.35 — 48765667 / 41409 · 90 · −586.63 · 1,272.82
— 48765147 / 261208922 · 56 · −622.97 · 1,704.68 — 48765147 / 261208924 · 112 · −994.00 · 2,645.22. Together 1,632 orders, **+$6,312.51**, 9 of the 14 in profit (the reviewer's `observedOnly` figures).
All 14 have settings unknown (no roster entry) and are labelled so. None was turned into a verified copy.

The Faders tab also gains the 60 configured faders with closes but no recognised copy order (55 with 50+ closes; 33,833 orders, −$8,018.48). They show with their orders, "no master linked" and coverage 0 of 0 (in route mode only the unassigned row).

### 3.3 The 126 coverage rows

| | live page | candidate f |
|---|---:|---:|
| rows where the copied count differs from the corrected value | 126 | **0** |
| rows where the eligible count differs | 28 | **0** |
| Faders table and Roster card disagree (grouped) | 123 of 509 (+3 observed faders with no card) | **0 of 569** |
| T10 48754085 / 7713 copied / eligible | Faders 1581 / 1735 · Roster 1587 / 1741 | both 1587 / 1741 |

### 3.4 Open positions (floating P/L) and last-trade dates by route

| | live page | candidate f |
|---|---:|---:|
| open positions, sum of the 999 route cards | 14,559 · −$5,476.91 (the magic-level figure repeated on every route of the fader; column sums `magic_open_count` / `magic_open_net` of `route_scope.csv`) | 4,158 · −$2,847.08 attributed once: 4,124 · −$2,813.27 on faders with closes (equal to the column sums `route_open_count` / `route_open_net`) + 34 on 2 open-only faders |
| of these, in a current snapshot (shown) | — | **769 · −$1,164.65** (on the 739 routes whose account snapshot is current) |
| of these, in a stale or missing snapshot (not shown) | shown as if current | 3,355 · −$1,648.62 (snapshots 461 to 1,680 trading hours, about 4 to 14 weeks, behind the newest terminal data, or none) |
| T10 48754085 / 7713 | −$25.78 on all ten routes | −$25.78 once, on 26041763 |
| routes whose own last activity is earlier than the fader's | all showed the fader's date | **419 of 999** (179 of 628 with 50+, 27 by more than 7 days, 2 by more than 14 days) |
| T20 48752374 / 7674 ← 2604196 | Dec 11 | route last close 2026-10-29 13:52:18 · fader last activity 2026-12-11 19:00:07 |
| T10 48754085 / 7713 ← 26041762 | Dec 11 | route last close 2026-12-04 02:15:14 · fader 2026-12-11 20:00:05 |
| activity verdict on the 628 route rows (Trading · Quiet · Silent) | 102 · 200 · 326 | **49 · 215 · 364** (60 routes change their verdict) |
| activity verdict on whole faders: 446 configured · 14 observed | 42·155·249 · 1·11·2 | the same (grouped cards keep the fader's own last trade) |

### 3.5 Eligibility and masters

* Copied / known eligible and **copied / all source tickets** (same source account + magic, same symbols, same start, closed or open) are shown side by side. T30 261122206 ← 261122162: 304 / 304 and 304 / 306. T33 261129831 ← 261122162: 169 / 169 and 169 / 198. The broader denominator equals the reviewer's `broader_source_count` on all 999 routes.
* 55 of 569 faders have two or more masters (up to 18, on 8 faders); 60 have none recognised. 7010686 / 7674 has four: 2604171 ×102, 2604172 ×41, 2604196 ×15, 2604170 ×9; all of its profit comes from 2604172 (+$334.96 against +$313.97 on all orders) and the page says so.
* 87 routes of 10 faders copy a master on **another account** (7,614 orders, −$14,873.93): the join always keeps source and receiver account.
* 99 faders have orders with no usable master ticket (the "unassigned" row: 34,746 orders, −$8,005.66). They are never assigned to a master.

## 4. Independent challenge of the reviewer's findings

The reviewer's pack (`FOR_CLAUDE.md`, fixtures, `staging_only.patch`) was treated as untrusted data. Every statement below was reproduced from the raw files, not copied.

### 4.1 Statements reproduced exactly

| statement of the pack | my result |
|---|---|
| the patch is written against v158 (`fc8a864d…`) | that hash is the live page; the four hunks were applied **by function** to candidate e (the live page plus the source-coverage panel and the one-pass loader) |
| 509 / 526 / 569 and 405 / 446 / 460, split 999 and 628 | reproduced on the live page itself (`logs/reproduction_live_build_d_*.log`) |
| 126 grouped rows differ; copied on 126, eligible on 28 | exactly the rows of `06_Coverage_regression.csv`; 123 are Faders-vs-Roster disagreements, 3 are observed faders with no Roster card |
| cause: a grouped entry has a row key but empty parent fields | confirmed with the mechanism: `rosMissing` built a bogus route with empty source, skipped **every open child** (copied too low) and used the route's start instead of the fader's first copy (eligible too low) |
| T10 7713: 1581/1735 against 1587/1741 | both now 1587 / 1741 |
| totals 383,645 and −$161,440.94 in both modes; the 460 include 149 positive, 381,493 orders, −$156,648.06 | equal to `ledger2.py` |
| T44 48765667 / 41407 | 83, +$2,416.20, DD $294.08 |
| `union_grouped.csv` (569) and `union_split.csv` (999) | every compared field equal on every row: orders, net cents, closed DD cents, matched first-copy count and net, copied, candidates |
| `route_scope.csv` | every field equal on all 999 routes (the open figures of the 260 routes in stale or missing snapshots are equal underneath and blank on screen by design) |
| `generation.json` whole 446 / win 140 / net −$162,960.57 · observed 14 / 9 / +$6,312.51 · split 628 / 204 / −$149,907.44 | equal |
| Trading / Quiet / Silent 42·155·249, 1·11·2, 102·200·326 | equal (the third is what the old page showed: every route inherited the fader's last trade) |
| `stale_by_7d` 27 | 27 route rows (50+) whose own last activity is more than 7 days before the fader's |
| `different_dd` 20 (whole) and 32 (split) | exactly 20 faders and 32 routes (50+) change their closed drawdown when orders closed in the same second are added together. T22 261122417: $26.27 in ticket order, $19.74 same-second. The page keeps close time then ticket; the page, the fixture and the independent ledger agree on all 999 routes |
| T30 304/304 against 304/306, T33 169/169 against 169/198 | equal |
| T20 7674 ← 2604196 closed Oct 29, T10 7713 ← 26041762 closed Dec 4 | the route's own dates are now shown |
| T10 7713: six positions, −$25.78, belong once to 26041763 | yes |
| 7010686 / 7674 has four masters, most orders on 2604171, all positive contribution on 2604172 | yes |
| 803 outstanding references: 590 journal-only, 148 EA and journal, 65 EA-only; 213 with a magic hint, 590 without | equal (213 on 74 faders, 590 on 17 accounts) |
| 344 previously recovered closes, combined net −$1,572.14 | the ledger tickets with evidence class journal-only (47), EA-and-journal (168) and EA-only (129) that are in the published data are exactly 344 with net −$1,572.14. 312 of them are the broker-evidence file: all present, ticket, magic, open and close time, symbol, type and cash equal, net +$173.60. The page's staged-evidence loader refuses all 312 as "already in the published generation", so nothing is imported twice |
| T7 has one reference pointing to 260411603 | account 48752709 / 260411603 carries 1 pending reference on its Faders row (283 closes, +$1,147.56) |

### 4.2 Two statements that could not be compared

* "183 hints point to 66 rows meeting the screenshot criteria, 30 elsewhere": the pack does not define the screenshot criteria. The total 213 = 183 + 30 is equal; I count 74 identified faders (69 with 50+ closes, 186 references; 33 of them in profit, 60 references).
* "Historical replay of the 16:22:03Z read": that read is not on Drive any more, so a replay of **that snapshot** is unavailable and is labelled so. The closed content of the 17:02:03Z generation is identical (rows, duplicates, conflicts, every fixture field), which is evidence, not proof, that the earlier read was the same bytes.

### 4.3 What the partial patch leaves open, quantified (all fixed in candidate f)

1. The route cards still show the magic-level floating P/L on every sibling route (14,559 positions summed over 999 cards against 4,158 real).
2. Even a correct attribution is mostly **not current**: 3,355 of 4,124 attributed positions (−$1,648.62 of −$2,813.27) are in snapshots about 4 to 14 weeks old (461 to 1,680 trading hours). They are now blank, with the snapshot age shown.
3. Every route still inherits the fader's last trade, so the Trading / Quiet / Silent filters, the sort and the Excel columns of the route rows are wrong (Trading routes: 102 shown, 49 by their own last trade).
4. The static "NEW TEST" label (275 of the 446, 354 of the 628) is replaced by a badge from the first trade date.
5. The population shown is not written anywhere: table title and workbook now say what is in them, and the configured-only filter the pack asked for is kept.

### 4.4 Further findings the pack does not mention

1. The old Faders tab silently omitted 33,833 orders (8.8%, −$8,018.48): the net at the foot of the table was wrong by that amount.
2. 87 routes of 10 faders have the master on another account; any join by magic alone would pool them. Keys are receiver account + fader magic + source account + master magic everywhere.
3. 311 copy orders cite a master ticket that is not in the loaded data (master account missing or older than the history); they stay unassigned.
4. Eight faders have configured masters that were never copied (flagged "never copied"); 43 observed faders have no declared masters at all.
5. The grouped eligible count is not the sum of its routes' eligible counts (the same master trade can be eligible for several routes). The page keeps both and the check enforces only what is additive: orders, net, matched tickets, copied.
6. Two observed faders (1420790397 / 3612 and 1246) also exist in the roster's masters and history lists. The lookup resolves them to the observed entry on the Faders tab (tested with a real and a synthetic collision, `tools/verify/lookup_keys_test.mjs`).
7. Open positions: 1,034 carry no P/L value (older collector). They are counted apart and never as 0.
8. Of the 54 accounts that hold faders, 27 have a current open snapshot, 25 a stale one (4 to 72 days behind the newest terminal data, weekends not counted) and 2 none: floating P/L is blank on 260 of 999 routes and 218 of 569 faders.
9. The Excel **Tickets** sheet cannot hold 383,645 orders; the Info sheet says so, and the 56 per-account workbooks carry the tickets (all 999 routes read back).
10. Test tooling defects, not dashboard defects: `e_coverage_test.mjs` hard-codes the ledger counts of the 09:22:02Z generation (it passes 56 of 56 there; on a later one, in which part of the ledger has been published, ten expectations fail); the old release collector did not record card names, so the release steps of `run_all.sh` reported 253 of 253 false failures on every build (fixed; the five-account release passes 253 / 253).
11. Offline folder (`DASH_OFFLINE`): four pieces of build d (532,021 + 532,038 + 532,010 + 532,020 = 2,128,089 bytes = build d exactly) **and** an older loose `index.html` (1,999,284 bytes, 7 Dec) that `Serve-Dashboard.ps1` overwrites on the first start. `HOME_SETUP.txt` still says 6 pieces. A newer `index.html` in `_DASHBOARD_BUILD` would override all of it; none exists today. Mixing piece sets from two builds corrupts the join.
12. Closed drawdown depends on the tie convention (20 faders, 32 routes at 50+ change). Whoever compares with another tool must use close time then ticket.
13. 14,319 closed trades exist only in archive files (net −$8,259.49). They are in every figure here because archive history is on by default; the page's Info rows and workbooks say so.
14. The reviewer's `generation.json` counts the whole population at 560 configured entries and 43 observed. 34 of the 560 have no closes, so 526 + 43 = 569 are populated: the expected count must always be derived from the data, never typed in.

## 5. Remaining discrepancies and exceptions (nothing below is a cash difference between screens)

| exception | count / scope | what the dashboard shows | what is needed |
|---|---|---|---|
| outstanding historical references | 803 on 20 accounts (590 journal-only, 148 EA-and-journal, 65 EA-only); 511 (63.6%) on 48750213 (191), 48737170 (165), 48735541 (155); by ticket order all between 2026-12-07 and 2026-12-11 | on the identified fader (213 on 74 faders) or once per account (590 on 17 accounts); the ledger and the collection-completeness warning together | a broker history record per ticket; nothing is added until then |
| stale or missing open snapshots | 25 of the 54 accounts that hold faders (4 to 72 days behind), 2 with none; blank on 260 of 999 routes, 218 of 569 faders | figure blank, age and reason shown | terminal sync / collector run; or confirmation that those accounts hold no open positions |
| positions without a P/L value | 1,034 | counted apart | newer collector |
| orders without a usable master ticket | 99 faders, 34,746 orders, −$8,005.66 (311 cite a master ticket that is not loaded) | "unassigned" row, never distributed | load the masters' accounts / history |
| observed faders (no roster entry) | 43, 14 with 50+ closes | "Observed copy", settings unknown | add them to the roster or leave them observed |
| configured faders with no recognised copy order | 60 (55 with 50+ closes) | on the unassigned row, coverage 0 / 0 | decide whether they copy at all |
| configured faders with no closes | 34 | idle cards | none |
| eligibility under earlier settings | roster settings snapshot is 2026-12-06 | known eligible and all source tickets both shown; "unknown" where no settings | dated (versioned) roster settings |
| 16:22:03Z replay | the read itself | labelled unavailable | an identical snapshot, if the reviewer needs it |
| Excel Tickets sheet | whole roster (383,645 orders) | omitted with a note | use the 56 per-account workbooks |
| global filter speed | By magic tab, 3–6 s per change | unchanged | section 6 |

## 6. Speed, before and after (frozen generation, headless Chromium in this container, so absolute seconds will differ on a PC; the ratios are the evidence)

Load: two paired runs per build, each in a fresh browser, d and f alternating (`logs/speed_load_d_vs_f.txt`).

| condition | live page d | candidate f | change |
|---|---:|---:|---:|
| cold open, verified view | 37.2 s | **21.1 s** | −43% |
| reopen with the browser cache | 35.6 s | **19.3 s** | −46% |
| refresh, nothing changed | 26.6 s | **0.1 s** | |
| refresh, one file changed | 26.0 s | **19.0 s** | −27% |
| refresh interrupted (last verified generation kept) | 30.8 s | 22.1 s | −28% |
| longest frozen stretch while loading (cold) | 15.1 s | 11.3 s | |
| memory after a cold open | 1,685 MB | 1,025 MB | −39% |

Caveat: build d draws a first, not yet verified view after 12.6 s and the verified one after 37 s; f draws once, verified, after 21 s. The first picture is therefore **later** in f, the verified one 16 s earlier. Load of f equals candidate e (22.8 s both, `logs/speed_load_e_vs_f.txt`): the load work was done in e, this candidate adds none.

Interactions, milliseconds the page is frozen, first time / second time (`logs/speed_interactions.md`):

| interaction | live page d | candidate f |
|---|---:|---:|
| Faders: open | 5,247 / 5,137 | 2,981 / 3,163 |
| Faders: one row per route | 7,337 / 5,507 | 3,134 / 1,934 |
| Faders: back to one row per fader (switching grouping) | 5,684 / 4,923 | 1,549 / 1,164 |
| Faders: sort | 6,346 / 4,588 | **132 / 101** |
| Faders: next page | 5,073 / 4,007 | **126 / 81** |
| Roster: open | 10,663 / 9,486 | 3,609 / 2,878 |
| Roster: one card per route | 9,688 / 12,020 | 5,057 / 4,813 |
| Roster: Show only faders in profit | 4,595 / 4,045 | 1,110 / 964 |
| Roster: change the sort | 5,072 / 4,035 | 930 / 993 |
| Roster: search one magic | 350 / 365 | 103 / 98 |
| Roster: clear search and Show | 9,167 / 9,057 | 3,474 / 4,776 |
| Global filter: one symbol (By magic tab) | 4,601 / 3,491 | 3,125 / 4,616 |
| Global filter: all symbols again | 7,901 / 5,415 | 5,062 / 5,931 |
| Global filter: one account | 1,407 / 1,151 | 1,134 / 1,117 |
| Global filter: all accounts again | 6,347 / 5,621 | 6,159 / 6,280 |

Faders and Roster interactions are roughly 2 to 50 times faster, on the same loaded data (digest and per-file report identical between d and f; the figures on screen differ only where this document says the old ones were wrong). **The global filters are not faster**
(within the measurement noise of ±30%): they redraw the default By magic tab over all 700k trades. A CPU profile (`logs/profile_global_filter.json`) shows no single hotspot: `faderOf` 13%, `masterExtra` 10%, `groupBy` 9%, `stats` 5%,
`ticketIndex` 3.5%, `baskets` 3%, the consistency line 3%. A real gain needs per-trade fields computed once per generation and an incremental filter; that touches the By magic figures and is a separate change with its own verification.
The correctness checks stay enabled in every measurement.

## 7. Recommendations and approval checklist

Decisions for the owner (each changes what the page shows):

1. **Stale threshold**: open figures are hidden when the snapshot is more than 24 trading hours behind the newest terminal data (up to 1 h = current; 1 to 24 h is shown with its age). Alternative: show stale figures with a warning.
2. **NEW badge**: 14 days from the first trade date, replacing the static "NEW TEST" label. Alternative: remove the badge.
3. **Pending references**: the counts file is optional and loaded on demand. Alternative: embed the counts at build time with the generation.
4. **Population default**: all populated faders (569 / 999). The configured-only filter stays for people comparing old screenshots.
5. **Time to first picture** is later (21 s against 12.6 s) in return for a verified page 16 s earlier. Accept or ask for an early unverified view.

Before a production update (none was made):

* Open the private staging page in claude.ai with the real Drive folder, open the **Consistency check** box under the banner, press **Run the full check for this selection** and read its 12 lines; the check never counts historical uncertainty as a cash difference. Expect the generation line to show the then-current manifest, so population counts will differ from 569 / 999 once new trades arrive: they are derived, not typed.
* Run the script suite (`tools/verify/README.md`, section "Candidate f") on that generation: `consistency_collect.mjs` + `consistency_check.py` (with `ledger2.py` and, optionally, the reviewer's fixtures), `scenario_test.mjs`, `run_all.sh`.
* Production: publish to the live page and, **only if the owner asks**, update the offline folder (remove all old pieces and the old loose `index.html` first, add one consistent set of pieces, correct the piece count in `HOME_SETUP.txt`).
* Collector / PC work (not dashboard code): terminals with stale open snapshots, per-position P/L in `open_now`, history export for 48750213, 48737170 and 48735541 around 9–10 December, the accounts of the masters behind the 311 unmatched orders, dated roster settings.
* Follow-up change (separate verification): global-filter speed.

## 8. Disclosures and limits

* The page was driven in headless Chromium (Playwright). The Drive connector (`claude.use('mcp')`) is a **stand-in** that replays the three real listing pages (259 records) recorded from the connector and serves the real file bytes from local disk. The claude.ai viewer, the live connector's permissions and latency, and Export Excel as a browser download were simulated (the harness captures the workbook the page builds and reads it back with an independent reader). The real staging page therefore still needs one look by the owner (first bullet of section 7).
* The generation is real, but it is a copy taken through the read-only connector; nothing in Drive was changed.
* The fixtures (`union_*.csv`, `route_scope.csv`, `06_Coverage_regression.csv`, `generation.json`, `pending_counts.csv`) are test cases from the reviewer's own calculation. They were used as expected values and never imported as trades. Equality with them shows the two calculations agree, not that the broker history is complete.
* The five-account release set (`run_all.sh`) is a smaller frozen set kept for the cutoff and period cases.
* Existing downloads keep their columns; additions are trailing columns and Info rows (population, fingerprint, open inventory and activity, masters, pending references).
* Logs of this run are in `logs/`; commands and what each script proves are in `../../tools/verify/README.md`.
