#!/usr/bin/env python3
"""Patch 10 for candidate f (base: candidate e). The four hunks of the reviewer's staging_only.patch, applied BY FUNCTION to candidate e, plus the build label.

  a  renderFaders   the grouped Faders tab also lists configured faders that have closes in the selection (it did so only in the split view)
  b  rosFind        a Compare / selection key of an observed fader (account|magic) finds the observed entry in the grouped view
  c  rosMissing     a grouped entry has a row key (_rk) but no parent ids, so the old test treated it as a ROUTE with an empty source: every open child was skipped
                    (copied too low) and the route start replaced the fader's first-copy time (eligible too low). Whole-fader entries (_all) are no route.
  d  renderRoster   observed copy faders are listed in the grouped Roster -> Faders view as well (they were only added in the one-row-per-route view)
Root cause and effect measured on the real generation 2026-12-13T17:02:03Z: 126 grouped faders had a Feed coverage different from the Roster (copied 126 rows, eligible 28 rows)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep("const DASH_BUILD = 'v159-e (2026-12-13)';", "const DASH_BUILD = 'v160-f (2026-12-15)';", name='build label')
P.rep("  if (!opt.compact && SPLIT.fm && ROSTER) {", "  if (!opt.compact && ROSTER) {", name='a renderFaders: configured faders with closes also in the grouped view')
P.rep("  for (const l of ['faders', 'masters', 'copiers', 'history']) for (const e of ROSTER[l]) if (rosKey(e) === k) return e; return null;",
      "  if (p.length === 2 && ROS.mode === 'faders' && ROS_CTX.observed?.has(k)) return ROS_CTX.observed.get(k);\n  for (const l of ['faders', 'masters', 'copiers', 'history']) for (const e of ROSTER[l]) if (rosKey(e) === k) return e; return null;", name='b rosFind: observed fader in the grouped view')
P.rep("let sinceR = Infinity; const route = e._rk ? { sa: e._pa, sm: e._pm, un: !!e._unassigned } : null;", "let sinceR = Infinity; const route = e._rk && !e._all ? { sa: e._pa, sm: e._pm, un: !!e._unassigned } : null;", name='c rosMissing: a whole-fader entry is no route')
P.rep("const observed = ROS.mode === 'faders' && ROS.fpm ? observedFaderEntries(byAM) : new Map();", "const observed = ROS.mode === 'faders' ? observedFaderEntries(byAM) : new Map();", name='d renderRoster: observed copies in the grouped Faders view')
P.save()
