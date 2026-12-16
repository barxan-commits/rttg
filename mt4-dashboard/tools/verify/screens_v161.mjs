// usage: node screens_v161.mjs <index.html> <gen_dir> <out_dir> [reference_ledger.csv] [pending_counts.csv]
// 2x screenshots (light and dark) of what the follow-up changes, on a real generation read through the page's own Drive loader (a headless Chromium, NOT the claude.ai viewer):
//   header line with the generation-age mark · Files > Data generation (Generation age) · Files > Source coverage (pending references recomputed, per-account table) · Faders table (New route,
//   Result not verified because, Coverage % unavailable, Pending references not checked / counts) · Roster cards with NEW + NOT VERIFIED (an observed fader) · By magic pairs panel · By magic caption naming a fader with open positions and no closed order (account 7010230)
import { mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, ledgerCsv, countsCsv] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: out + '/stage', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 2 });
const p = S.page; const shot = async (loc, name) => { const n = await loc.count(); if (!n) { console.log('missing', name); return; } await loc.first().screenshot({ path: out + '/' + name + '.png' }); console.log('saved', name); };
const theme = async (t) => { await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), t); await p.emulateMedia({ colorScheme: t }); await p.waitForTimeout(300); };
if (ledgerCsv) await p.evaluate((t) => { LEDGER = parseLedger(t, 'reference_ledger.csv'); LC = null; COV = null; renderSummary(); }, readFileSync(ledgerCsv, 'utf8'));
if (countsCsv) await p.evaluate((t) => { PENDING = parsePending(t, 'Pending_counts_210205Z.csv'); COV = null; renderSummary(); }, readFileSync(countsCsv, 'utf8'));
for (const t of ['light', 'dark']) {
  await theme(t);
  await shot(p.locator('#summary'), 'header_' + t);
  await p.evaluate(() => { state.tab = 'files'; renderTab(); window.scrollTo(0, 0); });
  await shot(p.locator('#tabBody .gen-box').first(), 'files_generation_' + t);
  await shot(p.locator('#tabBody .cov-box'), 'files_source_coverage_' + t);
  await p.evaluate(() => { const h = [...document.querySelectorAll('#tabBody h3')].find((x) => /^Pending historical references by account/.test(x.textContent)); if (h) h.scrollIntoView(); });
  const tb = p.locator('#tabBody h3:has-text("Pending historical references by account")'); if (await tb.count()) { const box = await tb.first().evaluate((h) => { const r = []; let n = h; for (let i = 0; i < 4 && n; i++) { r.push(n.getBoundingClientRect().height); n = n.nextElementSibling; } return r; }); }
  await p.evaluate(() => { SPLIT.fm = true; SPLIT.pop = ''; state.tab = 'faders'; COLORD.faders = ['account', 'magic', 'sa', 'sm', 'pop', 'lnew', 'lunv', 'n', 'ccov', 'ccovn', 'ccovd', 'cbcov', 'cpend']; state.sort.faders = { key: 'lunv', dir: 'desc' }; renderTab(); });
  await shot(p.locator('#tabBody .tablewrap').first(), 'faders_labels_' + t);
  await p.evaluate(() => { delete COLORD.faders; delete state.sort.faders; SPLIT.fm = false; });
  await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.q = '261213511'; ROS.limit = 10; renderTab(); });
  await p.waitForTimeout(300); await shot(p.locator('#tabBody .ros-card').first(), 'roster_card_observed_new_' + t);
  await p.evaluate(() => { ROS.q = ''; renderTab(); });
  await p.evaluate(() => { mpState.account = '7013972'; mpState.view = 'pairs'; state.tab = 'magic'; renderTab(); }); await p.waitForTimeout(300);
  await shot(p.locator('#magicPairs'), 'by_magic_pairs_' + t);
  await p.evaluate(() => { mpState.account = '7010230'; mpState.view = 'pairs'; state.tab = 'magic'; renderTab(); }); await p.waitForTimeout(300);
  await shot(p.locator('#magicPairs .mpSub'), 'by_magic_open_only_fader_caption_' + t);
}
console.log('page errors:', S.errs.length, S.errs.slice(0, 3)); await S.close();
