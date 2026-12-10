async function run() {
  const want = [['48761286', '261122206', '48761286', '261122162'], ['48761286', '261122206', '48761286', '261122167'], ['48754085', '7713', '48754085', '260419822'], ['48763182', '261129842', '48763186', '261122304'], ['48763182', '261129842', '48763186', '261122305'], ['48753031', '7691', '48753031', '2604172'], ['48753031', '7694', '48753031', '2604171']];
  const r2 = (v) => (Number.isFinite(v) ? +v.toFixed(2) : v);
  const out = [];
  for (const [a, m, sa, sm] of want) {
    const e = ROSTER.faders.find((x) => x.a === a && String(x.m) === m) || { a, m, k: [] };
    const all = DB.trades.filter((t) => t.account === a && t.magic === m);
    const arr = all.filter((t) => { if (!faderOf(t).is) return false; const s = srcOf(t); return !!s && String(s.magic) === sm && s.account === sa; });
    const R = rosPairs(e, arr), C = R.cap, net = arr.reduce((x, t) => x + t.net, 0);
    out.push({ route: [a, m, sa, sm].join('|'), children: arr.length, parents: C.tickets, first: r2(C.fnet), master: r2(C.mnet), capture: C.capture === undefined || Number.isNaN(C.capture) ? C.note : r2(C.capture * 100), rep: [C.repN, r2(C.repNet)], pw: [C.pwN, r2(C.pwNet)], ex: [C.xn, r2(C.xnet)], pwOnly: [C.pwOnlyParents, r2(C.pwOnlyNet)], await: [C.awaitN, r2(C.awaitNet)], unm: [C.unresolvedN, r2(C.unresolvedNet)], total: r2(C.total), netOfArr: r2(net), reconciles: Math.abs(C.total - net) < 0.005 });
  }
  // unresolved children of 7691
  const all7691 = DB.trades.filter((t) => t.account === '48753031' && t.magic === '7691' && faderOf(t).is);
  const un = all7691.filter((t) => !srcOf(t)); out.push({ unresolved7691: un.length, net: r2(un.reduce((x, t) => x + t.net, 0)) });
  return out;
}
