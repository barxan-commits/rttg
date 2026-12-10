async function run() {
  const out = {};
  const t0 = performance.now();
  const A = await runAudit();
  out.ms = Math.round(performance.now() - t0);
  out.steps = A.steps.map((s) => [s.id, s.status, s.findings.filter((f) => f.level === 'fail').length, s.findings.filter((f) => f.level === 'warn').length, s.findings.length]);
  const rc = A.steps.find((s) => s.id === 'recon');
  out.recon = rc.findings.map((f) => f.level + ': ' + f.msg.slice(0, 260));
  // cached audit and the same-count correction
  AUDIT = A; const k1 = A.key;
  const t = DB.trades[100]; const old = t.net; t.net = Math.round((old + 1) * 100) / 100; stampGeneration([]);
  out.staleAfterSameCountCorrection = AUDIT.key !== AUDIT_KEY();
  const A2 = await runAudit();
  out.feedLineBefore = rc.findings[0].msg.slice(0, 120); out.feedLineAfter = A2.steps.find((s) => s.id === 'recon').findings[0].msg.slice(0, 120);
  out.keysDiffer = A.key !== A2.key;
  t.net = old; stampGeneration([]);
  // a broken bucket must be caught: drop one order from the ledger path by making a copy of a fader order unreadable
  return out;
}
