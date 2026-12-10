async function run() {
  const base = ROSTER.faders.find((x) => x.a === '48761286' && String(x.m) === '261122206');
  const all = DB.trades.filter((t) => t.account === '48761286' && t.magic === '261122206' && faderOf(t).is);
  const arrOf = (sm) => all.filter((t) => { const s = srcOf(t); return s && String(s.magic) === sm; });
  const entry = (sm, arr) => (typeof rosRouteEntry === 'function' ? rosRouteEntry(base, { sa: '48761286', sm, arr }) : Object.assign({}, base, { src: sm, _pm: sm }));
  const snap = (label) => { const o = {}; for (const sm of ['261122162', '261122167']) { const arr = arrOf(sm); const MS = rosMissing(entry(sm, arr), arr); o[sm] = MS.copied + ' / ' + MS.cands + (MS.cands ? ' = ' + (MS.copied / MS.cands * 100).toFixed(2) + '%' : ''); } return o; };
  const out = { before: snap() };
  // a master trade of route B that nobody copied yet (synthetic, closed)
  const mB = DB.trades.find((t) => t.account === '48761286' && t.magic === '261122167');
  const last = Math.max(...DB.trades.filter((t) => t.account === '48761286' && t.magic === '261122167').map((t) => t.openTime));
  const syn = Object.assign({}, mB, { ticket: '9999999991', openTime: last + 3600000, closeTime: last + 7200000, net: -5, profit: -5 });
  DB.trades.push(syn); DB.trades.sort((a, b) => a.closeTime - b.closeTime); TKX = null; PFX = null; ROS_MT = null; FS_CACHE = null; MO_CACHE = null;
  out.afterSyntheticMasterB = snap();
  // an OPEN fader order of route B copying that master trade: it belongs to B only
  const cb = all.find((t) => { const s = srcOf(t); return s && String(s.magic) === '261122167'; });
  const op = { account: '48761286', ticket: '9999999992', type: 'BUY', lots: 0.1, symbol: cb.symbol, openTime: last + 3700000, magic: '261122206', comment: cb.comment.replace(/#DF\d+/, '#DF9999999991'), base: cb.base, pnl: 0 };
  DB.open.push(op); TKX = null; PFX = null; ROS_MT = null; FS_CACHE = null; MO_CACHE = null;
  out.afterOpenChildOfB = snap();
  return out;
}
