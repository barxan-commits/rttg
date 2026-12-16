#!/usr/bin/env python3
"""Patch 23 for candidate f: coverage under a date window no longer reports an accounting defect that is not one.

Found by the filtered consistency run on the 2026-12-15 generation (from 2026-12-10, to 2026-12-14): the in-page check "copied never above eligible, no accounting defect" failed on 435 routes, and the same
happened in candidate v160-f. The page counted as COPIED the master of every still-open child, whatever the dates, while the eligible population leaves out what the dates leave out
(a master that closed before the first date; a position opened at or after the cutoff, which did not exist then: the page's own rule in masterTradesByKey). Of the 1,173 copied masters outside the eligible
population on that window, 1,172 were masters of OPEN children opened after the cutoff and 1 was a master that closed before the first date. None is an accounting defect.

  open children    an open child (or a master) opened at or after the cutoff did not exist at the cutoff: neither copied nor eligible (the rule of masterTradesByKey), so it is not taken as copied
  outside window   a copied master outside the eligible population by the rule that builds that population (closed before the first date, opened at or after the cutoff, outside the common window of a Compare)
                   is counted apart (MS.outside, shown in the tooltip of the Copied % tile), not as a defect
  defect           what remains outside the eligible population without a reason is still an accounting defect and is still shown and still fails the check
Nothing changes without a date window: the figures of every unfiltered case are identical (copied, eligible, defect 0)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep(r"""const take = (s0) => { copiedSrc.add(srcKey(s0)); keys.add(masterKeyOf(s0));""", r"""const copiedM = new Map(), inElig = new Set(); const take = (s0) => { copiedSrc.add(srcKey(s0)); copiedM.set(srcKey(s0), s0); keys.add(masterKeyOf(s0));""", name='take records the master')
P.rep(r"""{ if (!openPass(o)) continue; const f = faderOf(o); if (!f.is || f.extra || !f.master) continue; const m = srcOf(o); if (!m) continue; if (route && (route.un || m.account !== route.sa || String(m.magic) !== route.sm)) continue; take(m); }""",
      r"""{ if (!openPass(o)) continue; if (state.to !== null && Number.isFinite(o.openTime) && o.openTime >= state.to) continue; /* opened at or after the cutoff: it did not exist then */ const f = faderOf(o); if (!f.is || f.extra || !f.master) continue; const m = srcOf(o); if (!m) continue; if (route && (route.un || m.account !== route.sa || String(m.magic) !== route.sm)) continue; if (state.to !== null && Number.isFinite(m.openTime) && m.openTime >= state.to) continue; take(m); }""", name='open children respect the cutoff')
P.rep(r"""out.cands++; if (copiedSrc.has(srcKey(m))) { out.copiedIn++; continue; }""", r"""out.cands++; if (copiedSrc.has(srcKey(m))) { out.copiedIn++; inElig.add(srcKey(m)); continue; }""", name='eligible copied recorded')
P.rep(r"""out.copiedAll = out.copied; out.copied = out.copiedIn; out.defect = Math.max(0, out.copiedAll - out.copiedIn);   // copied = master trades of the eligible population that were copied; a copied master trade outside the eligible population is an accounting defect, never hidden""",
      r"""out.copiedAll = out.copied; out.copied = out.copiedIn;   // copied = master trades of the eligible population that were copied
  // a copied master trade outside the eligible population is outside the selected dates by the very rule that builds that population (closed before the first date, opened at or after the cutoff,
  // outside the common window of a Compare): counted apart, never a defect. Anything else outside it is an accounting defect, never hidden.
  { let outside = 0, defect = 0; for (const [k, s0] of copiedM) { if (inElig.has(k)) continue; const ot = rosOpenT(s0);
      if ((state.from !== null && Number.isFinite(s0.closeTime) && s0.closeTime < state.from) || (state.to !== null && Number.isFinite(ot) && ot >= state.to) || (rFrom !== undefined && (ot < rFrom || ot > rTo))) outside++; else defect++; }
    out.outside = outside; out.defect = defect; }""", name='defect is only what has no reason')
P.rep(r"""In Compare the same figure is also given for the common dates only.' :""", r"""In Compare the same figure is also given for the common dates only.' + (MS.outside ? ' ' + MS.outside + ' copied master trade(s) lie outside the selected dates (closed before the first date, or opened at or after the cutoff) and are not counted.' : '') :""", name='tile tooltip')
P.save()
