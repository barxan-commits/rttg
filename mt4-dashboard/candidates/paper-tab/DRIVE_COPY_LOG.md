# One-time copy of the paper register into Drive (2026-12-27)

Done at the owner's request ("Copy to Drive", after the question "Copy your current register into the Drive _DASHBOARD folder as a one-time test?").
It is a test of the path, **not** the automatic delivery: the 02:15 HOME task still has to copy a fresh `Paper_Experiments.html` into Drive every morning.

| | |
|---|---|
| Action | one file created, nothing replaced, moved, shared or deleted |
| Where | Drive folder `_DASHBOARD` (id `1zFwqevcojadLRNWRwnHRRGV007i4TWmR`, the folder that holds `mt4dash_manifest.json`) |
| File | `Paper_Experiments.html`, `text/html`, not converted to a Google type, 149,796 bytes, Drive id `1J2uDIb2IoO_tTogh2U_FtSAA7wmTBQDH`, created 2026-12-27 19:30:58 UTC |
| Content | the register page the owner uploaded last: R77, built 2026-12-27T19:24:12+02:00, 103 experiments, 55 feed-check IDs; SHA-256 `7795ab0cce7b29fa9d188fe03fa225fad8274b765d170224eb5b249169cc11c4` |
| Before | no `Paper_Experiments.html` or `paper_experiments.json` anywhere in the Drive (exact-title and "contains" searches) |
| Verified | downloaded back through the connector: byte-identical (same SHA-256 and size); exactly one file of that name in the whole Drive; it is a direct child of `_DASHBOARD` |

Effect: the v162-g tab finds it in the dashboard folder and shows "from Google Drive". Builds that do not have the tab (v162-f and older) ignore it: the page only lists data files, and
`Build-DashboardData.ps1` touches only `trades_*`, `equity_*` and `*.tmp` there. From 2026-12-28 01:05 UTC (03:05 HOME time) the tab says the register is older than the next scheduled report until a fresh file arrives.

Undo: trash that one file in Drive (the tab then shows its empty state, or the register the browser kept).

## Later (2026-12-27, observed read-only)

The same file (same Drive id) got a second revision at 2026-12-27 20:40:45 UTC, written from the owner's side, not by this work: 162,225 bytes, R77 built 2026-12-27T22:40:34+02:00, 113 experiments,
SHA-256 `990747e47690d31b786cb4361aebbf72705c5a4ad133d7739edce094a523e4dc`. The dashboard only reads it; nothing in this repository writes to Drive.
