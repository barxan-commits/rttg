#!/usr/bin/env python3
"""Patch 24 for candidate f: settings shown on a card are those of the roster file; for older trades they are unknown, and the page says so.

The Roster file in this build is dated 2026-12-06. A configured fader card says "Settings: saved", which a reader can take as "these results were produced with these settings". For a route whose first trade
lies BEFORE the roster date that is not known: the roster holds the settings saved on that date, not the settings in force when the older trades were made. The card gets one more chip, "Settings history:
unknown before <roster date>", in the same row; the existing "Settings: saved" chip is unchanged (the release checks read it). The workbook Info sheet says the same once. An observed fader has no roster entry
and keeps its "Settings: unknown (not in the roster)" chip."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep(r"""function rosStatusRow(e) {""", r"""const rosRosterDate = () => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((ROSTER && ROSTER.updated) || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };   // the day the roster file was written
function rosStatusRow(e) {""", name='roster date helper')
P.rep(r"""  chip('Initialized', Number.isFinite(st.init)""", r"""  { const rd = rosRosterDate(); if (!e._observed && Number.isFinite(rd)) { const f0 = rosterFirst().get(e.a + '|' + e.m); if (Number.isFinite(f0) && f0 < rd) chip('Settings history', 'unknown before ' + fmtDate(rd), 'warn', 'The roster file is dated ' + fmtDate(rd) + ': it holds the settings saved on that day. This magic traded from ' + fmtDate(f0) + ', so the settings in force for its older trades are not recorded (unknown); they are not shown as if they were known.'); } }
  chip('Initialized', Number.isFinite(st.init)""", name='settings history chip')
P.rep(r"""['Roster', 'updated ' + (ROSTER ? ROSTER.updated : '')],""", r"""['Roster', 'updated ' + (ROSTER ? ROSTER.updated : '') + ' · the settings are those saved on that date; the settings in force for older trades are not recorded (unknown)'],""", name='info row roster')
P.save()
