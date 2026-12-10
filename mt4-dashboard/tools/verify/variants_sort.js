async function run() {
  const out = {};
  // --- sort: unknown last in both directions, 0 distinct ---
  const mk = () => [{ v: NaN }, { v: 3 }, { v: 10 }, { v: 0 }, { v: undefined }];
  state.sort = {}; let rows = mk(); state.sort.t1 = { key: 'v', dir: 'asc' }; sortRows(rows, 't1', 'v', 'asc'); out.asc = rows.map((r) => (Number.isNaN(r.v) || r.v === undefined ? 'n/a' : r.v));
  rows = mk(); state.sort.t1 = { key: 'v', dir: 'desc' }; sortRows(rows, 't1', 'v', 'desc'); out.desc = rows.map((r) => (Number.isNaN(r.v) || r.v === undefined ? 'n/a' : r.v));
  // --- master variants: a +$50 zero-drawdown sample must not beat a measured ratio of 3.3 ---
  const base = DB.trades.find((t) => t.account === '48753031' && t.magic === '2604172');
  const H = 3600000, t0 = Date.UTC(2026, 11, 1), add = [];
  const clone = (o) => Object.assign({}, base, o);
  for (let i = 0; i < 60; i++) add.push(clone({ account: 'ZZ1', magic: '111', ticket: '9000' + String(i).padStart(6, '0'), comment: 'HC | TEST', base: 'HC | TEST', openTime: t0 + i * H, closeTime: t0 + i * H + 600000, net: 1, profit: 1, commission: 0, swap: 0 }));
  for (let i = 0; i < 30; i++) add.push(clone({ account: 'ZZ1', magic: 'A1', ticket: '9100' + String(i).padStart(6, '0'), comment: 'MP TEST #BIG9000' + String(i).padStart(6, '0'), base: 'MP TEST', openTime: t0 + i * H + 1000, closeTime: t0 + i * H + 700000, net: 50 / 30, profit: 50 / 30, commission: 0, swap: 0 }));
  for (let i = 0; i < 30; i++) { const nv = i === 0 ? 30 : i === 1 ? -20 : 2; add.push(clone({ account: 'ZZ1', magic: 'B1', ticket: '9200' + String(i).padStart(6, '0'), comment: 'MP TEST #BIG9000' + String(i).padStart(6, '0'), base: 'MP TEST', openTime: t0 + i * H + 1000, closeTime: t0 + i * H + 700000 + 5, net: nv, profit: nv, commission: 0, swap: 0 })); }
  DB.trades.push(...add); DB.trades.sort((a, b) => a.closeTime - b.closeTime); TKX = null; PFX = null; ROS_SRC = null; MC_CACHE = null; FS_CACHE = null; MO_CACHE = null; CB_CACHE = null; ROS_IDX = null;
  const T = DB.trades.filter((t) => t.account === 'ZZ1'); const host = document.createElement('div'); document.body.appendChild(host); renderVariants(host, T);
  const hdr = [...host.querySelectorAll('thead th')].map((x) => x.innerText.trim()); const row = [...host.querySelectorAll('tbody tr')][0];
  const cells = row ? [...row.children].map((c) => c.innerText.trim()) : [];
  const g = (name) => cells[hdr.findIndex((h) => h.startsWith(name))];
  out.variantRow = { label: g('Master variant'), bestFader: g('Best fader'), bestNetDD: g('Best net ÷ DD'), verdict: g('Verdict') };
  host.remove(); return out;
}
