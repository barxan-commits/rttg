async function run() {
  const out = {};
  for (const [label, tm] of [['21:11', '21:11:00'], ['23:41', '23:41:00']]) {
    $('#fFrom').value = ''; $('#fTo').value = '2026-12-09'; $('#fToTime').value = tm; dateInput();
    const T = CUR;   // the filtered trades the surfaces use
    const byAM = groupBy(T, (t) => t.account + '|' + t.magic);
    const base = ROSTER.faders.find((x) => x.a === '48763182' && String(x.m) === '261129842');
    const routes = rosRoutes(Object.assign({}, base, { src: '' }), byAM);
    const rr = {};
    for (const o of routes) {
      const er = rosRouteEntry(base, o); const R = rosPairs(er, o.arr, true), C = R.cap;
      if (o.sm !== '261122304' && !o.unassigned) continue;
      const ch = R.ledger.find((x) => x.t.ticket === '2057907948');
      rr[er._rk] = { orders: o.arr.length, parents: C.tickets, first: +C.fnet.toFixed(2), master: +C.mnet.toFixed(2), await: [C.awaitN, +C.awaitNet.toFixed(2), C.awaitParents], total: +C.total.toFixed(2), child2057907948: ch ? ch.b : 'not in this route', sibling2057907953_in_842: !!R.ledger.find((x) => x.t.ticket === '2057907953') };
    }
    // the sibling fader 261129841 owns child 2057907953
    const sib = DB.trades.find((t) => t.account === '48763182' && t.ticket === '2057907953');
    out[label] = { to: state.to, cutoff: fmtTimeS(state.to - 1000), routes: rr, siblingMagic: sib && sib.magic };
  }
  return out;
}
