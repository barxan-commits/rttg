# Candidate: observed copies + configured faders with closed orders (private staging only)

Not production. `mt4-dashboard/index.html` (af3755a, SHA-256 `6a5bb3b0aba261bd390ee79c25d407ec69a735c2aceb5b6fc81e8a5b0bc398a6`) is unchanged; the live artifact is unchanged.

| file | what |
|---|---|
| `observed-routes.patch` | the reviewer's patch, byte for byte. af3755a + this patch = `index.html` with SHA-256 `ee25a95499b9470155e34564841d12c1faf7fbc2e6c3ea65f5d5ff82e2204bb1` (equals `candidate_sha256` of the reviewer's verification.json) |
| `observed-labels.patch`, `observed-cutoff-open-masters.patch` | wording of observed routes; master positions that opened after a cutoff (sections below) |
| `drive-listing-repeated-ids.patch` | the Drive loader counts a repeated Drive id once and records every file's Drive id / name / rows (last section) |
| `index.html` | the staged build = **build d**, SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e` = af3755a + the four patches in the order of the sections below. Build c (`512ec9f7…1b0d`) is this file with `drive-listing-repeated-ids.patch` reversed (`patch -R -p1`) |

The reviewer's patch changes which routes are listed: the Feed includes the closed orders of configured faders even with no recognised link; the Roster one-row-per-master view and the Compare lookup /
Excel export include observed copy groups. It does not add settings to the roster and does not change parent matching.

## Label patch (`observed-labels.patch`) → `index.html` = build b, SHA-256 `2d80c231c38d63cc3026355b6e9e96aa69dab9bbfc10b6e4ebc127cd3b23e87c`

An observed fader is not in the roster file, so nothing about its settings is known. The supplied build still printed roster defaults as if they were observations on all 40 observed routes:
the chip "Settings: saved", "roster says extras not stated / are not ON" in the extras rows and tooltips, and (on 2 cards) the two extras tiles flagged red as a breach of a roster setting.
The patch shows "Settings: unknown (not in the roster)", "not in the roster: extras setting unknown", no red flag and "unknown (not in the roster)" for the pre-window setting. Configured routes read exactly as before.

Checked on the generation of 2026-12-10T13:42:03Z (`tools/verify/diff_surfaces.py`, supplied build vs the final build, which is this build plus the cutoff patch below; that patch does nothing without a cutoff): Feed rows (988), Roster cards (1,094), Compare pairs (507), the all-route workbook and the 56 per-account workbooks
differ in **no number and no cell**; 207 pieces of wording differ, all on cards of observed routes (80 row labels, 40 + 40 tooltips, 40 chips, 3 Compare rows, 4 tile classes).
`release_table.py` fails the supplied build on exactly those 40 observed routes and passes the patched build.

## Cutoff patch (`observed-cutoff-open-masters.patch`) → `index.html` = build c (the staged build), SHA-256 `512ec9f71e2a13764b4e604c662c933be5c91bc5c59469556b9c80058df61b0d`

Found by the cutoff release case (view as of 2026-12-09 21:11:00). `masterTradesByKey()` pushed every position that is open NOW as a possible master trade, including positions that opened after the cutoff.
They counted as eligible master trades (and their copies as copied) in the coverage figures: on 269 of 981 routes the "eligible" count was 1 to 31 too high, on 195 of them "copied" too, so the coverage % differed from what it was at the cutoff.
Orders, net, buckets and drawdowns were not affected (all 981 routes matched the independent ledger to the cent). The patch skips open positions whose open time is at or after the cutoff.
Without a cutoff (`state.to === null`) the line has no effect: the whole-data case is identical for builds b and c. With the patch the cutoff case passes on 981 of 981 routes (712 without it).
This defect is not in the reviewer's patch: it is in af3755a as well.

## Drive listing patch (`drive-listing-repeated-ids.patch`) → `index.html` = build d (the staged build), SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e`

Build c, staged privately, read the generation 2026-12-10T16:12:04Z and said: "Last refresh FAILED … the manifest declares 676,788 trades but the files of this build hold 689,285 market rows (+12497)", while the unique count (691,107) was right.

**Cause.** The connector's `search_files` returns pages of uneven size and returns some files again at the start of the next page (its own documentation: "Duplicate results can occur across page boundaries"). Measured on the real folder:
4 pages of 5 / 69 / 100 / 86 records, 260 records for 256 distinct Drive ids, 4 of them returned twice, 161 current trade files, 17 archive trade files, no file name with two Drive ids. `driveListFolder` concatenated the pages, so a returned-twice
file was downloaded and summed twice. The two trade files returned twice in the failing listing hold `trades_48750213_2026-10_p2.csv.gz` 10,000 + `trades_48747502_2026-11.csv.gz` 2,497 = **12,497** market rows, exactly the surplus.
The unique count was right because trades are de-duplicated by (account, ticket) — which is why the symptom was a wrong file-row sum next to a right trade count.

**What the patch does.** The completeness check is unchanged (manifest `trades` must equal the market rows of the current trade files the manifest lists; archives are read separately). Around it:

* each Drive id is kept once; a repeated id is counted and named (an information line, not an error);
* every file record carries Drive id, name, Drive modified time, rows (market / non-market), new trades, duplicates and how many times the search returned it — in the Files tab (columns *Drive ID*, *Times listed*), in the button
  **Save the file list (CSV)** (one line per file, `# generation` and `# Drive listing` footer lines) and in the Info sheet of the Excel export;
* the Data generation panel says *Current trade files N read (manifest lists M) · X current rows … = manifest ✓* (or *≠ manifest … ✗*), *Closed trades … unique … history included*, and *Drive listing R records returned in P pages · D distinct Drive ids · k repeated id(s)
  counted once (…) · no file name with two Drive ids*;
* a file name that resolves to two different Drive ids: both copies are read and compared. Identical bytes: the newest copy is kept and the name is flagged (warning). Different bytes: **neither is used** (either could be the file the build wrote), the file counts as
  missing and the generation is NOT complete. A manifest file name with two Drive ids is flagged the same way.

**Checked** (the page reads a stand-in connector with the paging measured on the real folder, generation 2026-12-10T13:42:03Z, `tools/verify/staging_listing_test.mjs`; the generation of 16:12:04Z was no longer in the folder, which only keeps the latest build):
build c, the two trade files returned twice: NOT complete, 163 current trade files, 686,373 rows against the manifest's 673,876 (+12,497) — the failure of the private page reproduced. Build d: no repeats → complete, 161 current trade files, 673,876 rows = manifest, 688,195 unique;
the real paging (260 records, 256 ids, 4 repeats) → complete, same numbers; the two trade files returned twice → complete, rows = manifest; a second Drive id with identical bytes → complete, flagged; a second Drive id with different bytes → NOT complete, flagged
(160 current trade files, 673,123 rows against 673,876). Regression on build d: every tab renders (27 tabs, 0 problems), `refresh_test.mjs` 271 checks / 0 failures, whole-data four-surface release table (real-like paging) 988 of 988 routes PASS, 0 global failures.

Not exercised: the claude.ai transport between the artifact and the connector (the real paging was measured on the real connector; the page code was run against a stand-in that reproduces it).

## Live publication (build d)

Approved by the owner and published to the existing live page on 2026-12-10 as **version 158** (version id `1796932606-c086`) from this `index.html` (SHA-256 `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e`, commit `451ebb5`). Sharing, the Drive grant (`search_files`,
`download_file_content`, `create_file`), the downloads grant and the runtime version (0.2.69) of the live page were not changed. The page file read back from the live URL (2,128,453 bytes, SHA-256 `261ab9a1a4f141c3d2250c79679bf8266f7a97eb10f3727421007e194de5c835`) is byte-identical to the private staging page's version 2 and contains this build at offset 349.
The version it replaced, 157 (2,007,906 bytes, SHA-256 `30ad185cdb047df0a59c1b7fa409e11e23214fe74b07a45ed94b95acce251f99`), is kept as a local copy in the session; the offline Drive copy was not touched and is still 157. Build d and v157 call the same runtime APIs (`downloads`, `mcp` / `callTool`, the same three Drive tools).

Replay on the REAL generation, with the page file read back from the live URL: manifest `2026-12-10T19:32:03Z` (226 files, declares 678,174 trades); the real folder listing of that moment returned 262 records in 4 pages (5 / 68 / 100 / 89) for 256 distinct Drive ids, 6 of them twice (5 current trade files with 6,960 market rows, 1 equity file).
A stand-in connector replaying those 4 pages exactly (`tools/verify/replay_real.mjs`): the live page reads 161 current trade files, 678,174 current rows = manifest ✓, 692,493 unique trades with history, no file name with two Drive ids → **complete**. Build c on the same data reads 685,134 rows (+6,960) → NOT complete, the failure seen on the private page.
An independent count of BUY / SELL rows over the 161 distinct current trade files gives 678,174. This is not a click in the live page: only a person pressing *Refresh from Drive* there exercises the claude.ai transport between the page and the connector.

## Offline copy (Drive folder DASH_OFFLINE)

Updated on 2026-12-10 (~21:00 UTC), on the owner's "update offline", to build d: four pieces `index.html.part1of4` … `part4of4` (532,021 / 532,038 / 532,010 / 532,020 bytes, split before a space so that no multi-byte character is cut; joined in order = this `index.html`, SHA-256 `fc8a864d…5f83e`).
Each piece was downloaded back from Drive and compared byte for byte before the previous pieces (build 157) were trashed. `Serve-Dashboard.ps1` on the PC joins the pieces when it starts (`OPEN_DASHBOARD.bat`) and removes them; the `index.html` in the folder is the file the PC joined on 2026-12-07 until then.
Before uploading, build d was run through the OFFLINE path: the real `dashboard-shim.js` from that folder, a local server that behaves like `Serve-Dashboard.ps1` (`tools/verify/offline_shim_test.mjs`) and the real generation of 2026-12-10T19:32:03Z as the `_DASHBOARD` folder: complete, 161 current trade files, 678,174 current rows = manifest, 692,493 unique trades with history, one listing page of 256 ids (the shim never pages), no page error.
