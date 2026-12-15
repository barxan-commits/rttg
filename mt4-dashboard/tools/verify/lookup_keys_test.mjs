// usage: node lookup_keys_test.mjs <page.html> <gen_dir> <out.json>
// rosFind on the Faders tab: every two-part key (account|magic) of the 43 observed faders and of every configured fader with closes must resolve to the entry
// of its own population, also when the same key exists in the roster lists masters / copiers / history. A synthetic history entry on an observed key is added to prove the order of the lookup.
import { writeFileSync } from 'fs';
import { openStaged } from './stage_drive.mjs';
const [pagePath, gen, outFile] = process.argv.slice(2);
const S = await openStaged({ page: pagePath, gen, out: outFile + '.work', paging: { recorded: true }, log: () => {} });
const out = await S.page.evaluate(() => {
  const res = { build: typeof DASH_BUILD !== 'undefined' ? DASH_BUILD : '' };
  state.tab = 'roster'; ROS.mode = 'faders'; ROS.fpm = false; ROS.only = ''; ROS.q = ''; ROS.term = ''; ROS.flt = {}; ROS.limit = 100000; ROS.cmp = [];
  const host = document.createElement('div'); document.body.appendChild(host); renderRoster(host, CUR);
  const obs = [...ROS_CTX.observed.keys()];
  const inList = (l, k) => ROSTER[l].some((e) => rosKey(e) === k);
  const where = (k) => ['faders', 'masters', 'copiers', 'history'].filter((l) => inList(l, k));
  res.observed = obs.length;
  res.observedKeysAlsoInRosterLists = obs.map((k) => ({ k, lists: where(k) })).filter((x) => x.lists.length);
  const bad = [];
  for (const k of obs) { const e = rosFind(k); if (!e || !e._observed) bad.push(k); }
  res.observedNotResolvedToObserved = bad;
  // configured faders with closes resolve to the roster fader entry
  const cfgBad = []; let cfgN = 0;
  for (const [k] of curByAM(CUR)) { if (!inList('faders', k)) continue; cfgN++; const e = rosFind(k); if (!e || e._observed || rosKey(e) !== k) cfgBad.push(k); }
  res.configuredChecked = cfgN; res.configuredNotResolved = cfgBad;
  // synthetic: put a history entry and a master entry on an observed key; the Faders tab must still return the observed entry
  const k0 = obs[0], [a0, m0] = k0.split('|');
  const fake = { a: a0, m: m0, r: 'MASTER', t: 'TEST', n: 'synthetic history entry' };
  ROSTER.history.unshift(Object.assign({}, fake)); ROSTER.masters.unshift(Object.assign({}, fake));
  const e1 = rosFind(k0); res.syntheticKey = k0; res.syntheticResolvesToObserved = !!(e1 && e1._observed);
  // outside the Faders tab (Masters mode) the roster entry is returned, the observed map is not consulted
  const keep = ROS.mode; ROS.mode = 'masters'; const e2 = rosFind(k0); ROS.mode = keep; res.mastersModeReturnsRosterEntry = !!(e2 && !e2._observed);
  ROSTER.history.shift(); ROSTER.masters.shift();
  host.remove();
  return res;
});
writeFileSync(outFile, JSON.stringify(out, null, 1));
const fails = [];
if (out.observed < 1) fails.push('no observed fader found (nothing to test)');
if (out.observedNotResolvedToObserved.length) fails.push(out.observedNotResolvedToObserved.length + ' observed key(s) did not resolve to the observed entry');
if (out.configuredNotResolved.length) fails.push(out.configuredNotResolved.length + ' configured fader(s) did not resolve to their roster entry');
if (!out.syntheticResolvesToObserved) fails.push('a masters / history entry on an observed key won over the observed entry on the Faders tab');
if (!out.mastersModeReturnsRosterEntry) fails.push('Masters mode no longer returns the roster entry');
console.log('build', out.build, '| observed faders', out.observed, '| of them also in roster masters / history lists:', out.observedKeysAlsoInRosterLists.length, JSON.stringify(out.observedKeysAlsoInRosterLists),
  '| configured faders with closes checked', out.configuredChecked);
console.log(fails.length ? 'RESULT: FAIL - ' + fails.join('; ') : 'RESULT: PASS (every two-part key resolves to the entry of its own population on the Faders tab, also when the key exists in masters / copiers / history)');
await S.close();
process.exit(fails.length ? 1 : 0);
