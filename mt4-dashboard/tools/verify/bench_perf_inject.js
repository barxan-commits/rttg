/* Injected BEFORE the page's own scripts (Playwright addInitScript) by bench_load.mjs: phase timers around the page's own functions, long-task and JS-heap sampling.
   It changes nothing the page computes: every wrapper calls the original function with the same arguments and returns its result (a promise stays a promise).
   window.__PERF = { spans: [[name, start, end, error?]], longtasks: [[start, duration]], heap: [[time, used, total]], idb: { hit, miss } } with times in ms since navigation start. */
(() => {
  const P = window.__PERF = { spans: [], longtasks: [], heap: [], idb: { hit: 0, miss: 0 }, wrapped: [] };
  const now = () => performance.now();
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.longtasks.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* not available */ }
  setInterval(() => { try { const m = performance.memory; if (m) P.heap.push([now(), m.usedJSHeapSize, m.totalJSHeapSize]); } catch (e) { /* not available */ } }, 200);
  const NAMES = ['loadFromDrive', 'loadFromFolder', 'loadSources', 'loadSourcesRun', 'parseCSV', 'ingestTrades', 'ingestSnaps', 'ingestOpen', 'ingestStatus', 'ingestSync', 'ingestHealth',
    'fixBrokerComments', 'finalizeSnaps', 'finalizeOpen', 'computeDerived', 'stampGeneration', 'genCheck', 'guardCheck', 'computeActivity', 'buildFilterOptions',
    'render', 'renderTab', 'renderCharts', 'renderKPIs', 'renderWarnings', 'renderChips', 'renderTabsNav', 'trackHistory', 'filtered', 'stats', 'linkCaches', 'driveText', 'gunzipText', 'driveListFolder', 'driveCall'];
  const wrap = (label, f) => function (...a) {
    const s = now(); const lab = typeof label === 'function' ? label(a) : label; let r;
    try { r = f.apply(this, a); } catch (e) { P.spans.push([lab, s, now(), 1]); throw e; }
    if (r && typeof r.then === 'function') return r.then((v) => { P.spans.push([lab, s, now()]); return v; }, (e) => { P.spans.push([lab, s, now(), 1]); throw e; });
    P.spans.push([lab, s, now()]); return r;
  };
  window.__perfHook = () => {
    for (const n of NAMES) {
      let f; try { f = window[n]; } catch (e) { continue; }
      if (typeof f !== 'function' || f.__w) continue;
      const w = wrap(n === 'driveCall' ? (a) => 'driveCall:' + (a && a[0]) : n, f); w.__w = 1;
      try { window[n] = w; P.wrapped.push(n); } catch (e) { /* read-only */ }
    }
    try {   // IndexedDB cache hits and misses of the per-file text cache (the page's own `idb` object)
      if (typeof idb !== 'undefined' && idb && !idb.get.__w) { const g = idb.get.bind(idb); idb.get = async (k) => { const v = await g(k); if (v) P.idb.hit++; else P.idb.miss++; return v; }; idb.get.__w = 1; }
    } catch (e) { /* not defined yet */ }
  };
})();
