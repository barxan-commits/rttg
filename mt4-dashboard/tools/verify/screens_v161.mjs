// usage: node screens_v161.mjs <index.html> <gen_dir> <out_dir> [reference_ledger.csv] [pending_counts.csv]
// 2x screenshots (light and dark) of what the follow-up changes, on a real generation read through the page's own Drive loader (a headless Chromium, NOT the claude.ai viewer):
//   1 as the page opens (no reference list loaded: pending references say "not checked"):
//       header line with the generation-age marks · Files > Data generation (Generation age) · Faders table with the new labels (New route, Result not verified because, Coverage % "unavailable" on an account whose routes have
//       no eligible master trade, Pending references "not checked") · Roster card of an observed new fader with NEW + NOT VERIFIED · By magic pairs panel · By magic caption naming a fader with open positions and no closed order (account 7010230)
//   2 with the reference list and the counts file loaded: the header chip and Files > Source coverage with the per-account table of references still absent
// The sticky title bar is made static for the pictures (it would cover the top of an element). In the Faders picture the columns that are not the subject are hidden and only the first rows are kept (the cells shown are the page's own).
import { mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, ledgerCsv, countsCsv] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: out + '/stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 2 });
const p = S.page;
await p.addStyleTag({ content: 'header.top { position: static !important; }' });
const shot = async (loc, name) => { const n = await loc.count(); if (!n) { console.log('missing', name); return; } await loc.first().scrollIntoViewIfNeeded(); await loc.first().screenshot({ path: out + '/' + name + '.png' }); console.log('saved', name); };
const theme = async (t) => { await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), t); await p.emulateMedia({ colorScheme: t }); await p.waitForTimeout(300); };
// keep only the named columns and the first n body rows of the first table of the tab
const subset = (labels, n) => p.evaluate(([labels, n]) => {
  const t = document.querySelector('#tabBody .tablewrap table'); if (!t) return -1;
  const ths = [...t.querySelectorAll('thead th')], keep = ths.map((th) => labels.some((l) => th.textContent.trim().startsWith(l)));
  ths.forEach((th, i) => { th.style.display = keep[i] ? '' : 'none'; });
  [...t.querySelectorAll('tbody tr')].forEach((tr, r) => { tr.style.display = r < n ? '' : 'none'; [...tr.children].forEach((td, i) => { td.style.display = keep[i] ? '' : 'none'; }); });
  for (const tr of t.querySelectorAll('tfoot tr')) tr.style.display = 'none';
  return keep.filter(Boolean).length;
}, [labels, n]);
const fadersView = (key, dir) => p.evaluate(([key, dir]) => { SPLIT.fm = true; SPLIT.pop = ''; state.tab = 'faders'; state.sort.faders = { key, dir }; renderTab(); }, [key, dir]);
const COLS = ['Receiver account', 'Fader (magic)', 'Source account', 'Master magic', 'Roster entry', 'New route', 'Result not verified because', 'Orders', 'Coverage %', 'Pending references'];
for (const t of ['light', 'dark']) {
  await theme(t);
  await p.evaluate(() => { state.tab = 'files'; renderTab(); window.scrollTo(0, 0); });
  await shot(p.locator('#summary'), 'header_' + t);
  await shot(p.locator('#tabBody .gen-box').first(), 'files_generation_' + t);
  // Faders: NEW rows first (New route), then the rows whose coverage reads "unavailable"
  await fadersView('lnew', 'desc'); console.log('columns kept', await subset(COLS, 8));
  await shot(p.locator('#tabBody .tablewrap').first(), 'faders_new_' + t);
  // an account whose routes have no eligible master trade: coverage reads "unavailable" (0 of 0), not 0 % and not a dash
  await p.selectOption('#fAccount', '48745072'); await p.waitForTimeout(300);
  await fadersView('n', 'desc'); console.log('columns kept', await subset([...COLS, 'Copied % of all'], 8));
  await shot(p.locator('#tabBody .tablewrap').first(), 'faders_unavailable_' + t);
  await p.selectOption('#fAccount', ''); await p.waitForTimeout(300);
  await p.evaluate(() => { delete state.sort.faders; SPLIT.fm = false; });
  await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.q = '261213511'; ROS.limit = 10; renderTab(); });
  await p.waitForTimeout(300); await shot(p.locator('#tabBody .ros-card').first(), 'roster_card_observed_new_' + t);
  await p.evaluate(() => { ROS.q = ''; renderTab(); });
  await p.evaluate(() => { mpState.account = '7013972'; mpState.view = 'pairs'; state.tab = 'magic'; renderTab(); }); await p.waitForTimeout(300);
  await shot(p.locator('#magicPairs'), 'by_magic_pairs_' + t);
  await p.evaluate(() => { mpState.account = '7010230'; mpState.view = 'pairs'; state.tab = 'magic'; renderTab(); }); await p.waitForTimeout(300);
  await shot(p.locator('#magicPairs .mpSub'), 'by_magic_open_only_fader_caption_' + t);
}
// 2. the reference list and the counts file loaded
if (ledgerCsv) await p.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; renderSummary(); }, readFileSync(ledgerCsv, 'utf8'));
if (countsCsv) await p.evaluate((t) => { PENDING = parsePending(t, 'Pending_counts_210205Z.csv'); COV = null; renderSummary(); }, readFileSync(countsCsv, 'utf8'));
for (const t of ['light', 'dark']) {
  await theme(t);
  await p.evaluate(() => { state.tab = 'files'; renderTab(); window.scrollTo(0, 0); });
  await shot(p.locator('#summary'), 'header_with_reference_list_' + t);
  await shot(p.locator('#tabBody .cov-box'), 'files_source_coverage_' + t);
  const h = p.locator('#tabBody h3:has-text("Pending historical references by account")');
  if (await h.count()) {
    await h.first().evaluate((x) => x.scrollIntoView({ block: 'start' })); await p.waitForTimeout(150);
    const box = await h.first().evaluate((x) => { let r = x.getBoundingClientRect(), top = r.top, bottom = r.bottom, left = r.left, right = r.right, n = x.nextElementSibling; for (let i = 0; i < 3 && n; i++) { const b = n.getBoundingClientRect(); bottom = Math.max(bottom, b.bottom); right = Math.max(right, b.right); n = n.nextElementSibling; if (n && n.tagName === 'H3') break; } return { x: Math.max(0, left - 8), y: Math.max(0, top - 8), width: Math.min(window.innerWidth, right - left + 16), height: Math.min(window.innerHeight - Math.max(0, top - 8), bottom - top + 16) }; });
    await p.screenshot({ path: out + '/files_pending_by_account_' + t + '.png', clip: box }); console.log('saved files_pending_by_account_' + t);
  } else console.log('missing pending table');
}
console.log('page errors:', S.errs.length, S.errs.slice(0, 3)); await S.close();
