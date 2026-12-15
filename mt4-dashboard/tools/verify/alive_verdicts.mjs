// usage: node alive_verdicts.mjs <page.html> <gen_dir> <out.json>
// Trading / Quiet / Silent verdict counts of the populations in the reviewer's CodeChecks/generation.json
// (whole faders with 50+ closes, observed-only faders with 50+ closes, split rows with 50+ closes), the verdict of the page and the fader-level one every route would inherit.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {} });
const out = await S.page.evaluate(() => {
  const res = { build: typeof DASH_BUILD !== 'undefined' ? DASH_BUILD : '', digest: DB.gen.digest };
  const tally = (list, f) => { const c = { Trading: 0, Quiet: 0, Silent: 0, 'No trades': 0 }; for (const x of list) c[f(x)] = (c[f(x)] || 0) + 1; return c; };
  const ver = (L) => (L ? L.word : 'No trades');
  for (const mode of ['grouped', 'split']) {
    SPLIT.fm = mode === 'split'; ROS.fpm = mode === 'split'; ROS.mode = 'faders'; ROS.only = ''; ROS.q = ''; ROS.term = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = [];
    state.tab = 'roster';
    const host = document.createElement('div'); document.body.appendChild(host); renderRoster(host, CUR);
    const rows = ROS_ROWS.filter((x) => x.n >= 50);
    const cfg = rows.filter((x) => !x.e._observed), obs = rows.filter((x) => x.e._observed);
    const own = (x) => ver(x.live), inh = (x) => ver(rosLive(x.e.a, x.e.m));
    res[mode] = { rows: rows.length, configured: cfg.length, observed: obs.length,
      page: { all: tally(rows, own), configured: tally(cfg, own), observed: tally(obs, own) },
      inheritedFromFader: { all: tally(rows, inh), configured: tally(cfg, inh), observed: tally(obs, inh) } };
    // how many rows change their verdict because of the route's own last trade
    res[mode].changed = rows.filter((x) => own(x) !== inh(x)).length;
    host.remove();
  }
  return res;
});
writeFileSync(outFile, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
await S.close();
