# Offline copy of the dashboard (Drive folder `MT4_Terminals/DASH_OFFLINE`) - update log

The offline copy is refreshed only on the owner's instruction ("update offline"). `Serve-Dashboard.ps1` on the PC joins the pieces `index.html.partKofN` (in order, once all N are present) into `index.html` and removes them. Pieces are cut **before a space byte**, so no multi-byte character is split. Never leave two piece sets of different builds in the folder: the join would mix them.

Procedure used (both updates): build the pieces from the exact page bytes, upload them next to the old pieces, download every piece back and compare it byte for byte, join the downloaded pieces and compare the SHA-256 with the page, only then trash the old pieces (Drive trash, recoverable for 30 days). Before uploading, the page is run through the offline path (`tools/verify/offline_shim_test.mjs`: the real `dashboard-shim.js` of the folder, a local server that behaves like `Serve-Dashboard.ps1`, a real generation as the `_DASHBOARD` folder).

| Date (UTC) | Build | Page SHA-256 | Pieces | Result |
|---|---|---|---|---|
| 2026-12-10 | build d (live version 158) | `fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e` (2,128,089 bytes) | 4: `part1of4` ... `part4of4` (532,021 / 532,038 / 532,010 / 532,020 bytes) | see `candidates/observed-routes/README.md`, section "Offline copy" |
| 2026-12-24 | **v162-e (2026-12-17)**, live version 161 (version id `1797521623-a12a`) | `c7a16be28f402e8d1bdfe7add9d6a4d7ca1de7ca9274906c1e1a355e13a16cd4` (2,466,244 bytes) | 5: `part1of5` ... `part5of5` (493,289 / 493,279 / 493,264 / 493,163 / 493,249 bytes; SHA-256 `d7f810a9...ccb8`, `9c6a0977...53f7`, `2dc4048d...a34a`, `02ed9403...59c1`, `739cd6b3...e245`) | below |

## 2026-12-24 update (v162-e)

* **Source:** the page file read back from the live artifact (wrapper stripped) = the file the owner supplied, SHA-256 `c7a16be2...6cd4`.
* **Offline-path test before the upload:** v162-e with the folder's real `dashboard-shim.js` (identical to `home/dashboard-shim.js`, 3,402 bytes) on the real generation of 2026-12-17T08:42:02Z: complete, 168 current trade files, 732,931 current rows = manifest, 747,250 unique closed trades, listing 271 records in one page, no page error (the only console message is the 404 for `favicon.ico`); the page's "feed stopped" warning is only the age of that generation.
* **Upload and check:** five new files in the folder, each downloaded back and byte-identical to its local piece; the five downloads joined give 2,466,244 bytes with SHA-256 `c7a16be2...6cd4`.
* **Old pieces:** the four build-d pieces `index.html.part1of4` ... `part4of4` were moved to the Drive trash after that check (restore them from the trash to go back; trash the five `of5` pieces at the same time).
* **Not touched:** `Serve-Dashboard.ps1`, `dashboard-shim.js`, `Open-Dashboard.ps1`, `START_SERVER.vbs`, `OPEN_DASHBOARD.bat`, `HOME_SETUP.txt` (it still speaks of 6 pieces), `server_url.txt`, and the loose `index.html` of 2026-12-07 (1,999,284 bytes, written by the PC). That loose file is overwritten when the PC next starts the server and finds all five pieces.
* **Still to happen on the PC:** the owner starts the dashboard (`OPEN_DASHBOARD.bat`) once Google Drive for desktop has synced the five pieces (right-click the folder, "Available offline"); the server then joins them. Not testable from the cloud session.
