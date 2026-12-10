async function run() {
  const out = { trades: DB.trades.length, net: +DB.trades.reduce((a, t) => a + t.net, 0).toFixed(2) };
  state.tab = 'fa';
  const A = faderAnalysis();
  const pick = (re) => [...A.pairs.values()].filter((p) => re.test(p.fk + ' >> ' + p.mk));
  const show = (p) => ({ fk: p.fk, mk: p.mk, orders: p.n, distinctParents: p.mseen.size, fader: +p.net.toFixed(2), master: +p.mnet.toFixed(2), masterSeriesSum: +p.mt.reduce((a, x) => a + x[1], 0).toFixed(2) });
  out.p7694 = pick(/48753031\|7694\|COPY\|ROLL2 LOSERS.*2604171/).map(show);
  out.p7691 = pick(/48753031\|7691\|COPY\|PREWIN HC172 PW.*2604172/).map(show);
  // every pair: pair master dollars must equal the de-duplicated master series
  let bad = 0, n = 0; for (const p of A.pairs.values()) { n++; const d = Math.abs(p.mnet - p.mt.reduce((a, x) => a + x[1], 0)); if (d > 0.005) bad++; }
  out.pairs = n; out.pairsWhereSummaryDiffersFromSeries = bad;
  // labels
  const host = document.createElement('div'); document.body.appendChild(host); FA.min = 1; FA.q = '7694 copy roll2 losers'; faPairs(host, A);
  const rows = [...host.querySelectorAll('tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' '));
  out.labelSamples = rows.filter((r) => /ROLL2 LOSERS/.test(r) && /7694/.test(r)).slice(0, 2);
  FA.q = ''; out.falseWorks = 0;
  out.exceeded = rows.filter((r) => /Exceeded the master loss/.test(r)).length;
  host.remove(); return out;
}
