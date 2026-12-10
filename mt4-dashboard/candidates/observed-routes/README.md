# Candidate: observed copies + configured faders with closed orders (private staging only)

Not production. `mt4-dashboard/index.html` (af3755a, SHA-256 `6a5bb3b0aba261bd390ee79c25d407ec69a735c2aceb5b6fc81e8a5b0bc398a6`) is unchanged; the live artifact is unchanged.

| file | what |
|---|---|
| `observed-routes.patch` | the reviewer's patch, byte for byte. af3755a + this patch = `index.html` with SHA-256 `ee25a95499b9470155e34564841d12c1faf7fbc2e6c3ea65f5d5ff82e2204bb1` (equals `candidate_sha256` of the reviewer's verification.json) |
| `index.html` | the supplied candidate (this commit) |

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
