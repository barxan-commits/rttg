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

@@CHECKS@@

## Not done (and why)

* **Parsed-partition reuse across loads.** Parsing is ~6 % of a load; the work is ingest (~19 %), derive (~14 %) and drawing the default tab (~37 %). Reusing parsed files would save at most ~1–4 s of ~20 s and needs a persistent cache keyed by folder, file id, revision, parser version and archive policy; the risk (a stale partition in a figure used to pick winners) is larger than the gain. The measured hot spots are listed in `README.md` of `tools/verify` (profile) and in the report.
* **Deferring the default tab's calculations** (`By magic` rows: `masterExtra`, ticket index, baskets ≈ 3.7 s) would change when numbers appear; not changed without the owner.
* **A real-connector benchmark.** The local replay has no Drive round trip; the page now records its own timings so the operator can measure it (see the operator checklist, section F).
