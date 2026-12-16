// usage: node smoke_staged.mjs <index.html> <gen_dir> <out.json>        exit code 1 on any page error / empty tab
// smoke_tabs.mjs for a WHOLE generation: the page reads it through its own Drive loader (stage_drive.mjs), then every tab and every Roster mode is rendered; a page error or an empty tab is a problem.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {}, viewport: { width: 2000, height: 1000 } });
const p = S.page, errs = S.errs; const res = {};
const tabs = await p.$$eval('#tabs button', (bs) => bs.map((x) => x.textContent));
for (const t of tabs) {
  const before = errs.length; const t0 = Date.now();
  await p.click('#tabs button:text-is("' + t + '")'); await p.waitForTimeout(400);
  res[t] = { chars: await p.$eval('#tabBody', (e) => e.innerText.length), ms: Date.now() - t0, errors: errs.slice(before) };
}
await p.click('#tabs button:text-is("Roster")');
for (const mode of ['families', 'masters', 'faders', 'copiers', 'history', 'missing']) for (const fpm of [false, true]) {
  const before = errs.length; const t0 = Date.now();
  await p.evaluate(([m, f]) => { ROS.mode = m; ROS.fpm = f; ROS.limit = 48; renderTab(); }, [mode, fpm]); await p.waitForTimeout(500);
  res['Roster/' + mode + (fpm ? ' (routes)' : '')] = { chars: await p.$eval('#tabBody', (e) => e.innerText.length), ms: Date.now() - t0, errors: errs.slice(before) };
}
let bad = 0; for (const [k, v] of Object.entries(res)) { const flag = v.errors.length ? 'ERR' : v.chars < 20 ? 'EMPTY?' : 'ok'; if (flag !== 'ok') bad++; console.log(flag.padEnd(7), k.padEnd(28), String(v.chars).padStart(8), v.ms + 'ms', v.errors.slice(0, 2).join(' | ').slice(0, 160)); }
console.log('tabs:', Object.keys(res).length, 'problems:', bad, 'page errors total:', errs.length);
writeFileSync(outFile, JSON.stringify(res, null, 1)); await S.close(); process.exit(bad || errs.length ? 1 : 0);
