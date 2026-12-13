// usage: node e_screens.mjs <index.html> <gen_dir> <out_dir> <ticket_layers.csv> <P411_confirmed_312.csv>
// 2x screenshots of the new panels of candidate e on a real generation: Files -> Data generation (served-file row), Source coverage (without and with ledger / staged evidence), Load timings, a roster card with the coverage marker.
import { mkdirSync, readFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, out, ledgerPath, stagedPath] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const S = await openStaged({ page: pagePath, gen, out: out + '/work', paging: { recorded: true }, log: () => {}, viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 2 });
const p = S.page;
const shot = async (sel, name, pad = 8) => { const el = await p.$(sel); if (!el) { console.log('missing', sel); return; } await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: out + '/' + name + '.png' }); console.log('saved', name + '.png'); };
await p.evaluate(() => { state.tab = 'files'; renderTab(); });
await p.click('text=Check the served file'); await p.waitForFunction(() => /dashboard file SHA-256|could not be confirmed/.test(document.querySelector('.gen-box').textContent), null, { timeout: 20000 }).catch(() => {});
await shot('#tabBody .gen-box:not(.cov-box)', '1_data_generation');
await shot('#tabBody .cov-box', '2_coverage_no_ledger');
await p.evaluate((t) => { LEDGER = parseLedger(t, 'ticket_layers.csv'); LC = null; COV = null; renderSummary(); renderTab(); }, readFileSync(ledgerPath, 'utf8'));
await p.evaluate((t) => { Object.assign(STAGED, stagedCheck(t, 'P411_confirmed_312.csv'), { want: false, rev: STAGED.rev + 1 }); COV = null; LC = null; renderTab(); }, readFileSync(stagedPath, 'utf8'));
await p.evaluate(() => { covUnassigned(); renderTab(); });
await shot('#tabBody .cov-box', '3_coverage_ledger_and_staged_evidence');
await p.evaluate(() => { document.querySelector('.perf-box').open = true; PERF_OPEN = true; });
await shot('#tabBody .perf-box', '4_load_timings');
await p.evaluate(() => { const rows = document.querySelectorAll('#tabBody h3'); });
const gap = await p.$('#tabBody h3');
if (gap) { await gap.scrollIntoViewIfNeeded(); await p.screenshot({ path: out + '/5_accounts_with_a_gap.png', clip: undefined, fullPage: false }); console.log('saved 5_accounts_with_a_gap.png'); }
await p.evaluate(() => { state.tab = 'roster'; ROS.mode = 'faders'; ROS.only = 'covbad'; ROS.limit = 6; renderTab(); });
await shot('#tabBody .ros-card', '6_roster_card_marked_incomplete');
await p.evaluate(() => { window.scrollTo(0, 0); });
await p.screenshot({ path: out + '/7_header_with_coverage.png', clip: { x: 0, y: 0, width: 1500, height: 140 } }); console.log('saved 7_header_with_coverage.png');
await S.close();
