async function run() {
  const out = { fixtures: {}, real: {} };
  const mk = (o) => Object.assign({ account: 'FX', magic: '111', symbol: 'EURUSD', type: 'BUY', lots: 0.1, exit: 'TP', comment: '', basket: 'B1', net: 0 }, o);
  const H = 3600000, base = Date.UTC(2026, 11, 1, 0, 0, 0);
  const keep = DB.trades, keepOpen = DB.open, keepFrom = state.from, keepTo = state.to;
  const stamp = () => { stampGeneration([]); };
  try {
    // --- 1. +10 then -30, only the first leg selected
    const legs = [mk({ ticket: '1', openTime: base, closeTime: base + 1 * H, net: 10 }), mk({ ticket: '2', openTime: base + 1000, closeTime: base + 3 * H, net: -30 })];
    DB.trades = legs.slice(); DB.open = []; stamp();
    const sel1 = legs.slice(0, 1);
    state.from = null; state.to = null;
    let b = baskets(sel1)[0];
    out.fixtures.firstLegOnly = { legsSel: b.legs, netSel: b.net, legsAll: b.legsAll, netAll: b.netAll, res: b.res, fin: b.fin, partial: b.partial, status: b.status };
    const st = basketStats(baskets(sel1)); out.fixtures.firstLegOnly.stats = { fin: st.fin, winRate: st.winRate, worst: st.worst, partial: st.partial };
    // all legs selected
    b = baskets(legs)[0]; out.fixtures.bothLegs = { legs: b.legs, net: b.net, netAll: b.netAll, status: b.status, complete: b.complete };

    // --- 2. a basket that spans midnight, period = the day after
    const mid = Date.UTC(2026, 11, 2, 0, 0, 0);
    const span = [mk({ ticket: '11', basket: 'S1', openTime: mid - 5 * H, closeTime: mid - 60000, net: 25 }), mk({ ticket: '12', basket: 'S1', openTime: mid - 4 * H, closeTime: mid + 60000, net: -70 })];
    DB.trades = span.slice(); stamp(); state.from = mid; state.to = null;
    const selDay2 = DB.trades.filter((t) => matchDims(t, false));
    b = baskets(selDay2)[0];
    out.fixtures.midnight = { selectedTickets: selDay2.map((t) => t.ticket), netSel: b.net, netAll: b.netAll, res: b.res, outside: b.outside, outsideNet: b.outsideNet, status: b.status };
    // period = the day before: only the first leg
    state.from = mid - 24 * H; state.to = mid;
    const selDay1 = DB.trades.filter((t) => matchDims(t, false));
    b = baskets(selDay1)[0];
    out.fixtures.midnightPrevDay = { selectedTickets: selDay1.map((t) => t.ticket), netSel: b.net, netAll: b.netAll, res: b.res, after: b.after, fin: b.fin, status: b.status };
    const sPrev = basketStats(baskets(selDay1)); out.fixtures.midnightPrevDay.stats = { fin: sPrev.fin, unfinished: sPrev.unfinished, winRate: sPrev.winRate };

    // --- 3. two different masters with the same local basket id
    const two = [mk({ ticket: '21', magic: '111', basket: 'SAME', openTime: base, closeTime: base + H, net: 5 }), mk({ ticket: '22', magic: '222', basket: 'SAME', openTime: base, closeTime: base + H, net: -9 }),
      mk({ ticket: '23', magic: '222', basket: 'SAME', openTime: base, closeTime: base + H, net: -1 })];
    DB.trades = two.slice(); stamp(); state.from = null; state.to = null;
    const bs = baskets(two).sort((x, y) => x.magic.localeCompare(y.magic));
    out.fixtures.sameId = bs.map((x) => ({ key: x.key, magic: x.magic, legs: x.legs, legsAll: x.legsAll, net: x.net, netAll: x.netAll }));

    // --- 4. a leg closes after the cutoff -> unfinished and left out of the win rate
    const cut = base + 2 * H;
    DB.trades = legs.slice(); stamp(); state.from = null; state.to = cut;
    const sel4 = DB.trades.filter((t) => matchDims(t, false));
    b = baskets(sel4)[0]; const s4 = basketStats(baskets(sel4));
    out.fixtures.cutoff = { selected: sel4.map((t) => t.ticket), netSel: b.net, after: b.after, afterNet: b.afterNet, resAtCutoff: b.res, netAll: b.netAll, fin: b.fin, status: b.status, finCount: s4.fin, unfinished: s4.unfinished };

    // --- 5. open sibling of the same magic/symbol/side that was already open when the basket finished
    DB.trades = legs.slice(); state.from = null; state.to = null;
    DB.open = [{ account: 'FX', ticket: '91', type: 'BUY', lots: 0.1, symbol: 'EURUSD', openTime: base + 2 * H, magic: '111', comment: '', pnl: 3 }, { account: 'FX', ticket: '92', type: 'BUY', lots: 0.1, symbol: 'EURUSD', openTime: base + 9 * H, magic: '111', comment: '', pnl: 1 }];
    stamp();
    b = baskets(legs)[0]; out.fixtures.openSibling = { openSib: b.openSib, status: b.status, complete: b.complete, netAll: b.netAll };
    DB.open = [];
  } finally { DB.trades = keep; DB.open = keepOpen; state.from = keepFrom; state.to = keepTo; stamp(); }

  // --- real feed: split at the middle close timestamp (the reviewer's reproduction)
  const actual = DB.trades.filter((t) => t.basket);
  const allB = baskets(actual); const fullMap = new Map(allB.map((x) => [x.key, x]));
  const cut = DB.trades[Math.floor(DB.trades.length / 2)].closeTime;
  const halfSel = actual.filter((t) => t.closeTime >= cut);
  const half = baskets(halfSel);
  const cutB = half.filter((x) => x.legs < fullMap.get(x.key).legs);
  out.real.trades = DB.trades.length; out.real.baskets = allB.length;
  out.real.partialAtMiddle = cutB.length;
  out.real.partialExample = cutB.slice(0, 3).map((x) => ({ key: x.key, legsSel: x.legs, legsAll: x.legsAll, netSel: +x.net.toFixed(2), netAll: +x.netAll.toFixed(2), status: x.status }));
  // the whole result of a partial basket equals its result in the full run
  out.real.wholeEqualsFull = cutB.every((x) => Math.abs(x.netAll - fullMap.get(x.key).netAll) < 0.005 && x.legsAll === fullMap.get(x.key).legsAll);
  // cash in selection adds up to the selected net
  const selNet = halfSel.reduce((a, t) => a + t.net, 0), cash = half.reduce((a, x) => a + x.net, 0);
  out.real.cashEqualsSelectedNet = Math.abs(selNet - cash) < 0.005;
  out.real.cash = +cash.toFixed(2); out.real.selNet = +selNet.toFixed(2);
  // whole-basket stats do not change with the split for baskets completely inside it
  const sAll = basketStats(allB);
  out.real.statsAll = { n: sAll.n, fin: sAll.fin, winRate: +sAll.winRate.toFixed(4), worst: +sAll.worst.toFixed(2), best: +sAll.best.toFixed(2), partial: sAll.partial, open: sAll.open };
  const sHalf = basketStats(half); out.real.statsHalf = { n: sHalf.n, fin: sHalf.fin, partial: sHalf.partial };
  // basket keys unique per account+magic: no key collisions inside the feed
  const idsByMagic = new Map(); for (const x of allB) { const k = x.account + '|' + x.id; const m = idsByMagic.get(k) || new Set(); m.add(x.magic); idsByMagic.set(k, m); }
  out.real.idsSharedAcrossMagics = [...idsByMagic.values()].filter((m) => m.size > 1).length;
  return out;
}
