# Candidate e · source coverage, load timings, one-pass loader (private staging only)

Made from **build d** (`mt4-dashboard/candidates/observed-routes/index.html`, SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e`, the page published as version 158). Not published to the live page, not copied to the offline folder.

| | |
|---|---|
| file | `index.html` · 2,173,335 bytes · SHA-256 `6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed` · label `v159-e (2026-12-13)` |
| rebuild | `patches/build_candidate.sh <path to build d> <output>` applies `patches/p01…p03` in order; every edit is an exact-text replacement that must match exactly once, otherwise the build stops. The output must equal this `index.html` byte for byte. |
| brief | reviewer brief of 13 December 2026 (`FOR_CLAUDE.md`) and its follow-up (P411, 312 confirmed closes) |

## What it adds

| Area | Change | Where |
|---|---|---|
| Build identity | The file starts and ends with a marker. **Fingerprints** (shown at once, nothing fetched): SHA-256 of the text of the main script element (`<script id="mt4main">`) and of the roster data element, from the page's own DOM; `tools/verify/fingerprint_page.py` / `Fingerprint-Page.ps1` print the same for a file. **Check the served file** reads the page again from where it is served and shows the SHA-256 of the dashboard file (first line to last, the offline connector tag taken out), to be compared with the hash above. It says so when it cannot confirm (file://, a build without the markers, a refused read) and never shows a match it did not compute. | Files → Data generation → *Fingerprints*, *Served file* |
| Load timings | Every load (first open, Refresh, timer check, forced re-read, archive switch, manual import) is timed in phases: discovery, listing, download wall and sum, decode, cache lookups, parse, ingest, sort, derive, check, render, stability; files from cache / downloaded / MB / retries; first view and verified view; longest stall and stalls > 0.1 s (Chromium); heap; cache errors. | Files → *Load timings* (table + CSV) |
| One pass | The two-stage start is gone. It parsed, merged, derived and drew the newest months first and then did all of it again for everything (the cold open did the work twice; the first screen ranked incomplete data). Now every file is downloaded at once (six at a time; browser-cached files cost nothing), read once, merged once, checked, and only then drawn. While it runs the page shows a progress summary (files, from cache, downloaded MB, seconds, trades so far) and says "preparing" before the long synchronous part. Merge order, the conflict rule and the check are unchanged. | automatic |
| Refresh | *Refresh from Drive* with nothing new answers "Checked Drive at …: nothing changed since the build …" and does not rebuild (the timer already behaved like this). **Shift+click** reads everything again. A changed or incomplete read behaves as before (the last complete generation is kept). | header button |
| Source coverage | Verdict line, data cutoff, optional **reference ledger** (CSV with `account` and `ticket`; every ticket is looked up in the loaded trades: in the data / only through staged evidence / absent), counts of unmapped sources, terminals not syncing / stale / inactive (the Health tab's rules), accounts with files but no trades, same-ticket conflicts, excluded magics, copy orders without a master link (on demand), a table of accounts with a gap and why. Without a ledger it says **PROOF UNAVAILABLE**. | Files → *Source coverage*, header line |
| Exceptions | One new CSV per day: proof unavailable, unmapped / not-syncing / stale sources, accounts without trades, ledger tickets absent or only staged, staged rejections, conflicts, unassigned copy orders, affected routes. No existing export changes. | *Save the exceptions (CSV)* |
| Incomplete routes | Roster cards whose receiver or source account has a gap (unmapped, not syncing, no trades, ledger tickets absent) say "⚠ Source coverage incomplete: not a verified result"; *Show* has "Incomplete source coverage" / "Complete source coverage only". A stale terminal does not mark routes. Unknown tickets are never assigned to a master. | Roster |
| Staged broker evidence | Optional CSV of broker closes (e.g. `P411_confirmed_312.csv`), **private staging only**: each line is checked (market type, readable times, close not before open, net = profit + commission + swap, known account with the same currency and server, no duplicate inside the file, not already in the published generation); OFF by default; ON = the page re-reads the generation and adds the eligible lines as trades of a file `staged_*`, a red banner says so, the data-change guard ignores it and **exports are switched off** (only the exception list, load timings and file list can be saved). A ticket that the published files hold by now is skipped, never replaced. Nothing outside the file is added. | Files → *Source coverage* |
| Speed | `faderInfo` is cached by comment alone (the answer depends on the comment and on whether the magic is in a fader range, never on the magic itself): no key string per call. Same answer for all 364,800 comment/magic pairs tested (every pair of the real generation plus the magic-range edges). | internal |

Not changed: parsing and ingest rules, the merge and conflict rule, derived numbers, ranking, every tab's calculations, Excel / CSV export formats, roster data, the Drive access and the page's capabilities.

## Checks that were run on this file

| Check | Result |
|---|---|
| Rebuild | `patches/build_candidate.sh` from build d gives this `index.html` byte for byte; the page script parses (`node --check`). |
| `faderInfo`, old against new | `tools/verify/e_equivalence_fader.mjs`: identical answers for all 364,800 (comment, magic) pairs tested. |
| Loader, merge and derive unchanged | `tools/verify/digest_compare.mjs`, build d against e on the real generations 2026-12-13T09:02:02Z and 09:22:02Z, read through the page's own Drive loader (stand-in connector, the real listing pages replayed exactly): digest `16951c17bbc36726`, 703,714 unique trades, 255 files, 64 accounts; the per-file report (rows / new trades / duplicates / non-market rows of every file), money per account and per account + magic, Feed totals and conflicts are identical: 0 differing lines. |
| Coverage, ledger, exceptions, staged evidence | `tools/verify/e_coverage_test.mjs`: 56 checks, 0 failures: no-ledger verdict (PROOF UNAVAILABLE), 7 unmapped sources, 3 not syncing, 2 accounts with files but no trades, exception export by type; ledger 1,615 tickets on 24 accounts, all absent, per-account counts equal the file; P411: 312 lines, 312 eligible, 0 rejected, T30 +164.74 and T44 +8.86; seven negative cases refused with their reason; unusable ledger / evidence files refused and nothing changes; ON: 704,026 trades (+312), T30 +302 closes / +164.74, T44 +10 closes / +8.86, each of the five T44 fader arms −22.64, banner, header text, table and roster Excel exports refused (diagnostic exports allowed), refresh while ON keeps it, OFF: the published digest and trade count again; roster cards marked and the Show filter splits them (368 incomplete + 192 complete = 560 cards). |
| Build identity | `tools/verify/served_hash_test.mjs`: 19 checks, 0 failures: the SHA-256 of the file and the fingerprints equal the values computed from the file for the file as hosted, with the offline connector tag, inside a document skeleton and both; a one-byte change changes the hash; a copy without the markers and a file:// page are reported as not confirmed. |
| Frozen five-account feed | `smoke_tabs.mjs`: 27 tabs, 0 problems, 0 page errors; `refresh_test.mjs`: 271 checks, 0 failures (an interrupted or failed refresh keeps the last verified generation with its own source); `loader_test.mjs`: scenarios run, file-order independence identical, 0 page errors. |
| Offline path | `offline_shim_test.mjs` with the real `dashboard-shim.js` and a server that injects it like `Serve-Dashboard.ps1`: complete, 161 current trade files, 689,395 current rows = manifest, 703,714 unique trades. |
| Whole-data four-surface release | `tools/verify/staging_run_release.sh` case `base` (all data, no cutoff) on the real generation 2026-12-13T09:02:02Z, read through the page's own Drive loader, against the independent ledger (`ledger2.py`): 993 routes with orders (382,916 orders, net −160,626.76); Feed, Roster cards and the saved Excel PASS 993 of 993, Compare PASS 988 (5 routes have no pair: n/a); largest dollar difference over all routes 0.00; Feed = Roster = workbook = ledger; 0 failures. (The cutoff and period cases were not re-run on this build: no calculation they exercise was touched; the digest comparison above covers the data they read.) |
| Private staging page | Version 3 of the staging artifact read back: the dashboard file inside the host's 364-byte wrapper hashes to `6ea91466…` (the candidate). |

### Load benchmark (local replay of the real generation: 255 files, 703,714 unique trades; no Drive round trip; Chromium; 3 paired runs, A1 B1 A2 B2 A3 B3, each in a fresh browser; median / worst)

| Condition | build d: total | build d: first view / verified view | candidate e: total | e: first = verified view | longest stall (worst) d → e | JS heap (worst) d → e |
|---|---|---|---|---|---|---|
| cold open | 30.9 / 31.0 s | 10.0 s (preview of the newest months, incomplete) / 30.9 s | **19.1 / 19.7 s** | 19.1 s | 13.1 → 10.3 s | 1.68 → 1.03 GB |
| warm reopen (browser cache full) | 27.4 / 28.6 s | 8.3 s / 27.4 s | **17.4 / 17.6 s** | 17.4 s | 12.8 → 10.9 s | 2.67 → 2.15 GB |
| Refresh, nothing changed | 19.6 / 21.4 s | 19.6 s | **0.1 / 0.1 s** (checked, no rebuild) | – | 14.6 → 0 s | 3.07 → 1.20 GB |
| one trade file changed | 19.8 / 21.1 s | 19.8 s | **16.2 / 18.0 s** | 16.2 s | 11.4 → 11.1 s | 3.61 → 2.76 GB |
| interrupted sync (one file fails 3 times) | 25.5 / 26.1 s | 25.5 s | **22.1 / 22.9 s** | 22.1 s | 10.4 → 9.4 s | 3.80 → 3.17 GB |

The interrupted rows include 7.6 s of the loader's own retry waits; both builds keep the last complete generation. The first screen of a cold open now appears when the whole generation is read and checked (19 s) instead of after the preview (10 s); the verified screen appears 12 s earlier and nothing incomplete is ranked in between.

### Where the 17 s of a warm open go (the page's own timings, then a CPU profile)

Cache reads and downloads 0.5 s (wall) · parse 1.1 s · ingest 4.6 s · sort 0.3 s · derive 2.6 s · drawing the default tab 6.7 s. Inside the drawing: the *By magic* rows 3.7 s (`masterExtra` 2.8 s: `faderOf` 1.4 s, `srcOf` 1.2 s, `copiedByMap` 0.9 s), the filter lists 0.8 s, the content digest 0.8 s; inside ingest: `parseMT` 0.8 s. The longest stall (~10 s) is the synchronous derive + draw after the last file.

## Not done (and why)

* **Parsed-partition reuse across loads.** Parsing is ~6 % of a load; the work is ingest (~19 %), derive (~14 %) and drawing the default tab (~37 %). Reusing parsed files would save at most ~1–4 s of ~20 s and needs a persistent cache keyed by folder, file id, revision, parser version and archive policy; the risk (a stale partition in a figure used to pick winners) is larger than the gain. The measured hot spots are listed in `README.md` of `tools/verify` (profile) and in the report.
* **Deferring the default tab's calculations** (`By magic` rows: `masterExtra`, ticket index, baskets ≈ 3.7 s) would change when numbers appear; not changed without the owner.
* **A real-connector benchmark.** The local replay has no Drive round trip; the page now records its own timings so the operator can measure it (see the operator checklist, section F).
