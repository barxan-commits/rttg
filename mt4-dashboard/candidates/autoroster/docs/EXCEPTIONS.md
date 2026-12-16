# Remaining exceptions and what the evidence says (private staging, nothing applied)

Everything below is read-only analysis of the owner's frozen generation G4 (2026-12-15 21:02:05 UTC), the review package evidence (December 15 and the December 16 dry run) and the research roster of 2026-12-06.
Nothing here was applied to a terminal, a sync script, a schedule, Drive or the production page. Proposed lines are **proposals for the owner's decision**.

**Rechecked on a newly frozen complete generation, G5 (2026-12-16 15:42:04 UTC build, 739,824 unique closed trades, 725,505 current rows):** the sync report still names the same four terminals (`SOURCE_NOT_DISCOVERED`) and the same six unmapped accounts; nothing changed in sections 1 and 2. The historical references moved (section 5).

## 1. The four source discovery failures (SOURCE NOT DISCOVERED)

| Installation | Expected account | Newest closed trade in the dashboard data | Last collector status write | Collector then said | Rows in the data | What the sync folder now shows |
|---|---|---|---|---|---|---|
| HOME `Terminal_8` | 48745453 | 2026-10-30 21:25:32 | 2026-10-31 11:53:32 | connected: NO | 36,462 closed | no folder logs into 48745453 |
| HOME `Terminal_18` | 48750176 | 2026-10-30 22:41:38 | 2026-10-31 11:53:37 | connected: NO | 18,395 closed | no folder logs into 48750176 |
| VPS `Terminal_2` | 48733632 | 2026-10-15 15:13:09 | 2026-10-18 15:29:47 | connected: NO | 7,682 closed | folder `33EBF83F…` now holds a collector file for **48762327** (11-25 21:49) next to the old trades/statement of 48733632 (08-26) |
| VPS `Terminal_9` | 48740502 | 2026-09-02 15:29:14 | 2026-09-12 01:17:24 | connected: NO | 1,188 closed | folder `7FC6AB65…` now holds a collector file for **48755851** (10-28 15:46) |

* All four are **silent for 6 to 14 weeks** (no trade, no snapshot, collector disconnected), so they are stopped or re-logged installations, not a fresh outage. The sync reports them correctly: it cannot find the account it expects.
* Two of the four are also **login switches** (VPS Terminal_2 and Terminal_9). The old accounts stay what they are: historical, separate. Nothing was repointed, merged or promoted.
* The unsuffixed `_sync_status.txt` of 2026-08-26 (VPS) shows Terminal_2 and Terminal_9 copying OK. It is an old report: the page now ranks reports by the time they were written, so an old success never overrides a newer failure (see section 5).

**Why the earlier dashboard showed only two of the four.** `buildHealthRows` of v161-f compared the newest "Run" of one PC with the other PC's (HOME 09:27:36 against VPS 08:47:14 = "40 minutes behind") although both are local clocks without a UTC offset, and then hid the failures of the PC it called behind (VPS Terminal_2 and Terminal_9 appeared as Inactive). The two clocks do not even agree on the offset: the VPS manifest pair `generatedAt 22:02:05` / `generatedUtc 21:02:05Z` is UTC+1, the review PC stamps `+02:00`. If HOME is on the review PC's clock, the VPS run was in fact about 20 minutes **newer**. Reproduced on the supplied fixture (all ten file orders) and fixed in patch a04; see TESTS.md.

## 2. The six unmapped accounts

| Account | PC | Folder (hash) | Evidence | Research roster of 2026-12-06 | Rows in the dashboard data |
|---|---|---|---|---|---|
| 48764299 | HOME | `333C52A7…` | AutoID found the login, the AccountMap has no line | **`HOME_Terminal_8`: 20 masters** | none |
| 48764300 | HOME | `A87D551D…` | same | **`HOME_Terminal_18`: 20 masters + 6 faders** | none |
| 48745285 | HOME | `DB3962E2…` | same | `HOME_Terminal_16`: 1 fader | none |
| 48762327 | VPS | `33EBF83F…` (the Terminal_2 folder) | collector file written 11-25 21:49 | none | none |
| 48755851 | VPS | `7FC6AB65…` (the Terminal_9 folder) | collector file written 10-28 15:46 | none | none |
| 48765742 | VPS | `00286F61…` (the **M15_Terminal** folder) | collector file written 12-10 00:52 | none | none |

* **47 research-roster entries sit on accounts the sync does not collect** (20 + 26 + 1). Their trades are not in the dashboard at all, so no ranking of them is possible until the accounts are mapped. This is the most valuable open decision.
* The VPS `M15_Terminal` installation (status files for 48738569) now logs into 48765742: a third login switch.
* An unmapped account alone does not prove missed trades: the collector files of the three VPS accounts stopped being written on 10-28, 11-25 and 12-10. Whether they contain closed trades can only be known after the sync collects them.
* Broker-server collisions were checked: none of the 65 accounts with a collector status reports more than one broker server.

**Proposal (not applied).** Map each new login. Two conventions exist in the deployed script; both keep the old accounts separate, because the dashboard keys everything by account:

```
# Option A, the convention used for Terminal_6 on 2026-09-16 (new account on the existing label):
'48764299' = 'Terminal_8'      # replaces '48745453' = 'Terminal_8'   (collector silent since 2026-10-31)
'48764300' = 'Terminal_18'     # replaces '48750176' = 'Terminal_18'  (collector silent since 2026-10-31)
'48762327' = 'Terminal_2'      # replaces '48733632' = 'Terminal_2'   (silent since 2026-10-18)
'48755851' = 'Terminal_9'      # replaces '48740502' = 'Terminal_9'   (silent since 2026-09-12)
# Option B, new labels (keeps the old lines; the old failures then stay on the health list until the old lines are removed):
'48764299' = 'Terminal_8--48764299'     '48764300' = 'Terminal_18--48764300'     '48745285' = 'Terminal_16--48745285'
'48762327' = 'Terminal_2--48762327'     '48755851' = 'Terminal_9--48755851'     '48765742' = 'M15_Terminal--48765742'
```

Decisions for the owner: A or B per terminal; whether `48745285` and `48765742` are wanted at all; whether the four silent old accounts are retired (the dashboard cannot know that: it shows the failure with the age of the silence, and keeps the history).

## 3. The 55 configuration exceptions (the saved profile cannot settle them)

They are questions about saved configuration, not 55 failed strategies. Nothing was added, changed or routed from them; the research-roster cards stay as they were.

| Lines | Terminal | Reason | What the roster has | What is needed |
|---|---|---|---|---|
| 13 | Phase4 | explicit controller method magics (`PH4_Matrix_ATR_DEMO`) | 13 masters as `Master_Matrix_ATR` | a reviewed method map for this build (name + input version + on-disk build fingerprint) |
| 13 | T7 | same (`Master_Matrix_ATR`) | 13 masters | same |
| 12 | T99 | strict-mirror identity conflict (`PropFirm_MultiPyramid_Auto-31-5-3_STRICT_TRUE_MIRROR`) | 12 masters | the role of a strict true mirror (master, fader or direct mirror), from tickets and settings |
| 1 | T3 | same expert, magic 1781072 | a fader named UNKNOWN | same |
| 8 | T33 | remote faders (`HC_RemoteReverse_*`, `HC_P378_*`): the saved inputs name no source account | 8 faders with declared source magics (2611221xx / 2611223xx) | the source account of each remote fader; no route is created from the saved profile |
| 5 | T30, T34, T40, T44, T45 | controllers whose method magics are not in their saved inputs | the controller is a configured master | the candidate method lists are held (section 4) |
| 2 | T36 | `DirectReverse_v1_00_DEMO` (magic 4104063, 4104064): role not recognised | not in the roster | which family it belongs to (a direct reverse receiver is **not** a reverse fader: do not combine by magic alone) |
| 1 | T15 | fader 7667: the saved chart now names no source | declared sources 2604194, 2604195, 261122410, 261122411 | whether the source list was cleared on purpose |

Totals: 26 explicit method rows + 13 strict mirrors + 8 remote faders + 5 controllers + 2 unknown roles + 1 missing source = 55. The page shows them grouped (16 lines) with the 55 below.

## 4. IDs held with their reasons (70)

Each is a **candidate mapping only** from the review package (`Controller_candidates.csv`, on-disk build hashes recorded). They are held, not added, because the owner has not reviewed the method lists against the build, its inputs and the tickets, and because the on-disk hash does not prove which binary is loaded.

| Terminal | Account | Controller | Held IDs | Kind | On-disk .ex4 SHA-256 (start) |
|---|---|---|---|---|---|
| T30 | 48761286 | `Matrix_Protected_T30_P333_DEMO` | 19 | versions of existing masters | 5083cf1c29d4 |
| T34 | 48763186 | `Matrix_MX307B_v2_101_P401_DEMO` | 18 | versions of existing masters | d0d00f4244f6 |
| T44 | 48765667 | `P410_T44_Matrix_Master_DEMO` | 19 | new masters | c7ec555ebb5f |
| T45 | 48766388 | `P417_T45_MatrixF_Master_DEMO` | 13 | new masters | 2c8e96f908f7 |
| T40 | 48765147 | `Matrix_Gold_D_P400_DEMO` | 1 | new master | 03a955ee417b |

The complete list is `held_ids.csv` (private backlog package). **A mechanism to release them after review now exists:** the exporter (v1.3) reads an owner-approved `ROSTER_CONTROLLER_MAPS.txt` next to it. A line is applied only when the account, the expert name **and** the SHA-256 of the compiled `.ex4` all match; a replaced binary is never expanded with an old map (the rows stay held and say `controller_map_stale`); two different lines for one build are a conflict (`controller_map_conflict`). `ROSTER_CONTROLLER_MAPS.proposed.txt` contains the five candidate lines, **commented out**.

## 5. Historical references (100 absent on G5, 170 on G4)

Read-only: the question is only whether an (account, ticket) pair of the earlier list of 803 is in the published closed data (current or archive files) or in the open positions. No reference was assigned to a master, no cash was invented, nothing was imported from an example CSV.

| Generation | Published once | Still absent | Net of the published ones |
|---|---|---|---|
| review package / earlier build (04:32 UTC) | 633 | 170 | -3,729.12 |
| **G4** (2026-12-15 21:02 UTC) | 633 | 170 | -3,729.12 |
| **G5** (2026-12-16 15:42 UTC) | **703** (+70) | **100** | -3,557.59 (the 70 new ones: +171.53) |

* The 70 newly published references: 35 `EA_AND_JOURNAL`, 30 `JOURNAL_ONLY`, 5 `EA_ONLY`.
* The 100 still absent: 65 `JOURNAL_ONLY`, 30 `EA_AND_JOURNAL`, 5 `EA_ONLY`, on **eight accounts**: 7011221 (19), 48755314 (18), 48759452 (15), 48753031 (14), 48753218 (12), 48752709 (10), 48758868 (8), 48747502 (4). None of the 100 is cited by a loaded order comment; none is in the open data.
* The dashboard keeps them as *pending historical references with their dates*; they stay separate from observed and idle records. The list (account, ticket, evidence class, status on G4 and G5, file and net where published) is `historical_references_G5.csv` in the private package.
* What this does **not** show: why the collector published 70 older tickets between two builds (a re-read of history by the collector, a late statement import). That is a question for the collector's own log on the PC that owns those accounts.
