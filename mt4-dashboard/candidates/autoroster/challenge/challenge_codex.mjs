// Challenge tests against Codex's UNMODIFIED consumer (read-only import from the extracted ZIP).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const Z=(process.argv[2]||process.env.AUTOROSTER_ZIP_DIR||'.').replace(/\/?$/,'/');   // the extracted reference package (untrusted data: only imported, never changed)
const {mergeHistory,streamOf,savedAt,inventoryHash,settingsHash}=await import(Z+'consumer/roster.mjs');
const {stageRoster}=await import(Z+'consumer/staged-refresh.mjs');
const fixture=JSON.parse(fs.readFileSync(Z+'producer/Sample.snapshot.json','utf8').replace(/^﻿/,''));
const clone=structuredClone;
const time=(i,m='10')=>'2026-12-16T'+m+':'+String(i).padStart(2,'0')+':00.0000000Z';
async function step(s,i,fn=()=>{}) {
  const x=clone(s);x.observed_utc=time(i);fn(x);
  for(const r of x.rows) r.settings_hash=await settingsHash(r.settings);
  x.inventory_hash=await inventoryHash(x);
  return x;
}
const res=[];
const t=async(name,fn)=>{try{const v=await fn();res.push([name,'REPRODUCED',v||''])}catch(e){res.push([name,'not reproduced',String(e.message).slice(0,160)])}};
const a=await step(fixture,1);
// C1 expert name accepted by exporter regex but rejected by the consumer
await t('C1 expert name with parentheses (allowed by exporter) rejects the whole generation',async()=>{
  const p=await step(a,2,s=>{s.rows[1].expert='Example_Fader (2)'});
  try{await mergeHistory([p],[streamOf(p)])}catch(e){return 'mergeHistory threw: '+e.message}
  throw new Error('accepted');
});
// C2 one bad stream blocks all
const other=await step(a,2,s=>{s.account='100009';s.rows.forEach(r=>{if(r.source_account==='100001')r.source_account='100009'})});
await t('C2 one invalid/missing stream freezes every other stream',async()=>{
  const bad=clone(other);bad.rows[0].flags=['bad flag!'];
  try{await mergeHistory([a,bad],[streamOf(a),streamOf(other)])}catch(e){return 'mergeHistory threw for ALL streams: '+e.message}
  throw new Error('accepted');
});
await t('C2b one enrolled stream without a snapshot yet freezes all',async()=>{
  try{await mergeHistory([a],[streamOf(a),streamOf(other)])}catch(e){return 'threw: '+e.message}
  throw new Error('accepted');
});
// C3 clock skew
function request(list,previous=null,readUTC=time(10)){
  const bytesByHash=new Map(),files=[];
  for(const item of list){const bytes=Buffer.from(JSON.stringify(item));const d=createHash('sha256').update(bytes).digest('hex');bytesByHash.set(d,bytes);files.push(d)}
  return {roster:{schema:'mt4.roster.index.v1',files},bytesByHash,expectedStreams:[streamOf(a)],readUTC,previous};
}
await t('C3 snapshot 90 s ahead of the builder clock holds the WHOLE roster',async()=>{
  const first=await stageRoster(request([a]));
  const skew=await step(a,11,s=>{s.observed_utc='2026-12-16T10:10:30.0000000Z'});
  const r=await stageRoster(request([a,skew],first.active,'2026-12-16T10:09:00.0000000Z'));
  if(r.accepted)throw new Error('accepted');return r.warning;
});
// C4 label switch
await t('C4 collector label switch (HOME to pc) for the same installation is a hard conflict',async()=>{
  const moved=await step(a,3,s=>{s.machine_id='pc'});
  try{await mergeHistory([a,moved],[streamOf(a),streamOf(moved)])}catch(e){return 'threw: '+e.message}
  throw new Error('accepted');
});
// C5 lost key: all extra_revision change -> every strategy gets a new "settings changed" version
await t('C5 lost HMAC key makes every chart look like changed settings (no rebaseline label)',async()=>{
  const b=await step(a,2,s=>{for(const r of s.rows)r.settings.extra_revision='7'.repeat(64)});
  const h=await mergeHistory([a,b],[streamOf(a)]);
  const changed=h.versions.filter(v=>v.reason==='settings changed').length;
  const total=h.versions.length;
  if(!changed)throw new Error('no changed versions');
  return `versions=${total} superseded as "settings changed"=${changed}; no field distinguishes a key rotation`;
});
// C6 single-scan absence
await t('C6 a single scan without the chart ends the version immediately (no second-scan confirmation)',async()=>{
  const e=await step(a,2,s=>{s.rows=s.rows.filter(r=>r.magic!=='200')});
  const h=await mergeHistory([a,e],[streamOf(a)]);
  const v=h.versions.find(v=>v.row.magic==='200');
  if(!v.superseded_at)throw new Error('not superseded');return `superseded_at=${v.superseded_at} reason=${v.reason}`;
});
// C7 transient duplicate ends version as absent
await t('C7 a transient duplicate magic ends the saved version as "absent or ambiguous"',async()=>{
  const d=await step(a,2,s=>{const r=s.rows.find(r=>r.magic==='200');s.rows.push({...r,chart_id:'9'.repeat(64)})});
  const back=await step(a,3);
  const h=await mergeHistory([a,d,back],[streamOf(a)]);
  const vs=h.versions.filter(v=>v.row.magic==='200');
  return `versions for magic 200: ${vs.length}; first ended as ${JSON.stringify(vs[0].reason)} at ${vs[0].superseded_at}; second starts ${vs[1].observed_from}`;
});
// C8 exceptions repeat per snapshot
await t('C8 the review list repeats the same exception once per stored snapshot',async()=>{
  const s2=await step(a,2),s3=await step(a,3),s4=await step(a,4);
  const h=await mergeHistory([a,s2,s3,s4],[streamOf(a)]);
  const n=h.exceptions.filter(x=>x.magic==='400').length;
  if(n<2)throw new Error('not repeated');return `magic 400 appears ${n} times for 4 snapshots (changes none)`;
});
for(const [n,s,d] of res) console.log(s.padEnd(15),n,'\n                 ',d);
