# Candidate f follow-up · v161-f · findings, tests and what is left for the owner

Prepared 16 December 2026 (UTC). **Private staging only.** Nothing was published to the live page, the offline folder or the reviewer Drive. Google Drive was only read (read-only connector); no source data, schedule,
account, terminal, permission or sharing setting was touched. Production needs the owner's explicit approval; none was given. `FINDINGS.md` stays the record of v160-f; this file is the record of the follow-up.

## 0. Hashes, build chain, what is preserved

| | |
|---|---|
| start | v160-f, SHA-256 `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa`, 2,230,210 bytes (the staging artifact's version 4) |
| final | **v161-f (2026-12-15)**, SHA-256 `«FINAL_SHA»`, «FINAL_BYTES» bytes · main script `«MAIN_SHA»` · roster data `«ROSTER_SHA»` (the values Files → Data generation → Fingerprints shows) |
| base | candidate e, SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` |
| rebuild | `bash patches/build_candidate.sh ../source-coverage/index.html out.html` asserts the base hash and applies p10 … p29 in order; every edit must match exactly once. The v160-f file is `git show 3acde4b:mt4-dashboard/candidates/reliability/index.html` |
| patches added | p17 By magic pairs · p18 pending references by generation · p19 generation age · p20 unavailable / separate labels / tie convention · p21 open-only inventory · p23 coverage under a date window · p24 settings history · p29 build label |
| preserved | every behaviour of p10 … p16. On the same generation the two builds agree on every number of Feed, Roster, Compare and the workbooks (`diff_surfaces.py`, section 5); the loader output (digest, per-file report, money per account and magic) of the live build d and of v161-f is identical (0 differing lines) |

## 1. Short result

| # | Request | Result | Where |
|---|---|---|---|
| 1 | Reconcile what changed since 13 Dec: 633 of 803 recovered, 170 left | **Confirmed independently** on the 2026-12-15T21:02:05Z generation (manifest SHA `39b44de7…`, the one the reviewer checked): 633 published exactly once, net −$3,729.12; 170 absent (75 with a magic hint, 95 without); 20 of 20 terminal totals and all 12 account totals of the counts file equal | section 2 |
| 2 | Recompute pending references per generation; no 803 on screen | **Done.** The page looks the reference list up by account + ticket on every generation; a counts file of another generation is dated and left out; no list = "not checked" | section 4.1 |
| 3 | Builder correction | **Staged and tested** (old vs staged builder on identical frozen inputs, 36 of 36; the owner's 26 checks pass under PowerShell 7.4.6). **Not run:** Windows PowerShell 5.1, the PC smoke test, a full staging build on raw sources, deployment | section 3, `candidates/open-snapshot/` |
| 4 | By magic master / fader pairing | **Ported by function** (byte-identical to the reviewer's candidate when applied to candidate e); every account of the generation agrees with the reviewer's own build, the independent ledger, the raw files and the Roster cards | section 5 |
| 5 | Retained decisions + generation age, labels, "unavailable", tie convention | **Done** (sections 4.2 – 4.6) | section 4 |
| 6 | Reporting gaps 4.2, 3.4, Compare extent, Feed vs Faders, settings, versioned tests | **Done** | section 6 |
| 7 | Everything together on one complete generation, both grouping modes, all dates / filters | **PASS** (section 7). Two defects found and fixed on the way: coverage under a date window (also in v160-f) and my own independent ledger on 8-digit tickets | section 7 |
| 8 | Real Drive connection, real viewer, real downloads | The connector was used (read-only) for the whole freeze and again at the end; the claude.ai viewer and real browser downloads **cannot be reached from here**: exact checks left for the owner in section 9 | section 8, 9 |
| 9 | Performance | Headless replay timings, not measured browser timings: section 8 | section 8 |

## 2. What changed on the Drive (reconcile)

The 13 Dec fixture stays a regression case. The 15 Dec generation was frozen through the real read-only Drive connector at about 21:25 UTC: the folder listing came back in 3 pages (74, 100 and 94 records = 268 records, 268 distinct ids, no title with two ids). Against the 13 Dec 17:02Z generation 195 files were unchanged, 62 changed (the manifest among them), 11 were new and 2 were no longer in the folder; the 73 changed or new files (72 data files, 9.4 MB, and the manifest) were downloaded and the rest was taken from the earlier freeze.

| generation fact | value |
|---|---|
| manifest | `generatedUtc` 2026-12-15T21:02:05Z, Drive modified time 21:10:22Z, 12,793 bytes, **SHA-256 `39b44de7572fb8f94ce0920e354ffbda85730eae3c9b39e2b0639dca10efc381` = the reviewer's** |
| files | manifest lists 236; 167 current trade files, 713,441 BUY / SELL rows = the manifest's 713,441; 19 archive trade files (89,466 rows); 32 extra files not in the manifest (19 archive trades, 12 archive equity, 1 other) |
| unique closed trades (account + ticket, history included) | 727,760 (75,147 duplicate rows, **0 conflicting copies**); trades only an archive file holds: 14,319, net −$8,259.49 |
| open | 7,966 raw rows on 55 accounts; the page drops 724 rows whose ticket is a closed trade (ghosts of older open files): 7,242 positions |
| the page | reads it complete (digest `82e1694953cc8df9`, open `070c4faa91890a99`, 267 files, 68 accounts); the independent key list (`gen_keys.py`, standard library only) gives the same 727,760 |

The 803 references (reference ledger `ticket_layers.csv`, 1,615 tickets) on this generation, by account + ticket (`reference_movement.py`):

| | |
|---|---|
| now published, each **exactly once** in the current trade files (none in archives, none open) | **633**, net **−$3,729.12** (already inside the figures: never add it again). By account: 48735541 155 · 48737170 165 · 48750213 191 · 48765147 22 · 48763072 46 · 48765596 25 · 48763186 25 · 48765294 4. By evidence: JOURNAL_ONLY 495, EA_AND_JOURNAL 83, EA_ONLY 55 |
| still absent (unresolved references only, never trades) | **170**: 75 with a magic hint, 95 without; JOURNAL_ONLY 95, EA_AND_JOURNAL 65, EA_ONLY 10. By account: 48757888 32 · 48756631 27 · 7011221 19 · 48755314 18 · 48759452 15 · 48753031 14 · 48753218 12 · 48752709 10 · 48752374 9 · 48758868 8 · 48747502 4 · 48763182 2 |
| the hash file `Reference_checks_210205Z.csv` (SHA-256 of `account:ticket`, used for membership only) | 803 hashes ↔ the 803 identities, no hash without identity; the expected flag equals this generation on 803 of 803 (633 flag 1, 170 flag 0) |
| `Reference_totals_210205Z.csv` | **20 of 20** terminal totals equal |
| `Pending_counts_210205Z.csv` | its 12 account totals equal the recomputation (70 lines, 170 references, 75 hinted, 95 unknown) |
| after the freeze | at 00:3x UTC the Drive folder held a **newer manifest** (generated 23:42:03Z, 714,166 trades, Drive time 23:49:01Z) and a build in progress (trade files rewritten at 00:14Z). It was not frozen. I downloaded the 11 trade files that changed since the freeze on the 12 accounts of the 170: **0 of the 170 appear in them** (510 other trades are new), so the movement since 21:02Z is 0. `7011221`'s file had not changed |

Section 4.2 of FINDINGS (resolved): configured faders with at least 50 closes on the 13 Dec fixture give 446 faders, 66 lines with hints, 183 hints; including observed faders 460, 69 lines, 186 hints; the three extra hints are account 48765147 magics 261208922 / 261208923 / 261208924, one each (reproduced from the stored surfaces of that run).

## 3. Builder correction (open positions) — staged, private

Package: `candidates/open-snapshot/` (README, patch, staged builder, the owner's tests, my tools, results). Production file untouched. `Open-snapshot.patch` applied to the repository's builder (`a5d357c7…`) reproduces the staged builder (`d7e33ec0…`) byte for byte.

* The owner's 26 checks (`Test-OpenSnapshot.ps1`, unchanged): **26 of 26 PASS under PowerShell 7.4.6 on Linux** (not Windows PowerShell 5.1).
* **Old builder vs staged builder on identical frozen inputs, separate directories and processes, 36 checks PASS** (`tools/run_differential.py`; the C# of each script compiled unchanged). The frozen input tree is built from this generation's own published open rows plus the statement files of 6 accounts (13 published trade files, 59,486 closed trades); the only synthetic lines are the flat reports and trailers the handoff describes (`make_frozen_inputs.py`):
  * the two scripts differ in exactly three hunks; no changed line is in the closed-trade code; the published trade files are **byte-identical** (13 files, 59,486 trades) and carry exactly the account + ticket + close time + net of the generation's files (12 files compared, 0 differ, 42,475 trades);
  * the old builder reproduces the published `open_now.csv.gz` (7,966 rows, 55 accounts) ticket for ticket, so the tree is faithful; the staged builder differs on exactly four accounts: T9 48740502 **405 → 0** and T2 48733632 **16 → 0** (later valid zero-row reports, written 2026.09.11 23:54:59 and 2026.10.18 15:29:50), 48743741 **1 → absent** and 48738775 **261 → absent** (only copies outside Reports / GPT_REPORTS: no current report). 421 + 262 = 683 fewer rows; the other 51 accounts keep their exact ticket sets;
  * reversing the input order gives a byte-identical file; the log names the selected file, account, written time and row count of 53 selections and the two excluded evidence copies;
  * nine invalid inputs (trailer count wrong, trailer names another account, duplicate ticket, data after `#END`, two newest snapshots with different rows, truncated modern file, unrecognised name inside Reports, no open files, evidence folders only): the staged builder **stops before writing anything and the previously published files stay byte-identical (rollback)**; the old builder publishes in all of them (for example 0 rows when no file exists, 262 evidence rows when only evidence copies exist).
* The page with the staged output (same generation, staged `open_now.csv.gz`): T9 and T2 become known-flat but stale (their report is older than 24 trading hours); 48738775 becomes **unknown**; 48743741 has no row and no other evidence and leaves the account list; 7,242 → 7,241 positions; every other account unchanged. A dated flat report proves flat at that moment only: the page still classifies it by its age.
* **Not run:** `Test-OpenSnapshot.ps1` under Windows PowerShell 5.1; `Smoke-OpenSnapshot.ps1` (reads the build PC's local mirrors); a full staging build on a frozen copy of the raw source folders; deployment. The fleet completeness check (a missing newer file, unsynchronised clocks) is a separate builder follow-up.

## 4. Page changes (v161-f)

### 4.1 Pending historical references are recomputed on every generation (p18)

* The current figure is the reference list looked up in the loaded trades by account + ticket: **170 of 1,615 still absent on 12 accounts** on this generation. It is recomputed whenever a generation is read; 803 is not shown anywhere (the current-data test searches the Files tab for it).
* The optional counts file (`account, magic_hint, unconfirmed_references`) only adds the magic hint. It is used for an account only when it carries the stamp of this generation (a line `# generation 2026-12-15T21:02:05Z` or a column `generation`) **or**, with a reference list loaded, when its total for that account equals the recomputed absent count. A file stamped for another generation is shown with its date and left out of every total and every fader. States: none / ledger / verified / partly / mismatch / older / stamped / unstamped (text in Files → Source coverage and in the in-page check).
* No reference list = **"not checked"** on the Files tab, in every Faders cell, in the workbook and in the exceptions file (`PENDING_NOT_CHECKED`); an unusable counts file is `PENDING_COUNTS_NOT_USED`. Not checked, unknown or unavailable is never zero.
* On this generation with the 70-line counts file: state "verified", 12 of 12 accounts usable, **75 tied to a fader** (58 faders), 95 of unknown magic (counted once per account).

### 4.2 Generation age against the clock (p19)

The build time alone can look fresh while the terminals behind it stopped. The newest change of any data file of the generation (Drive modified time) is read against the clock in trading hours (Saturdays and Sundays UTC are not counted): current up to 1.5 h, late up to 6 h, otherwise "stopped?". Shown in the header line (own mark beside the build mark), Files → Generation age, the Roster header ("Feed changed"), the consistency box, the workbook Info sheet, the CSV "Refresh status" text (only when late or stopped, always after a failed refresh) and a warning banner when the feed looks stopped. The warning of a kept last verified generation now carries its age. A manual import or a folder without file times says "unknown", never "fresh". The offline data folder supplies its file times too. Unit test with a replaced clock: 10 of 10 (`generation_age_test.mjs`).

### 4.3 Coverage 0 of 0 is "unavailable" (p20)

Faders table and CSV ("Coverage %", "Copied % of all source tickets"), Roster tiles, Details, route section, Compare and the Roster workbook say **unavailable** where nothing is eligible; the counts stay 0 and 0. On this generation: 60 faders (grouped) and 93 routes have no eligible master trade; the 104 Roster rows without a closed order read "unavailable" in the workbook as well.

### 4.4 NEW and NOT VERIFIED are separate labels (p20)

NEW = the first trade of the row is within 14 days of the newest data (any period); it says nothing about quality. NOT VERIFIED = why the row cannot be taken as a verified result: no roster entry (settings unknown), orders with no usable master, source coverage incomplete (account gap or pending references), no closed order in the selection. Two columns in the Faders table and CSV and in the Roster workbook, two badges on the card; the roster file's own fixed note is a third, muted chip; the card's status line ("Unverified: no heartbeat observed" = Experts-log evidence) is a different thing and keeps its wording. On this generation (grouped): 73 NEW, 63 observed faders without a roster entry, 43 with incomplete source coverage; (routes): 125 NEW.

### 4.5 Tie convention (p20)

Closed drawdown walks the orders in close-time order, orders closed in the same second by ticket. Now stated in the Faders caption, the Roster "Ranked by" line, the labels of the four drawdown / efficiency sorts, the workbook Info sheet and the By magic caption.

### 4.6 Open-only faders, settings history, date window

* Faders with open positions and no closed order are counted apart and classified by snapshot freshness (p21); where they appear is stated (Roster → Faders cards and workbook rows with Orders = 0; not in the Feed table or its CSV).
* **Coverage under a date window (p23): a defect found by the filtered run.** With a from / to window the in-page check "copied never above eligible, no accounting defect" failed on 435 routes — also in v160-f. The page counted as copied the master of every still-open child, whatever the dates, while the eligible population leaves out masters that closed before the window and positions opened at or after the cutoff (the page's own rule). Of 1,173 copied masters outside the eligible population on that window, 1,172 were masters of open children opened after the cutoff and 1 closed before the first date; none was a defect. They are now counted apart (tooltip of "Copied %"); a copied master outside the eligible population **without** such a reason is still a defect and still fails the check. Nothing changes without a date window.
* **Settings history (p24):** the roster file is dated 2026-12-06. A configured fader whose first trade is older gets the chip "Settings history: unknown before 2026-12-06" and the Info sheet says so; observed faders keep "Settings: unknown (not in the roster)".

## 5. By magic pairing (p17)

Ported **by function**, not by line number, onto candidate f: the reviewer's CSS, `mpCollect`, panel and exports are inserted by exact text, and the port applied to candidate e reproduces the reviewer's patched candidate (`7fe1eea5…`) byte for byte (`P17_CORE_ONLY=1`). Deltas added on top: open-only / never-copied routes are counted in the caption, current floating P/L of a route and of a master (from the same open inventory as the Roster, blank for stale / unknown snapshots) in the details and as trailing CSV columns, the close-time-then-ticket convention, and the generation provenance columns. Current floating P/L, historical floating drawdown (not recorded per magic) and closed drawdown are three separate measures in the caption.

«PAIRS_RESULT»

## 6. Reporting gaps

### 6.1 Open positions by route (FINDINGS 3.4), this generation

Same scope and method as FINDINGS 3.4 (`tools/verify/open_scope.mjs`, run on this generation; every position is attributed once, to the route its own comment names; unresolved positions go to the unassigned route of the fader, never to a sibling):

| | positions | floating P/L (raw) | note |
|---|---:|---:|---|
| **populated routes** (1,044 routes with closed orders, 348 of them with open positions), each position once | **4,830** | **−$8,405.59** | 125 of the positions have no P/L value (counted, not valued); no ticket sits on two routes |
| · snapshot current (238 routes) | 1,475 | −$6,756.97 | shown on screen and in the exports |
| · snapshot stale or unknown (110 routes) | 3,355 | −$1,648.62 | counted; the figure is **not** shown (blank, with the age of the snapshot) |
| · snapshot "behind" (kept with its age) | 0 | – | |
| **open-only faders** (no closed order in the selection: 7010230 / 77962 with 17 and 7010229 / 77966 with 17) | **34** | **−$33.81** | all 34 are in stale snapshots: P/L not shown, 0 without a P/L value, 0 shown |
| **broader count** (populated routes + open-only faders) | **4,864** | **−$8,439.40** | |
| the old magic-level figure, repeated on every route of a fader | 16,161 | −$11,872.80 | what the live page d adds up across route cards (not a count of positions): compare **4,830** on like-for-like scope |
| every open position of the generation on screen | 7,242 | | the rest belongs to accounts and EAs that are not faders |

The same positions, by account state (consistency box, "Open inventory · snapshot state of the accounts"): 30 accounts current, 1 behind, 35 stale, 4 unknown; 2,328 positions in current or behind snapshots, 4,914 in stale or unknown ones (figure not shown), 1,034 positions with no P/L value.
The 3,355 stale positions on populated routes equal the figure of the 13 Dec generation: those snapshots are weeks old and did not change.

**Where these positions appear.** Roster → Faders cards and the Roster workbook (one row per fader or route; columns *Open positions attributed*, *Floating P/L attributed*, *Open positions without a P/L value*, *Open positions of the whole fader*, *Floating P/L of the whole fader*, *Open snapshot state*; the open-only faders are the rows with Orders = 0); Faders table and its CSV (columns *Open positions (this row)*, *Floating P/L (this row)*, *Open snapshot*; only faders and routes with closed orders); Compare; By magic (current floating P/L of a route and of a master beside the closed results, and the CSV trailing columns; the caption names the faders with open positions only, 2 here: one on account 7010229 and one on 7010230); the in-page check ("Open inventory" lines). They do **not** appear in the Feed → Faders table or its CSV, which list faders by closed orders in the selection.


### 6.2 Compare testing: the actual extent

* The **release harness** (`staging_release.mjs` + `release_table.py`) compares every route against the independent ledger on Feed, Roster card, Compare and workbook: on this generation «COMPARE_EXTENT». On the 13 Dec fixture it covered 994 applicable routes and 5 N/A; here the route set is larger.
* The **UI pairs** (`consistency_collect.mjs`, Compare panel, one row per fader view) are a different check: «UI_PAIRS» pairs, including an observed pair and a pair of two accounts; every row is compared with the Faders-table value (S4).
* The cross-account Compare on the common window of two accounts is checked on the five-account set (442 rows) and on «CROSS» .

### 6.3 Feed (Faders table) versus Faders (Roster)

The Feed table lists faders by their **closed orders in the selection**: 589 faders (one row per fader) / 1,044 routes. The Roster → Faders list adds every configured fader that has no closed order in the selection: 623 cards / 1,148 route rows (+34 / +104). Of the 34: 2 hold open positions in stale snapshots (7010230|77962 and 7010229|77966), 25 have a current snapshot with no open position and 7 an unknown snapshot. They are idle rows, listed on the Roster and in the workbook, never on the Feed. Everything with orders is on all four surfaces (1,044 of 1,044).

### 6.4 Historical settings

The roster file is from 6 December: only observed faders are labelled "settings unknown (not in the roster)"; configured faders are labelled "Settings history: unknown before 2026-12-06" for older trades (4.6).

### 6.5 Generation-dependent expected counts → versioned and current-data tests

`e_coverage_test.mjs` (hard-coded counts of the 2026-12-13T09:22:02Z generation) is now **versioned**: on any other generation it prints "VERSIONED TEST NOT APPLICABLE" and stops with exit 0 (nothing was checked); it passes on its own generation with v161-f. `current_data_test.mjs` derives every expectation from the generation's own files (`gen_keys.py`) and the fixture files and is the test for any generation (section 7).

## 7. Tests on the 2026-12-15T21:02:05Z generation

«TEST_TABLE»

## 8. Performance

«PERF»

## 9. Remaining discrepancies, tests not completed, what is left for the owner

«REMAINING»

## 10. Rollback plan

«ROLLBACK»

## 11. Files

«FILES»
