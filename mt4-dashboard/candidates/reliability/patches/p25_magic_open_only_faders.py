#!/usr/bin/env python3
"""Patch 25 for candidate f (v161-f): By magic does not stay silent about faders that have no closed order at all.

The pairs table lists closed results, so a fader without a closed order in the selection has no row. p17 already counted the ROUTES of a fader that have no closed order (open positions only, configured
master never copied). A fader with no closed order at all (for example the two open-only faders of the 15 Dec generation, 34 open positions in stale snapshots, or a configured fader that has not traded)
was named nowhere in By magic. The caption now counts them apart, by account: faders with open positions only, and configured faders with no trade in this selection. Nothing is added to a total and
nothing is invented: they are not rows, they are a statement that they exist and where they are (Roster -> Faders)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pe import Patch

P = Patch(sys.argv[1])
P.rep("sources=new Map(),noClosed={openOnly:0,never:0};\n",
      "sources=new Map(),noClosed={openOnly:0,never:0,faderOpen:0,faderIdle:0};\n", name='counters for faders without any closed order')
P.rep("  // Source cash is shown only when selected by the same filters. Matched parents come\n",
      "  // Faders of this account with no closed order at all in this selection: counted, not hidden (open positions only / nothing traded). They are no rows of this table.\n"
      "  { const seen=new Set([...groups.values()].map(ts=>String(ts[0].magic))),OIX=rosOpenIndex();\n"
      "    for(const m of booked.keys()){if(seen.has(m))continue;const b=OIX.get(a+'|'+m);if(b&&b.all.some(openPass))noClosed.faderOpen++;else noClosed.faderIdle++;}\n"
      "    for(const [k,b] of OIX){const i=k.indexOf('|');if(k.slice(0,i)!==a)continue;const m=k.slice(i+1);if(seen.has(m)||booked.has(m))continue;if(b.all.some(o=>faderOf(o).is)&&b.all.some(openPass))noClosed.faderOpen++;} }\n"
      "  // Source cash is shown only when selected by the same filters. Matched parents come\n", name='count the faders without any closed order')
P.rep("(data.noClosed.openOnly||data.noClosed.never?' · No closed order, so not listed: '+[data.noClosed.openOnly?mpN(data.noClosed.openOnly)+' route(s) with open positions only':'',data.noClosed.never?mpN(data.noClosed.never)+' configured master(s) never copied':''].filter(Boolean).join(', ')+'.':'')",
      "(data.noClosed.openOnly||data.noClosed.never||data.noClosed.faderOpen||data.noClosed.faderIdle?' · No closed order, so not listed: '+[data.noClosed.openOnly?mpN(data.noClosed.openOnly)+' route(s) with open positions only':'',data.noClosed.never?mpN(data.noClosed.never)+' configured master(s) never copied':'',data.noClosed.faderOpen?mpN(data.noClosed.faderOpen)+' fader(s) with open positions only (see Roster)':'',data.noClosed.faderIdle?mpN(data.noClosed.faderIdle)+' configured fader(s) with no trade in this selection':''].filter(Boolean).join(', ')+'.':'')",
      name='caption names the faders without any closed order')
P.save()
