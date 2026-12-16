// What the Health tab says about the sync of a frozen generation: how many terminals are "not syncing", which ones, how many accounts are unmapped.
// usage: PLAYWRIGHT_PATH=... STAGE_PAGING=recorded node check_health.mjs <page.html> <gen dir> <out.json> [--switch-off]
import { writeFileSync } from 'fs';
import { openStaged } from '/home/user/rttg/mt4-dashboard/tools/verify/stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const OFF = process.argv.includes('--switch-off');
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 1800, height: 1000 }, initScript: OFF ? "try { localStorage.setItem('mt4dash-autoroster', 'off'); } catch (e) {}" : undefined });
const r = await S.page.evaluate(() => {
  const rows = buildHealthRows(), m = healthModel();
  return { build: DASH_BUILD, autoroster: typeof AUTOROSTER_ON !== 'undefined' ? AUTOROSTER_ON : null, notSyncing: m.summary.notSyncing, summary: m.summary,
    failing: rows.filter((x) => x.syncBad).map((x) => x.terminal + ' · ' + (x.sync || '').slice(0, 60)).sort(), unmapped: DB.sync.unmapped.map((u) => u.account + '/' + u.profile).sort(),
    header: (document.querySelector('#meta, #status, header') || {}).innerText ? (document.querySelector('#meta, #status, header').innerText.match(/\d+ not syncing/) || [''])[0] : '' };
});
console.log(JSON.stringify({ build: r.build, autoroster: r.autoroster, notSyncing: r.notSyncing, failing: r.failing, unmapped: r.unmapped.length, header: r.header }));
writeFileSync(outFile, JSON.stringify({ ...r, errors: S.errs.slice(0, 3) }, null, 1));
await S.close();
