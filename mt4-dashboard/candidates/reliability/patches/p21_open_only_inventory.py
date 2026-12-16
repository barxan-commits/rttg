#!/usr/bin/env python3
"""Patch 21 for candidate f: faders that have open positions and no closed order in the selection are counted apart and classified.

They are not in the closed-order population (the Faders / Feed table lists faders by closed orders), so their positions were only named in one information line. Only faders with at least one open position that
passes the selection (account, campaign, magic, symbol, side) are listed: under a filter that removes all their positions they are not counted as open-only faders. The line now says how many positions they
hold, how fresh the account snapshot behind each is (current / behind / stale / unknown, the same rule as everywhere), the floating P/L of the positions that are shown, how many shown positions have no
P/L value (unavailable, never zero), and where they appear: Roster -> Faders (cards, workbook rows with Orders = 0), not in the Feed -> Faders table or its CSV."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep(r"""    const openOnlyF = []; for (const [k, b] of OI) if (!expected.has(k) && (cfg.has(k) || b.all.some((o) => faderOf(o).is))) openOnlyF.push(k + ' (' + b.all.length + ')');""",
      r"""    const openOnlyF = [], oo = { n: 0, shown: 0, pnl: 0, noPnl: 0, st: { current: 0, behind: 0, stale: 0, unknown: 0 } };
    for (const [k, b] of OI) if (!expected.has(k) && (cfg.has(k) || b.all.some((o) => faderOf(o).is))) {
      const pos = b.all.filter(openPass); if (!pos.length) continue; openOnlyF.push(k + ' (' + pos.length + ')');
      for (const o of pos) { const sn = rosOpenSnap(o.account).state; oo.n++; oo.st[sn]++; if (sn === 'current' || sn === 'behind') { if (Number.isFinite(o.pnl)) { oo.shown++; oo.pnl += o.pnl; } else oo.noPnl++; } } }""", name='open-only classification')
P.rep(r"""openOnlyF.length + ' (listed on the Roster, not in the closed-order population): ' + openOnlyF.slice(0, 8).join(', ')); }""",
      r"""openOnlyF.length + ' (listed on the Roster, not in the closed-order population): ' + openOnlyF.slice(0, 8).join(', ') + ' · ' + covN(oo.n) + ' open position(s): snapshot current ' + oo.st.current + ', behind ' + oo.st.behind + ', stale ' + oo.st.stale + ', unknown ' + oo.st.unknown + ' · floating P/L of the ' + covN(oo.shown) + ' shown with a value: ' + money(oo.pnl) + (oo.noPnl ? ' · ' + oo.noPnl + ' shown position(s) have no P/L value (unavailable, not zero)' : '') + ' · stale and unknown positions are counted, their P/L is not shown · they appear in Roster > Faders (cards, and workbook rows with Orders = 0), not in the Feed > Faders table or its CSV, which list faders by closed orders in the selection'); }""", name='open-only line')
P.save()
