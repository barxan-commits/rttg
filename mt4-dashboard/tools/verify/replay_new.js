async function run() {
  const kids = ['2057133074', '2057141218'].map((tk) => DB.trades.find((t) => t.account === '48753031' && t.ticket === tk));
  const res = (c) => { const s = srcOf(c, true); return { child: c.ticket, parent: s ? s.ticket : null, ev: linkEvOf(c) }; };
  const out = {};
  for (const [name, order] of [['forward', kids], ['reverse', kids.slice().reverse()]]) {
    PFX = null; TKD = null; LINK_EV.clear();      // clean caches
    out[name] = order.map(res).sort((a, b) => (a.child < b.child ? -1 : 1));
  }
  // every cut-ticket child of 7691: the same answer in forward and reverse order, and when read twice
  const cut = DB.trades.filter((t) => t.account === '48753031' && t.magic === '7691' && faderOf(t).master && faderOf(t).master.length < 10);
  const snap = (list) => { PFX = null; TKD = null; LINK_EV.clear(); const m = {}; for (const c of list) { const s = srcOf(c, true); m[c.ticket] = s ? s.ticket + ':' + linkEvOf(c) : 'unresolved'; } return m; };
  const f = snap(cut), r = snap(cut.slice().reverse());
  let diff = 0; for (const k of Object.keys(f)) if (f[k] !== r[k]) diff++;
  const ev = {}; for (const v of Object.values(f)) { const k = v === 'unresolved' ? v : v.split(':')[1]; ev[k] = (ev[k] || 0) + 1; }
  out.cutChildren = cut.length; out.orderDependentResults = diff; out.evidence = ev;
  return out;
}
