#!/usr/bin/env python3
"""Patch 17 for candidate f: By magic · master and fader pairs (the reviewer's magic-pairs.patch, ported by function onto candidate f).

Source: 02_Magic_Split/magic-pairs.patch of the follow-up pack (written against candidate e 6ea91466...; applied there it gives 7fe1eea5...). It does not apply to candidate f by line,
so each hunk is re-applied by exact text with the same helper as p10...p16 (every edit must match exactly once). The reviewer's code is kept character for character in
patches/magic_pairs/reviewer.css and reviewer.block.js (extracted from the patch, checked by tools/verify/magic_pairs_port_check.py against the patched candidate e).
Only what is listed under "deltas" below differs from it, and each delta is small:
  * routes with open positions only and configured masters never copied have no closed order, so they are no rows of the pairs table: one line says how many there are (open-only cases are not silent)
  * current floating P/L of a route / of a magic from the open snapshot (candidate f attribution: stale and unknown snapshots are blank) next to the closed results, in the detail and in
    trailing CSV columns. A route has no floating drawdown of its own (the collector records floating P/L per account): none is inferred
  * the tie convention of every closed drawdown (close time, then ticket; orders closed in the same second are not added together) is written next to the ranking
The CSV columns of the two new exports keep the reviewer's names and order; the additions come last. The label of the build is set by a later patch.
"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pe import Patch

P = Patch(sys.argv[1])
CSS = open(os.path.join(HERE, 'magic_pairs', 'reviewer.css'), encoding='utf-8', newline='').read()
BLOCK = open(os.path.join(HERE, 'magic_pairs', 'reviewer.block.js'), encoding='utf-8', newline='').read()

# ---- the reviewer's hunks, by function -------------------------------------------------------------------------------------------------------------------------------------------------
P.rep(".term-head:hover { color: var(--accent); }\n</style>", ".term-head:hover { color: var(--accent); }\n" + CSS + "\n</style>", name='css (reviewer hunk 1)')
P.rep("    const th = el('th', { class: c.num ? 'num' : '', title: (c.title ? c.title + '\\n' : '') + 'Drag the header sideways to move this column' }, c.label);\n    if (st.key === c.key)",
      "    const th = el('th', { class: c.num ? 'num' : '', title: (c.title ? c.title + '\\n' : '') + 'Drag the header sideways to move this column' }, c.label);\n    if (opts.magicLabels) mpLegacyLabel(th,c);\n    if (st.key === c.key)",
      name='legacy column captions (reviewer hunk 3)')
P.rep("function renderTab() {\n", BLOCK + "\nfunction renderTab() {\n", name='pairs panel code (reviewer hunk 4)')
P.rep("    // the same magic number can run on several accounts (e.g. one fader on two terminals): \"Split by account\" shows one row per account\n    const split = SPLIT.magic;",
      "    // the same magic number can run on several accounts (e.g. one fader on two terminals): \"Split by account\" shows one row per account\n    renderMagicPairs(host, T);\n    const split = SPLIT.magic;",
      name='panel call in By magic (reviewer hunk 5)')
P.rep("    let prevMagic = null, shade = 0;\n    table(host, cols, rows, { tabId: split ? 'magicSplit' : id, defKey: 'net',",
      "    for (let j=0; j<cols.length; j++) {\n      const c=cols[j];\n      if(c.key==='mratio') cols[j]={...c,f:v=>Number.isFinite(v)?(v*100).toFixed(2)+'%':'—'};\n"
      "      if(c.key==='masterStatus') cols[j]={...c,render:(td,v,r)=>{td.textContent=v==='all masters found'?(r.masterN>0?'Parent references resolved':'No matched base parent'):(v||'');}};\n    }\n"
      "    let prevMagic = null, shade = 0;\n    table(host, cols, rows, { tabId: split ? 'magicSplit' : id, magicLabels: true, defKey: 'net',",
      name='legacy table captions and number format (reviewer hunk 6)')

# proof mode (tools/verify/magic_pairs_port_check.py): on candidate e only the reviewer's hunks plus the reviewer's label must give the reviewer's file 7fe1eea5...
if os.environ.get('P17_CORE_ONLY'):
    P.rep("const DASH_BUILD = 'v159-e (2026-12-13)';", "const DASH_BUILD = 'v159-e · Magic pairs · private staging (2026-12-13)';", name='label (reviewer hunk 2, proof mode only)')
    P.save()
    sys.exit(0)

# ---- deltas ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------
# 1. open-only routes and never-copied configured masters: counted, not hidden
P.rep("  const groups=groupBy(picked,mpKey),keys=new Set(),routes=[],whole=[],used=new Map(),sources=new Map();\n",
      "  const groups=groupBy(picked,mpKey),keys=new Set(),routes=[],whole=[],used=new Map(),sources=new Map(),noClosed={openOnly:0,never:0};\n", name='delta: counters')
P.rep("      if(!o.arr.length)continue;\n      const e=rosRouteEntry(entry,o)",
      "      if(!o.arr.length){if(o.openOnly)noClosed.openOnly++;else if(o.configured)noClosed.never++;continue;}\n      const e=rosRouteEntry(entry,o)", name='delta: count routes without a closed order')
P.rep("  return {a,net,masters,faders,other,consistent,whole,routes,picked,currencies:",
      "  return {a,net,masters,faders,other,consistent,whole,routes,picked,noClosed,currencies:", name='delta: return the counters')
P.rep("' · Open profit and floating drawdown excluded. Timeframes come from saved settings.');",
      "' · Open profit and floating drawdown are not in these closed results. Timeframes come from saved settings.'+(data.noClosed.openOnly||data.noClosed.never?' · No closed order, so not listed: '+[data.noClosed.openOnly?mpN(data.noClosed.openOnly)+' route(s) with open positions only':'',data.noClosed.never?mpN(data.noClosed.never)+' configured master(s) never copied':''].filter(Boolean).join(', ')+'.':''));",
      name='delta: caption names the routes without a closed order')

# 2. current floating P/L next to the closed results (never a floating drawdown of a route)
P.rep("const mpID=(a,m)=>rosterIndex()?.byAM.get(a+'|'+m);\n",
      "const mpID=(a,m)=>rosterIndex()?.byAM.get(a+'|'+m);\n"
      "// current floating P/L of ONE route (a route entry) or of a whole magic ({a,m}) from the open snapshot of its account: blank when the snapshot is stale or unknown (candidate f rule)\n"
      "function mpOpen(e){const O=rosOpenOf(e);return {O,n:O.shown?O.n:null,pnl:O.shown&&O.n?O.pnl:null,state:O.snap.state+(O.snap.state==='stale'||O.snap.state==='behind'?' ('+(O.snap.ageH>=48?Math.round(O.snap.ageH/24)+' d':O.snap.ageH.toFixed(1)+' h')+')':''),noPnl:O.noPnl};}\n"
      "const mpOpenText=z=>z.n===null?'not shown · snapshot '+z.state:z.n?mpN(z.n)+' open · '+mpCash(z.pnl)+(z.noPnl?' *':''):'none open';\n",
      name='delta: floating helper')
P.rep("  b('Closed on this route',mpN(x.fs.n));b('All orders net',mpCash(x.fs.net));b('Matched firsts net',mpCash(x.firstNet));b('Other orders net',mpCash(x.fs.net-r.fnet));b('Closed drawdown',money(x.fs.dd));b('Without best day',mpCash(x.fs.ex),signCls(x.fs.ex));\n",
      "  b('Closed on this route',mpN(x.fs.n));b('All orders net',mpCash(x.fs.net));b('Matched firsts net',mpCash(x.firstNet));b('Other orders net',mpCash(x.fs.net-r.fnet));b('Closed drawdown',money(x.fs.dd));b('Without best day',mpCash(x.fs.ex),signCls(x.fs.ex));\n"
      "  const op=mpOpen(x.entry);b('Open now (this route)',mpOpenText(op));\n",
      name='delta: detail shows the route floating P/L')
P.rep("    c('Average win / loss size',mpRatio(z.payoff));c('Closed drawdown',money(z.dd));\n",
      "    c('Average win / loss size',mpRatio(z.payoff));c('Closed drawdown',money(z.dd));const op=mpOpen({a:x.a,m:x.m});c('Open now (this magic)',mpOpenText(op));\n",
      name='delta: detail shows the magic floating P/L')
P.rep("    line(t,'All amounts include costs. Removing a day or grouping by size describes the recorded trades only. Unfinished baskets and open positions can still change the outcome.');\n",
      "    line(t,'All amounts include costs. Removing a day or grouping by size describes the recorded trades only. Unfinished baskets and open positions can still change the outcome. Closed drawdown, floating P/L now and the account\\'s floating drawdown are three different things: the collector records floating P/L per account only, so no floating drawdown is shown for a magic.');\n",
      name='delta: detail names the three measures')
P.rep("  const ms=rosMissing(x.entry,x.fs.ts);\n",
      "  line(t,'Open now is the current floating P/L of the open positions attributed to this route by the master ticket in their own comment (snapshot '+op.state+'). A route has no floating drawdown of its own: none is inferred from closed results or from the account snapshot.');\n  const ms=rosMissing(x.entry,x.fs.ts);\n",
      name='delta: pair detail names the three measures')

# 3. the two new CSVs: reviewer's columns first and unchanged, then the open snapshot columns
P.rep("'Last close date':z.last};\n    return {...basic,Symbols:x.fs.syms,",
      "'Last close date':z.last,...mpOpenCols(mpOpen({a:x.a,m:x.m}),'magic')};\n    return {...basic,Symbols:x.fs.syms,", name='delta: strategies CSV trailing columns')
P.rep("'Route net outside firsts':x.fs.net-r.fnet};\n  });",
      "'Route net outside firsts':x.fs.net-r.fnet,...mpOpenCols(mpOpen(x.entry),'route')};\n  });", name='delta: pairs CSV trailing columns')
P.rep("function mpExport(data,list,pairMode){\n",
      "function mpOpenCols(z,what){return {['Open positions (now, '+what+')']:z.n,['Current floating P/L ('+what+', open snapshot)']:z.pnl,['Open snapshot (account)']:z.state};}\nfunction mpExport(data,list,pairMode){\n",
      name='delta: CSV column helper')

# 4. the tie convention next to the ranking
P.rep("'DD measures the largest decline in cumulative closed profit. A dash means the ratio or result is unavailable. Removing the best closing day is a sensitivity check.');",
      "'DD measures the largest decline in cumulative closed profit, orders taken by close time and then by ticket (orders closed in the same second are not added together). A dash means the ratio or result is unavailable. Removing the best closing day is a sensitivity check.');",
      name='delta: tie convention in the strategies caption')
P.rep("Loss recovered compares cash only when the matched master lost. Unmatched counts selected master closes with no matched first copy here. Shared master totals repeat.'",
      "Loss recovered compares cash only when the matched master lost. Unmatched counts selected master closes with no matched first copy here. Shared master totals repeat. Closed drawdown in the detail follows the same order: close time, then ticket.'",
      name='delta: tie convention in the pairs caption')
P.save()
