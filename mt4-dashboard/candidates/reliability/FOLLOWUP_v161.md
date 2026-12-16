# Candidate f follow-up · v161-f · findings, tests and what is left for the owner

Prepared 16 December 2026 (UTC). **Private staging only.** Nothing was published to the live page, the offline folder or the reviewer Drive. Google Drive was only read (read-only connector); no source data, schedule,
account, terminal, permission or sharing setting was touched. Production needs the owner's explicit approval; none was given. `FINDINGS.md` stays the record of v160-f; this file is the record of the follow-up.

## 0. Hashes, build chain, what is preserved

| | |
|---|---|
| start | v160-f, SHA-256 `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa`, 2,230,210 bytes (the staging artifact's version 4) |
| final | **v161-f (2026-12-15)**, SHA-256 **`44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359`**, 2,278,227 bytes · main script `e90cd3517a46956d6b933616cd35604d441c0f790dfdd3f273b95d4e86882ff0` (761,749 bytes) · roster data `36559f3517ca6035c20d6cceba1435f3dafe47ac4844e8395d1ddb41899f13da` (1,471,565 bytes, unchanged): the values Files → Data generation → Fingerprints shows |
| base | candidate e, SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` |
| staging | artifact `RGjH5kvFpCZqpgf2fPTdck` (not the live page) updated in place with this file: **Version 5**; read back and found **byte-identical inside the host's 364-byte wrapper** (the page file is `44073d82…`, 2,278,227 bytes); the stored capabilities were carried forward unchanged (downloads; Google Drive with `search_files` and `download_file_content`), contract 0.2.109. The previous version (4) held v160-f exactly (`22a4fc96…`, checked the same way) |
| rebuild | `bash patches/build_candidate.sh ../source-coverage/index.html out.html` asserts the base hash and applies p10 … p25 and p29 in order; every edit must match exactly once; the hash after each patch is in the table below and in `logs_v161/build/build_chain.log`. The v160-f file is `git show 3acde4b:mt4-dashboard/candidates/reliability/index.html` |
| patches added | p17 By magic pairs · p18 pending references by generation · p19 generation age · p20 unavailable / separate labels / tie convention · p21 open-only inventory · p23 coverage under a date window · p24 settings history · p25 By magic names the faders without a closed order · p29 build label |
| preserved | every behaviour of p10 … p16. On the whole 15 Dec generation v160-f and v161-f show the same number in every cell of Feed (1,044 rows), Roster (1,148 cards), Compare (536 panels) and the workbook with its 58 per-account workbooks; the only differences are 20 listed columns and labels that this follow-up meant to change (section 7, `diff_classify.py`). The loader output (digest, per-file report, money per account and magic) of the live build d and of v161-f is identical (0 differing lines) |

Hash after each patch (`build_candidate.sh`; the file after p16 is v160-f):

| after | bytes | SHA-256 |
|---|---:|---|
| base (candidate e) | 2,173,335 | `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` |
| p10 | 2,173,430 | `c5d2f26881f7bec8456d9b790963e0539146828917379ae27170690e4d018e1c` |
| p11 | 2,177,719 | `7ae6490e49954a6706ddd8ff55e291be70bfbca946f90f73cd87550f2147ff18` |
| p12 | 2,192,051 | `10ae4e85e1f1cf84f1ab8be8fe1208c42ba2796829487fce5f5207d316acbfd7` |
| p13 | 2,200,801 | `d1abea7a2a17e7c2100b7fa88429c0887cdedf7abddb15cd4d109fe48463134f` |
| p14 | 2,207,010 | `24d143beaf7c3a1ba31045bd7f367b2233b50f2e487fd7bfa0583ee19bf36ea8` |
| p15 | 2,227,130 | `5b9384cd43fd3477016f77b91c84a4c09b5f5b2299880a9769471e242eaa6826` |
| **p16 = v160-f** | 2,230,210 | `22a4fc962cbe84733e093f9876427fc46ee8d452671fc19479942e4cabc956fa` |
| p17 | 2,256,603 | `9693c5fa804f65196ad7979c18612defb8b061785f23520b6c65bf6285c851f9` |
| p18 | 2,265,301 | `70e0f814c902a4fe02b9dd5687092e564ac9b5be951984a434205cb2551900e1` |
| p19 | 2,270,584 | `3f49ac33c37b0c65ab11347ab5b7aac5fa00a8c6ddfd527775b412978fd6348d` |
| p20 | 2,274,389 | `5ffe3ec99f809c159b360166880219c2716f16d3be4a538669beac3182d6e523` |
| p21 | 2,275,378 | `ccd51376026ada37032a5f6fc55213ebd697f5da3bb1a857f55d065282bf9090` |
| p23 | 2,276,498 | `1ef06039bf2341774f31f8aa014cd65c5e58b1eb13158944e7667c724cc9b6f6` |
| p24 | 2,277,297 | `635fef992b517239c4e2f54e5e2700fdedf026c62722476b384efee0410c5184` |
| p25 | 2,278,227 | `257b52a08f4f4509eabbaac6782f1c73b0b13915bebfdcac57c64d7790c0f519` |
| **p29 = v161-f** | 2,278,227 | `44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359` |

## 1. Short result

| # | Request | Result | Where |
|---|---|---|---|
| 1 | Reconcile what changed since 13 Dec: 633 of 803 recovered, 170 left | **Confirmed independently** on the 2026-12-15T21:02:05Z generation (manifest SHA `39b44de7…`, the one the reviewer checked): 633 published exactly once, net −$3,729.12; 170 absent (75 with a magic hint, 95 without); 20 of 20 terminal totals and all 12 account totals of the counts file equal | section 2 |
| 2 | Recompute pending references per generation; no 803 on screen | **Done.** The page looks the reference list up by account + ticket on every generation; a counts file of another generation is dated and left out; no list = "not checked" | section 4.1 |
| 3 | Builder correction | **Staged and tested** (old vs staged builder on identical frozen inputs, 36 of 36; the owner's 26 checks pass under PowerShell 7.4.6). **Not run:** Windows PowerShell 5.1, the PC smoke test, a full staging build on raw sources, deployment | section 3, `candidates/open-snapshot/` |
| 4 | By magic master / fader pairing | **Ported by function** (byte-identical to the reviewer's candidate when applied to candidate e); every account of the generation agrees with the reviewer's own build, the independent ledger, the raw files and the Roster cards | section 5 |
| 5 | Retained decisions + generation age, labels, "unavailable", tie convention | **Done** (sections 4.2 – 4.6) | section 4 |
| 6 | Reporting gaps 4.2, 3.4, Compare extent, Feed vs Faders, settings, versioned tests | **Done** | section 6 |
| 7 | Everything together on one complete generation, both grouping modes, all dates / filters | **PASS** (section 7: every test below passes on the final file). Defects found and fixed on the way: coverage under a date window and the text "NaN" in the Faders table (both also in v160-f), By magic not naming faders without a closed order (new in this follow-up); and three faults of my own test tools (section 4.7) | section 4.7, 7 |
| 8 | Real Drive connection, real viewer, real downloads | The real read-only connector was used for the freeze and again at the end (newest build, section 2). The claude.ai viewer, the page's own connector transport and real browser downloads **cannot be reached from here**: the exact checks left for the owner are in section 9 | section 9 |
| 9 | Performance | Headless replay timings, not measured browser timings. Load is equal to v160-f (cold 18.3 s against 19.0 s); a few Roster interactions are 10 – 25 % slower; the global filters are unchanged (still about 3 – 5 s) | section 8 |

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
| after the freeze | The folder keeps moving: while I worked three newer builds appeared (manifest `generatedUtc` 23:42:03Z with 714,166 trades; 00:42:04Z with 714,676; and **2026-12-16T04:32:03Z with 717,090 trades, Drive time 04:37:46Z**, the newest I checked, at about 04:43 UTC). I did not freeze them (every build rewrites the current-month trade files). For the 12 accounts that hold the 170 I downloaded the current-month trade files of the newest build (11 files; `7011221`'s file had not changed; sizes equal to the listing) and repeated the lookup by account + ticket on those files together with the rest of the frozen generation: 1,445 present, **170 absent**, the hash test 633 flag 1 and 170 flag 0, every figure of the reference movement identical to the frozen generation. **None of the 170 has appeared as of that build.** At 00:42Z (the previous check) the result was the same |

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

NEW = the first trade of the row is within 14 days of the newest data (any period); it says nothing about quality. NOT VERIFIED = why the row cannot be taken as a verified result: no roster entry (settings unknown), orders with no usable master, source coverage incomplete (account gap or pending references), no closed order in the selection. Two columns in the Faders table and CSV and in the Roster workbook, two badges on the card; the roster file's own fixed note is a third, muted chip; the card's status line ("Unverified: no heartbeat observed" = Experts-log evidence) is a different thing and keeps its wording. On this generation, with the reference list and the counts file loaded: **589 faders** (one row per fader): 73 NEW; 316 NOT VERIFIED (254 "source coverage incomplete", 63 "no roster entry (settings unknown)", one fader has both); **1,044 routes**: 125 NEW; 709 NOT VERIFIED (575 "source coverage incomplete", 93 "no roster entry", 93 "orders with no usable master"). "Source coverage incomplete" is an account-level reason (12 accounts with a reference still absent, 2 accounts whose source is not syncing, accounts with an unmapped source): every fader of such an account carries it, which is why it is the large number. Without a reference list that reason shrinks to the accounts with a gap in the Source coverage panel.

### 4.5 Tie convention (p20)

Closed drawdown walks the orders in close-time order, orders closed in the same second by ticket. Now stated in the Faders caption, the Roster "Ranked by" line, the labels of the four drawdown / efficiency sorts, the workbook Info sheet and the By magic caption.

### 4.6 Open-only faders, settings history, date window

* Faders with open positions and no closed order are counted apart and classified by snapshot freshness (p21); where they appear is stated (Roster → Faders cards and workbook rows with Orders = 0; not in the Feed table or its CSV).
* **Coverage under a date window (p23): a defect found by the filtered run.** With a from / to window the in-page check "copied never above eligible, no accounting defect" failed on 435 routes — also in v160-f. The page counted as copied the master of every still-open child, whatever the dates, while the eligible population leaves out masters that closed before the window and positions opened at or after the cutoff (the page's own rule). Of 1,173 copied masters outside the eligible population on that window, 1,172 were masters of open children opened after the cutoff and 1 closed before the first date; none was a defect. They are now counted apart (tooltip of "Copied %"); a copied master outside the eligible population **without** such a reason is still a defect and still fails the check. Nothing changes without a date window.
* **Settings history (p24):** the roster file is dated 2026-12-06. A configured fader whose first trade is older gets the chip "Settings history: unknown before 2026-12-06" and the Info sheet says so; observed faders keep "Settings: unknown (not in the roster)".

### 4.7 Defects found and fixed on the way

| found by | defect | where | fix |
|---|---|---|---|
| the filtered consistency run (date window 10 – 14 Dec) | "copied never above eligible" failed on 435 routes: the master of every still-open child counted as copied whatever the dates | **also in v160-f** (reproduced on v160-f) | p23, section 4.6 |
| the release differential against v160-f | the Faders table showed the text **NaN** in "Open positions (this row)" for the 260 routes of 1,044 whose open snapshot is stale or unknown (the CSV wrote a blank) | **also in v160-f** and in the staging artifact as it stands | p18: blank on screen, "not checked" where that is the meaning |
| my review of the By magic caption | a fader with no closed order at all (the 2 open-only faders with 34 positions, or a configured fader that has not traded: 34 on this generation) was named nowhere in By magic; p17 only counted routes of faders that have closes | new in this follow-up (p17) | p25: the caption counts them by account, section 5 |
| the new By magic test with a symbol selection | the in-page check listed a fader as "open only" when none of its positions passes the selection (symbol / side / account filters) | p21 (this follow-up) | only faders with at least one position that passes the selection are listed |
| my own test tools | the independent ticket ledger did not resolve a ticket of fewer than 10 digits (account 7013972, 8-digit tickets); the By magic checker required one currency also for an account with no closed order in the selection; `e_coverage_test` held the counts of one generation | test tools only | `ledger2.py` (complete short ticket when exactly one trade of the receiving account has it), `magic_pairs_check.py`, the test is versioned (6.5) |

## 5. By magic pairing (p17, p25)

Ported **by function**, not by line number, onto candidate f: the reviewer's CSS, `mpCollect`, panel and exports are inserted by exact text, and the port applied to candidate e reproduces the reviewer's patched candidate (`7fe1eea5…`) byte for byte (`P17_CORE_ONLY=1`). Deltas added on top: open-only / never-copied routes are counted in the caption, current floating P/L of a route and of a master (from the same open inventory as the Roster, blank for stale / unknown snapshots) in the details and as trailing CSV columns, the close-time-then-ticket convention, and the generation provenance columns. Current floating P/L, historical floating drawdown (not recorded per magic, never inferred from closed balances) and closed drawdown are three separate measures in the caption. **p25** (found in my own review of the caption): the "No closed order, so not listed" line also counts, per account, the faders that have no closed order at all in the selection: faders with open positions only and configured faders with no trade. They are no rows and add to no total.

**Tests on the 15 Dec generation (final file, all 68 accounts with closed orders; `magic_pairs_collect.mjs` + `magic_pairs_check.py`; the reviewer's own build, candidate e + his patch, is run on the same generation as the oracle): 87 checks, 73,318 comparisons, all PASS.**

| check | what is compared | scope |
|---|---|---|
| M1 | the port against the reviewer's build, every common field of every account; the reviewer's columns of both CSVs | 68 accounts |
| M2 | internal sums: masters + faders + other = selected net; routes add up to their fader; every strategy once; unmatched source closes = selected closes − matched firsts; matched sum = matched master + matched first-copy net; shared-master flag; no loss-recovery percentage for a profitable or flat matched master; a pair that cannot be compared withholds the unmatched count | 68 accounts, 951 comparable pairs |
| M3 | **both CSVs against their views**, column by column: the pairs CSV (the reviewer's headings and order first, then the additions: open positions / floating P/L / snapshot state, then the data-set columns) and the strategies CSV (order = the ranking of the view) | 1,044 pair rows, 1,388 strategy rows |
| M4 | the strategies against the raw trade files: closes, net, closed DD with close time then ticket, net ÷ DD, win rate, payoff, days, positive days, best day, net without best day, largest size, net at that size, smaller sizes, buy / sell net, commission + swap, dates, symbols; headline closes and net | 1,388 strategies |
| M5 | the pairs against the independent ledger (`ledger2.py` on the raw files) and the raw master aggregates: route closes / net / closed DD, matched first copies, matched master net and first-copy net, loss recovered %, selected master closes / net / DD | 1,044 routes (951 with a comparable master population) |
| M6 | the Roster card tiles of the final build against the pair: net of all orders, closed DD, matched master net, matched first-copy net, floating P/L of the route (238 current routes), blank for a stale or unknown snapshot (260), no open position (546) | 1,044 routes |

* **Selections** (accounts 48761260, 48753031, 48761286 and 7013972; the selection goes through the page's own filter controls and the port is again compared with the reviewer's build field by field): symbol XAUUSD **73 checks / 1,833 comparisons**, dates 5 – 12 Dec **72 / 3,603**, SELL from 1 Dec **71 / 4,085**, all PASS.
* **The reviewer's 13 Dec acceptance table** (generation 17:02:03Z, `--acceptance`): **97 checks / 4,602 comparisons PASS**. T29: 3,774 closes, six master strategies −6,343.75, six faders +1,622.31, combined −4,721.44, six pairs and no positive sum on matched first copies; M15 pair 245 master closes +9,870.27, 195 matched +4,033.04, 50 outside +5,837.23, fader −5,362.17; M5 pair 1,301 / −15,660.72, matched 1,289 / −15,984.70, 12 outside +323.98, fader +6,940.54, combined matched −9,044.16, lots 1.00×, cash recovered 43.42 %; rankings 261121361 net ÷ DD 3.20 and ex-best-day +5,562.63, 261121303 2.11 and +120.06, 261121372 −2,229.65 without its best day; both CSVs read back against all six pairs and 12 strategy rows. T15: 32,529 closes +2,986.92, the 80 unassigned orders of 7691 kept apart from its 1,605 linked orders, first-copy net +1,077.40 on 932 parents. T30: 9,317 closes −8,794.22, six populated master groups for 261122206, 261122162 +6,200.94 and 261122167 +1,206.69 apart.
* **Roles, links and the cases the per-account run does not reach** (`pairs_extras.mjs`, 50 checks PASS): the role filter partitions the strategies on all 68 accounts (All = Master + Fader + Copier + Mixed + Other); the strategies CSV of every role on six accounts equals the view; the generation exercises 89 cross-account routes, 192 masters used by several faders, 81 faders with several masters and 526 standalone masters (master results with no fader), and mixed roles (account 48753031: 2); open-only and never-copied cases are counted against an independent derivation (below); staged evidence or a partial generation makes the panel say "inspection only" and both CSV exports are refused.
* **Faders and routes without a closed order** (p25), on this generation: 70 configured masters never copied by faders that have closes, 0 routes with open positions only, **2 faders with open positions only** (7010229 / 77966 and 7010230 / 77962, 17 positions each, both stale: the caption of those two accounts says "1 fader(s) with open positions only (see Roster)") and 32 configured faders with no trade. 70 + 34 = **104 = the idle route rows of the Roster** (section 6.3). The counters equal an independent derivation from the roster, the selection and the open positions on all 72 accounts, also with a symbol selection (XAUUSD: 485 configured faders without a closed order), and equal the in-page check.

The three reference accounts on the 15 Dec generation (closed orders, selected scope = everything):

| account | closes · net | masters · faders · other | what the pairs show |
|---|---|---|---|
| T29 48761260 | 4,295 · −$6,833.34 | −$11,322.77 · +$4,489.43 · $0 | six pairs; **full** parent totals −$11,322.77 (all closes of the six masters); **matched** parents (the master tickets that were copied) −$16,653.37 against first copies +$4,489.43 = −$12,163.94 combined; per pair: 261121371 ← 261121361 195 orders fader −5,362.17 / matched master +4,033.04; 261121372 ← 261121362 1,479 orders +10,137.91 / −20,374.54; 261121311 ← 301 111 orders +3.58 / −146.29; 261121321 ← 302 153 orders +198.74 / −468.70; 261121331 ← 303 65 orders −592.10 / +488.80; 261121341 ← 304 84 orders +103.47 / −185.68 |
| T15 48753031 | 34,101 · +$4,747.04 | −$5,103.07 · +$9,790.97 · +$59.14 | fader **7691**: 1,676 orders linked to master 2604172 (+2,114.24; 972 first-copy parents +1,264.55) and **87 unassigned orders (+92.94) on their own row, never distributed**; 7692: 971 orders linked (+1,253.95, 971 parents) |
| T30 48761286 | 11,134 · −$10,600.02 | −$11,555.56 · +$955.54 · $0 | fader **261122206**, source account 48761286, six populated master groups: 261122161 139 orders −3,756.92; 261122162 339 +6,428.58; 261122163 84 −539.81; 261122164 45 −304.54; 261122165 9 +251.32; 261122167 69 +974.67 (each with all its orders matched to first copies) |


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

* The **release harness** (`staging_release.mjs` + `release_table.py`) is the broad test. For the base case it builds **536 Compare panels** (pairs of routes of one receiver account; every route with orders and an assigned master sits in at least one pair; every unassigned route is put beside an eligible route of its account), reads every number of both columns and compares each with the independent ledger: **1,039 of the 1,044 routes PASS, 5 N/A** (five unassigned routes that have no partner route on their receiver account, so no same-account pair exists). The other cases: cutoff 977 + 5 N/A of 982, from 1 Dec 559 of 559, narrow 443 of 443. On the 13 Dec fixture it covered 994 applicable routes and 5 N/A (999); the generation is larger now (1,044).
* The **UI pairs** are a different, narrower check (`consistency_collect.mjs`, one row per fader view): **55 pairs** (110 Compare columns) on this generation, 53 on the old fixture: one pair per receiver account (its two largest routes), an observed pair and a pair across accounts; every Compare row (Net, Trades, Masters, Floating P/L, all source tickets) is compared with the value of the Faders table: 110 comparisons per metric.
* Compare of routes of **two accounts** on their common window is checked on the five-account set (`cross_collect.mjs` + `cross_compare_check.py`: 10 pairs, 20 route sides, 442 checks, 0 failures); the release harness pairs routes of one receiver account only.

### 6.3 Feed (Faders table) versus Faders (Roster)

The Feed table lists faders by their **closed orders in the selection**: 589 faders (one row per fader) / 1,044 routes. The Roster → Faders list adds every configured fader and route that has no closed order in the selection: 623 cards / 1,148 route rows (**+34 faders / +104 route rows**). The 104 are **70 configured masters that the faders with closes never copied** plus **34 faders with no closed order at all**; of those 34, 2 hold open positions in stale snapshots (7010230 / 77962 and 7010229 / 77966, 17 each), 25 have a current snapshot with no open position and 7 an unknown snapshot. They are idle rows, listed on the Roster and in the workbook (Orders = 0, Coverage "unavailable"), never on the Feed. By magic counts the same faders in its caption (section 5). Everything with orders is on all four surfaces (1,044 of 1,044; Feed = Roster-with-orders = workbook-with-orders = ledger).

### 6.4 Historical settings

The roster file is from 6 December: only observed faders are labelled "settings unknown (not in the roster)"; configured faders are labelled "Settings history: unknown before 2026-12-06" for older trades (4.6).

### 6.5 Generation-dependent expected counts → versioned and current-data tests

`e_coverage_test.mjs` (hard-coded counts of the 2026-12-13T09:22:02Z generation) is now **versioned**: on any other generation it prints "VERSIONED TEST NOT APPLICABLE" and stops with exit 0 (nothing was checked); it passes on its own generation with v161-f. `current_data_test.mjs` derives every expectation from the generation's own files (`gen_keys.py`) and the fixture files and is the test for any generation (section 7).

## 7. Tests on the 2026-12-15T21:02:05Z generation

Everything below ran against the **final file** (SHA `44073d82…`) in a headless Chromium in this container. The page reads the generation through its **own Drive loader**; a stand-in for `claude.use('mcp')` answers its `search_files` / `download_file_content` calls from the **real listing pages** (3 pages, replayed exactly as the real connector returned them) and the **real bytes** downloaded through the real read-only connector. It exercises the page's loader code, not the claude.ai transport. Raw logs: `logs_v161/` (paths below are relative to it).

| # | test (script) | what it proves | result | log |
|---|---|---|---|---|
| **A** | **15 Dec generation, whole fleet** | | | `partA/` |
| 1 | `current_data_test.mjs` | the references, per-account pending counts, the hash file and the staged evidence are derived from the generation's own files and agree with the page; no 803 anywhere on the Files tab; no list = "not checked"; a counts file of another generation is dated and excluded | **27 checks PASS** | `current_data.log` |
| 2 | `e_coverage_test.mjs` (versioned) | the old fixture: on the 13 Dec 09:22Z generation | **56 checks PASS** (on any other generation it says "not applicable") | `e_cov_versioned_G2.log` |
| 3 | `scenario_test.mjs` | 24 synthetic cases (open children, unrecognised orders, absent parents, stale snapshot, observed fader, route-level open P/L) | **24 PASS**, in-page check 12 pass 0 fail | `scenario.log` |
| 4 | `served_hash_test.mjs` | the file served is the file hashed; fingerprints equal the values computed from the file (plain, shim, wrapped, wrapped + shim); a changed byte and a file without markers are reported as such | **PASS** | `served_hash.log` |
| 5 | `smoke_staged.mjs` | every tab and every Roster mode on the whole generation | **33 tabs / modes, 0 problems, 0 page errors** | `smoke_G4.log` |
| 6 | `consistency_collect.mjs` + `consistency_check.py` | both grouping modes; keys with orders Feed ↔ Roster ↔ workbook ↔ independent ledger in both directions; every value of Feed, Roster card, workbook equal to the cent; fader = Σ routes; Compare = Feed; ledger fader and route values; labels (NEW / NOT VERIFIED / unavailable / not checked) equal on every surface | **95 checks / 60,246 comparisons PASS** | `cons_full_check.log` |
| 7 | the same, five filtered selections | symbol EURUSD from 1 Dec · account 48761260 · dates 10 – 14 Dec · from 13 Dec · to 9 Dec | **80 / 19,044 · 76 / 391 · 80 / 21,365 · 80 / 21,064 · 80 / 47,828, all PASS** | `cons_*_check.log` |
| 8 | `digest_compare.mjs` | the loaders of the live build d and of v161-f read exactly the same data (digest, per-file report, money per account and per account + magic) | digest `82e1694953cc8df9`, 727,760 trades, 267 files, 68 accounts, complete; **0 differing lines** | `digest_final.log`, `digest_d.log` |
| 9 | `refresh_test.mjs` | refresh unchanged / changed / interrupted / failed, Drive and offline folder, manual import: the last verified generation stays with an explicit warning (and its age) | **271 checks, 0 failures** | `refresh_test.log` |
| 10 | `generation_age_test.mjs` | the age of the feed against a replaced clock: current / late / stopped, weekends not counted, a stale feed behind a fresh build time, failed refresh, manual import | **10 checks PASS** | `generation_age.log` |
| 11 | `pairs_extras.mjs` | roles, role CSVs, cross-account routes, standalone masters, faders without a closed order (independent derivation, with and without a selection), warnings and export refusals | **50 checks PASS** | `pairs_extras.log` |
| 12 | `open_scope.mjs` | the open positions by route (section 6.1) | numbers in 6.1 | `open_scope.log` |
| **B** | **15 Dec generation, the four surfaces and By magic** | | | `partB/`, `release/` |
| 13 | `staging_run_release.sh` (`release_table.py`), four cases | **Feed = Roster card = Compare = saved Excel = independent ledger, every route, to the cent**; 58 per-account workbooks (with the Tickets sheet) read back | base **1,044 / 1,044**, cutoff 982 / 982, from 1 Dec 559 / 559, narrow 443 / 443; 0 failures, 0 global failures, largest dollar difference 0.00; Compare 1,039 + 5 N/A; tickets read back 1,044 of 1,044 | `release/*/table.log` |
| 14 | v160-f on the same generation, `diff_classify.py` | what changed between v160-f and v161-f on Feed (1,044 rows), Roster (1,148 cards), Compare (536 panels), workbook + 58 workbooks | v160-f itself 1,044 / 1,044; **20 columns / labels differ, all on the expected list, 0 outside it** (section 7.1) | `release/diff_classify_*` |
| 15 | `magic_pairs_collect.mjs` + `magic_pairs_check.py` | By magic on every account (section 5) | **87 checks / 73,318 comparisons PASS** | `partB/pairs_check.log` |
| 16 | the same with a selection | XAUUSD · 5 – 12 Dec · SELL from 1 Dec, four accounts, against the reviewer's build | **73 / 1,833 · 72 / 3,603 · 71 / 4,085 PASS** | `partB/pairs_sel_*_check.log` |
| 17 | `staging_switch.mjs` + `switch_check.py` | one open page pointed at the 13 Dec 09:22Z, the 13 Dec 17:02Z and the 15 Dec 21:02Z generation in turn: after each "Refresh from Drive" the route sets of Feed, Roster cards and observed entries equal the independent ledger of that generation; a route that has vanished disappears from every listing; a Compare selection made on the first generation neither throws nor shows numbers for a route that no longer exists; the workbook of the last generation lists the same routes as its cards | **38 checks, 0 failures** | `partB/switch_check.log` |
| **C** | **five-account set, the older regression suite** (`run_all.sh`) | | | `partC/` |
| 18 | release, four cases (253 / 244 / 253 / 249 routes) · ranking (8 sorts, the T15 pair, Excel read-back, threshold filters, Compare rows) · cross-account Compare · refresh · regressions (replay, routes, open sibling, fader analysis, variants, cutoff, loader, baskets, audit cache, equity drawdown) · smoke | the same results as v160-f on its own run (253 / 244 / 253 / 249 routes, 12,485 ranking checks, 442 cross-account checks, 271 refresh checks) | **all PASS**: 0 failures; ranking **12,485 checks**; cross-account **10 pairs, 20 route sides, 442 checks**; refresh **271**; 27 tabs, 0 problems | `partC/run_all.log` |
| **D** | **13 Dec generation** | | | `post/` |
| 19 | By magic, the reviewer's acceptance table (`--acceptance`) | T29 / T15 / T30 values of the 13 Dec files (section 5) | **97 checks / 4,602 comparisons PASS** | `post/pairs_G3_check_acceptance.log` |
| **E** | **builder** (`candidates/open-snapshot/`) | | | |
| 20 | `Test-OpenSnapshot.ps1` (the owner's 26 checks, PowerShell 7.4.6 on Linux) · `run_differential.py` (old against staged builder on identical frozen inputs) | section 3 | **26 / 26 · 36 / 36 PASS**; not run: Windows PowerShell 5.1, the PC smoke test, a full staging build | `candidates/open-snapshot/results/` |
| **F** | **references** | | | |
| 21 | `reference_movement.py` | 633 published exactly once, 170 absent; the hash file 803 of 803; 20 of 20 terminal totals; the newest build (04:32Z): 0 of the 170 appeared | section 2 | `reference_movement/` |

### 7.1 What differs between v160-f and v161-f (test 14)

On the whole 15 Dec generation the two builds differ in exactly these 20 columns or labels (counts are cells over the main workbook and the 58 per-account workbooks where they are workbook columns); every other cell of every surface is equal:

* **Pending references**: Feed "Pending references (fader)" and workbook "Pending historical references (fader)": blank / NaN → **"not checked"** (no reference list was loaded in this run).
* **New columns**: "New route" and "Result not verified because" (Feed, 1,044 rows each; workbook, 59 workbooks).
* **Coverage 0 of 0 → "unavailable"** instead of a dash or a blank: Feed "Coverage %" and "Copied % of all source tickets" (93 routes), the Roster tiles "Copied %" / "Copied % · all source tickets" (93), the Roster row "Coverage % (distinct master trades copied ÷ eligible …)" (195), the workbook "Coverage %" and "Copied % of all source tickets" (394 cells), 48 Compare panels (three rows).
* **"NaN" → blank**: Feed "Open positions (this row)" on 260 routes with a stale or unknown snapshot (the v160-f defect of section 4.7).
* **Workbook Info sheet**: build label, file fingerprint and the roster-history note (one row each in 59 workbooks); the row "Generation age at export" is new and the export time rows are excluded by construction.
* The wording differences (tooltips, the new chip "Settings history: unknown before 2026-12-06" on 1,020 configured route cards) are listed by `diff_surfaces.py` (`partB/diff_f10_vs_final.log`).


## 8. Performance

**These are headless-replay timings, not measured browser timings.** Chromium runs headless in this cloud container; the stand-in connector answers from files on disk (the real listing pages and the real bytes, but no network, no real Drive round trips, no real viewer). Absolute seconds on a PC will differ; the comparison of the two builds on the same machine is the evidence. The page measures its own loads (Files → Load timings, "Save the load timings (CSV)"): measured browser numbers with the real connector come from there (section 9). Raw output: `logs_v161/post/`.

**Load**, 15 Dec generation (713,441 current rows, 727,760 unique trades, 267 files); three paired runs, v160-f and v161-f alternating, each in a fresh browser; median (`bench_pairs.sh`):

| condition | v160-f | v161-f | longest stall, worst run | memory after load, worst run |
|---|---:|---:|---|---|
| cold open (first picture = verified view) | 19.0 s | **18.3 s** | 10.4 s / 10.0 s | 1,088 / 1,122 MB |
| reopen with the browser cache | 17.3 s | **15.9 s** | 10.6 s / 9.7 s | 2,292 / 2,319 MB |
| refresh, nothing changed | 0.1 s | **0.1 s** | | |
| refresh, one file changed | 16.8 s | **16.6 s** | 9.8 s / 9.8 s | |
| refresh interrupted (last verified generation kept) | 23.3 s | **22.2 s** | | |

Phases of a cold open (median, ms; v160-f / v161-f): parse 1,215 / 1,283 · ingest 4,300 / 4,458 · derive 2,011 / 1,905 · render 6,482 / 5,514 · downloads (sum) 2,270 / 2,500 · gunzip 2,636 / 2,912. The load did not get slower; it is within the noise of the machine (−4 % cold, −8 % cached).

**Interactions**, milliseconds the page is frozen for, first time / second time (`bench_ui.mjs`, same page, two passes):

| interaction | v160-f | v161-f |
|---|---:|---:|
| Faders: open (one row per fader) | 2,924 / 2,120 | 2,952 / 2,159 |
| Faders: switch to one row per route | 2,580 / 2,127 | 2,592 / 2,217 |
| Faders: back to one row per fader | 1,337 / 1,263 | 1,526 / 1,398 |
| Faders: sort / next page | 91 / 88 · 71 / 59 | 101 / 97 · 78 / 67 |
| Roster: open (one card per fader) | 2,883 / 2,904 | 3,298 / 3,184 |
| Roster: one card per route | 4,085 / 4,248 | **5,083 / 4,797** |
| Roster: Show only faders in profit | 1,202 / 1,248 | 1,377 / 1,344 |
| Roster: change the sort | 1,273 / 1,225 | 1,357 / 1,369 |
| Roster: search one magic | 92 / 88 | 91 / 91 |
| Roster: clear search and Show | 3,119 / 2,933 | 3,273 / 3,245 |
| Global filter: one symbol (By magic tab) | 3,029 / 2,816 | 3,114 / 3,082 |
| Global filter: all symbols again | 5,281 / 3,857 | 4,812 / 4,663 |
| Global filter: one account | 847 / 676 | 807 / 799 |
| Global filter: all accounts again | 4,307 / 3,542 | 4,498 / 3,880 |

* Sorting, paging and searching stay at about 0.1 s. Most interactions are within ±10 %. **Three Roster / Faders interactions are slower: Roster one card per route +12 % to +25 %** (4.1 s → 5.1 s the first time), Roster open +9 % to +14 %, Faders back to one row per fader +11 % to +14 %: the new label columns (NEW, NOT VERIFIED, pending references, coverage text) are computed for every row. I did not optimise this; it is a cost of the follow-up.
* **The global filters are not faster and not slower** (3 – 5 s per change, as in v160-f): they redraw the default By magic tab over all 727,760 trades. The global-filter optimisation stays a separate follow-up, as agreed.
* **By magic panel** (`bench_magic_panel.mjs`, `mpCollect` + drawing, accounts of 738 to 34,101 closed orders): the collection costs 0.14 – 0.33 s per account (34,101 orders: 0.33 s, then 0.22 s); drawing the By magic tab after choosing an account costs 2.8 – 3.7 s, almost all of it the By magic tab that already existed (the same tab costs 3.0 s in v160-f); switching between the pairs and the all-strategies view and the role filter cost the same 2.8 – 3.7 s; exporting the largest account's pairs CSV or strategies CSV: 1.5 s each (click to saved file).
* Per-tab drawing times of the smoke run on this generation: By magic 3.9 s, Faders 4.7 s, Roster / faders 5.7 s, Roster / faders with one card per route 7.4 s, every other tab 0.4 – 3.1 s.


## 9. Remaining discrepancies, tests not completed, what is left for the owner

### 9.1 Remaining discrepancies on the 15 Dec generation

Nothing below is a cash difference between two screens: every figure agrees on Feed, Roster, Compare, By magic, CSV and Excel (section 7). These are things the data or the terminals still lack, each one shown on screen.

| exception | scope | what the dashboard shows | what is needed |
|---|---|---|---|
| historical references still absent | **170** on 12 accounts (95 journal-only, 65 EA-and-journal, 10 EA-only); 75 with a magic hint on 58 faders, 95 of unknown magic; **none appeared in the newest build (04:32Z)** | on the identified fader or once per account (Files → Source coverage); "Result not verified because: source coverage incomplete" on the faders of those accounts; in no figure | a broker history record per ticket; nothing is added until then |
| source coverage gaps | 6 unmapped sources (48745285, 48764299, 48764300 on HOME; 48755851, 48762327, 48765742 on VPS), 2 accounts not syncing (48745453 Terminal_8, 48750176 Terminal_18: SOURCE NOT DISCOVERED), 2 accounts with files but no trades (48740712, 48743741), 43 inactive, 10 flagged | Files → Source coverage and its CSV; "source coverage incomplete" | map the sources, repair the sync |
| open positions in stale or unknown snapshots | 30 accounts current, 1 behind, **35 stale, 4 unknown**; 4,914 of 7,242 positions (3,355 on populated routes, the 34 of the two open-only faders); 1,034 positions have no P/L value | counted, the figure blank with the age of the snapshot | terminal sync / collector run; the builder correction deployed (it clears the T9 405 and T2 16 old rows and marks 48738775 unknown) |
| coverage 0 of 0 | 60 faders / 93 routes with no eligible master trade | "unavailable", never 0 % | decide whether they copy at all (270 copy orders cite a master ticket that is not loaded: counted on the unassigned rows, never assigned) |
| faders not in the 6 Dec roster | 63 observed faders / 93 routes; configured faders' settings before 6 Dec | "settings unknown (not in the roster)"; "Settings history: unknown before 2026-12-06" | dated (versioned) roster settings |
| faders with no closed order | 34 (2 with open positions only in stale snapshots, 32 idle), plus 70 configured masters never copied | Roster cards and workbook rows with Orders = 0; counted in the By magic caption | none |
| Excel Tickets sheet of the whole roster | 398,803 child orders | omitted with a note; the 58 per-account workbooks carry it (read back: 1,044 of 1,044 routes) | use the per-account or scoped workbooks |
| interactions | Roster one card per route +12 % to +25 %; global filters 3 – 5 s per change | section 8 | optimisation, a separate follow-up |
| the folder moves | a new build every 30 to 60 minutes or so | every figure here is for the frozen 21:02:05Z generation; for later builds only the 170 were re-read (section 2) | re-run `current_data_test.mjs` and the consistency run on the next frozen generation |

### 9.2 Tests I could not complete

* **The 12 in-page checks and "Run the full check for this selection" on the actual private claude.ai page with the actual read-only Drive connector** (the page's own `claude.use('mcp')` transport). This session has the Drive connector as a tool of its own and no browser session on claude.ai. What was run instead: the page's own loader path against the stand-in that replays the real listing pages and real bytes; the 12 in-page checks pass there (12 pass 0 fail, tests 3, 6, 9).
* **Real browser downloads, reopened.** The page's `downloads` capability is a stand-in that keeps the bytes the page saves; the CSV files (Faders, By magic pairs and strategies, exceptions, pending references) were parsed and compared with their views, and the Excel files (the main workbook and the 58 per-account workbooks, which are the scoped exports and carry the Tickets sheet: the tickets of 1,044 of 1,044 routes read back) were opened with an independent reader of the xlsx XML. Not done: opening them in Excel and through the browser's own download dialog.
* **Measured browser timings with the real connector** (section 8 is headless replay).
* **Refresh on the real transport.** Unchanged, changed, interrupted and failed refresh were tested against the stand-in (271 checks); rate limits, retries and cache behaviour of the real connector are not covered.
* **The builder on Windows**: `Test-OpenSnapshot.ps1` under Windows PowerShell 5.1, `Smoke-OpenSnapshot.ps1` on the build PC, a full staging build on a frozen copy of the raw source folders, the deployment.
* **A frozen copy of the newest builds** (23:42Z, 00:42Z, 04:32Z): not frozen; for them only the lookup of the 170 was repeated.

### 9.3 The exact checks left for the owner

1. Open the private staging page. Files → Data generation: the dashboard build says `v161-f (2026-12-15)`; "Check the served file" shows `44073d82…`; the main script and roster fingerprints equal section 0.
2. Let it read the folder through the connector. Check: status "complete", the manifest is the newest build, the **Generation age** row is current (a build every 30 – 60 minutes), the header marks are green. **Files → Load timings → "Save the load timings (CSV)"** and send it: these are the measured browser timings.
3. In the box under the banner: **12 pass 0 fail**; press **"Run the full check for this selection"** with no filter, then with one symbol and with a date window.
4. Load the reference list (`ticket_layers.csv`) and, optionally, the counts file: the pending line must say 170 (or the newer number) of 1,615 and no 803; without the list it must say "not checked".
5. Download and open in Excel: the Faders CSV, the Roster workbook (all, and one account so that the Tickets sheet is included), By magic → Export pairs CSV and Export strategies CSV; compare the Info sheet's fingerprint rows with Files → Fingerprints.
6. Refresh tests: press "Refresh from Drive" with nothing changed (about 0.1 s, same digest); again after the next build (only the changed files are downloaded); once with the network switched off during a refresh (the last verified view stays with a warning).
7. The builder: `Test-OpenSnapshot.ps1` (26 checks) and `Smoke-OpenSnapshot.ps1` on the build PC under Windows PowerShell 5.1, then a full staging build on a frozen copy of the source folders (`candidates/open-snapshot/README.md`, "Rollout and rollback").


## 10. Rollback plan

Nothing in production, the offline folder, the reviewer Drive or the terminals was changed, so there is nothing to undo there.

1. **Private staging artifact** `RGjH5kvFpCZqpgf2fPTdck`: updated in place with v161-f. Its previous content is v160-f (SHA `22a4fc96…`, version 4, which is also `git show 3acde4b:mt4-dashboard/candidates/reliability/index.html`); to go back, publish that file to the same artifact (same address; the stored capabilities, downloads and the Drive connector with `search_files` and `download_file_content`, do not change).
2. **If production is approved later**: the live page `TN6q9WSaaW2kGbwTjtYrq5` holds build d (v158, `fc8a864d…`, file `mt4-dashboard/candidates/observed-routes/index.html`); republishing that file restores it. The offline copy and the reviewer Drive stay as they are until the owner decides.
3. **The builder** is not deployed (`candidates/open-snapshot/`). If it is deployed later: keep the previous `Build-DashboardData.ps1` (`a5d357c7…`) and the last complete data generation. The staged builder stops before publishing when a snapshot is invalid, so a failed run leaves the last published files as they were (rollback tested: 9 invalid inputs, previous files byte-identical); to go back, restore the previous script. The dashboard keeps its last verified generation with a warning when a refresh fails.
4. **Data**: nothing was written to Drive. The optional reference list and counts file are loaded by the person in a session and stored nowhere.


## 11. Files

All paths relative to `mt4-dashboard/`.

* `candidates/reliability/index.html` (v161-f), `README.md`, `FOLLOWUP_v161.md` (this file), `FINDINGS.md` (v160-f), `patches/` (p10 … p25, p29, `pe.py`, `build_candidate.sh`), `logs_v161/` (this follow-up's logs: `partA/`, `partB/`, `partC/`, `release/`, `post/`, `reference_movement/`, `build/`, `screens/`), `logs/` (v160-f).
* `candidates/open-snapshot/`: the builder correction (README, patch, staged builder, the owner's tests, my differential tools and results).
* `tools/verify/`: `current_data_test.mjs`, `gen_keys.py`, `generation_age_test.mjs`, `smoke_staged.mjs`, `pairs_extras.mjs`, `pairs_report.py`, `open_scope.mjs`, `info_rows.mjs`, `screens_v161.mjs`, `bench_magic_panel.mjs`, `diff_classify.py` (+ `diff_classify_expected_v160f_v161f.json`), `reference_movement.py`, `gen_integrity.py`, `ledger2.py`, `magic_pairs_collect.mjs`, `magic_pairs_check.py`, and the changed `e_coverage_test.mjs`, `consistency_collect.mjs`, `consistency_check.py`, `release_table.py`, `README.md`.

