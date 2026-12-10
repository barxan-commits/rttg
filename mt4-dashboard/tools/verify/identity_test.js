async function run() {
  const out = {};
  // synthetic: the same magics also trade on a second account (as 119 magics do in the fleet)
  { const src = DB.trades.filter((t) => t.account === '48753031').slice(0, 400); const clones = src.map((t, i) => Object.assign({}, t, { account: 'ZZ9', ticket: 'Z' + t.ticket, net: t.net + 1 })); DB.trades = DB.trades.concat(clones).sort((a, b) => a.closeTime - b.closeTime); DB.accounts.set('ZZ9', { account: 'ZZ9', terminal: 'Tz', machine: 'm', campaign: '(none)', server: '', currency: 'USD', lastSeen: 0 }); stampGeneration([]); computeActivity && computeActivity(); buildFilterOptions(); render(); out.cloned = clones.length; }
  const T = DB.trades;
  const byMagicAccs = new Map(); for (const t of T) { let s = byMagicAccs.get(t.magic); if (!s) byMagicAccs.set(t.magic, s = new Set()); s.add(t.account); }
  const multi = [...byMagicAccs].filter(([m, s]) => s.size > 1).map(([m]) => m);
  out.magicsOnSeveralAccounts = multi.length; out.exampleMagics = multi.slice(0, 5);
  const text = () => document.querySelector('#tabBody').innerText;
  const rowsOf = (tabId) => document.querySelectorAll('#tabBody table tbody tr').length;
  state.tab = 'magic'; SPLIT.magic = true; renderTab();
  out.byMagicSplitRows = rowsOf(); out.byMagicSplitHasAggregateLabel = /fleet aggregate/.test(text());
  SPLIT.magic = false; renderTab();
  out.byMagicAggRows = rowsOf(); out.byMagicAggHasAggregateLabel = /fleet aggregate/.test(text());
  SPLIT.magic = true;
  for (const tab of ['magiccomment', 'firsttrade']) {
    state.tab = tab; SPLIT.magic = true; renderTab(); const a = rowsOf();
    SPLIT.magic = false; renderTab(); const b = rowsOf(); SPLIT.magic = true;
    out[tab] = { splitRows: a, aggRows: b };
  }
  // compare: a unit with missing values shows the sample counts
  state.tab = 'compare'; state.cmp.unit = 'r'; state.cmp.dim = 'magic'; state.cmp.items = []; renderTab();
  out.compareR = text().split('\n').filter((l) => /Unit:|Trades with R|Sample of the chart|balance %/.test(l)).slice(0, 8);
  state.cmp.unit = 'money'; renderTab();
  out.compareMoney = text().split('\n').filter((l) => /Unit:/.test(l)).slice(0, 2);
  // roster extras on an aggregate of two accounts whose roster entries differ
  if (multi.length) { const m = multi[0]; const accs = byMagicAccs.get(m); out.rosterAgg = rosterExtraAgg(m, accs); out.rosterEach = [...accs].map((a) => [a, rosterExtra(m, a).role, rosterExtra(m, a).strategy]); }
  return out;
}
