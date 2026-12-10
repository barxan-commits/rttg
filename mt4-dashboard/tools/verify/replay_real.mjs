// usage: node replay_real.mjs <index.html> <gen_dir> <out_dir> [shots]      
// The page reads the REAL generation (manifest 2026-12-10T19:32:03Z) through the stand-in connector that replays the 4 real listing pages exactly as returned (repeats included).
import { openStaged } from './stage_drive.mjs';
import { writeFileSync } from 'fs';
const [pagePath, gen, out, shots] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out, paging: { recorded: true }, settle: true, log: () => {}, viewport: { width: 1800, height: 1100 }, deviceScaleFactor: 2 });
const m = S.meta, p = S.page;
const panel = await p.evaluate(() => { state.tab = 'files'; renderTab(); return [...document.querySelectorAll('#tabBody .gen-box .gen-row')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); });
const o = { complete: m.complete, currentTradeFiles: m.currentTradeFiles, currentRows: m.market, manifestDeclares: m.declared, uniqueTradesWithHistory: m.trades, listing: m.listing, nameClashes: m.nameClashes, refresh: m.provenance.refresh, problems: m.problems, pageErrors: S.errs.length, filesWithoutDriveId: m.filesWithoutDriveId };
writeFileSync(out + '/replay.json', JSON.stringify({ o, panel }, null, 1));
console.log(JSON.stringify(o, null, 1)); console.log('--- Data generation panel ---'); console.log(panel.join('\n'));
if (shots) {
  await p.waitForTimeout(800);
  const box = p.locator('#tabBody .gen-box').first(); await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: out + '/panel.png' });
  for (let k = 0; k < 3; k++) { const first = await p.evaluate(() => { const th = [...document.querySelectorAll('#tabBody table thead th')]; const i = th.findIndex((h) => /Times listed/.test(h.textContent)); const tr = document.querySelector('#tabBody table tbody tr'); return tr ? tr.children[i].textContent.trim() : null; }); if (first === '2') break; await p.locator('#tabBody table thead th', { hasText: 'Times listed' }).first().click(); await p.waitForTimeout(600); }
  await p.evaluate(() => { const w = document.querySelector('#tabBody .tablewrap'); w.style.maxHeight = '420px'; w.scrollTop = 0; });
  const tw = p.locator('#tabBody .tablewrap').first(); await tw.scrollIntoViewIfNeeded(); await tw.screenshot({ path: out + '/files_repeated.png' });
}
await S.close();
