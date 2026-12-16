/* Offline adversarial verification of v162-a. Run with node audit.cjs on Windows.
   Executes only functions under test from the exact pinned offline candidate via JS,
   uses stand-ins for Drive/folder, browser controls, unrelated accounting and rendering.
   No network, original files or operational systems are written. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const base=path.resolve(process.argv[2]);
const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
const sha=crypto.createHash('sha256').update(html).digest('hex');
if(sha!=='9ca077879aae14fa447a548935843646df4b454efd060c30af6e072b31afefbb') throw Error('unexpected candidate, review line numbers');
const lines=html.split(/\r?\n/), take=(s,e)=>lines.slice(s-1,e).join('\n');
const sample=JSON.parse(fs.readFileSync(path.join(base,'engine/fixtures/Sample.snapshot.json'),'utf8'));
const R=require(path.join(base,'engine/roster_engine.js'));
const {machine_id,terminal,server,account}=sample, owner={machine_id,terminal,server,account}, stream=R.streamOf(owner);
const master=(magic='101')=>({...sample.rows[0], magic,flags:[]});
const fade=(m='101',s='1.0',extras={})=>({...sample.rows[2], source_magics:[m],settings:{InpLotMultiplier:s,InpMasterMagicNumber:m,...extras}});
const recv=(acct='100002',magic='200')=>({...sample.rows[3],source_account:acct,source_magics:[magic]});
const blind=(kind='chart_unparsed')=>({...sample.rows[4],role:'unknown',magic:'',flags:[kind]});
const stamp=n=>new Date(Date.UTC(2026,11,16,9,n,0)).toISOString().replace('000Z','0000000Z');
function snap(minute,...rows) {
 const s={...sample,observed_utc:stamp(minute),rows:rows.map(r=>({...r,settings_hash:R.settingsHash(r.settings)}))};
 s.inventory_hash=R.inventoryHash(s);R.verifySnapshot(s);return s;
}
function payload(ss, opts={}) {
 const bytesByHash=new Map(), files=ss.map(s=>{const b=new TextEncoder().encode(JSON.stringify(s)), sha256=R.sha256(b); bytesByHash.set(sha256,b);return {...owner, sha256,observed_utc:s.observed_utc};});
 const roster={schema:R.INDEX,generatedUtc:stamp(100),enrolled:[owner],files,receipts:[]};
 return {roster,bytesByHash,readUtc:stamp(100),...opts};
}
const hist=(...ss)=>R.stage(payload(ss)).state.history;
const states=h=>h.versions.map(v=>v.presence);
const rc=(s,minute=50)=>({...owner,schema:R.RECEIPT,scan_utc:stamp(minute),status:'unchanged',inventory_hash:s.inventory_hash});
const reports=[];
function check(id,expect,actual,note='') {reports.push({id,verdict:JSON.stringify(actual)===JSON.stringify(expect)?'PASS':'FAIL',expect,actual,note});}
const a=snap(0,fade()),b=snap(5),c=snap(10,fade('102')),d=snap(15,fade('102','2.0'));
check('control-two-absent',['detached','present'],states(hist(a,b,snap(10,master()))));
check('control-source-change',['superseded','present'],states(hist(a,c)));
check('blind-confirmed-absence',['detach_pending'],states(hist(a,b,snap(10,blind()))),'Last observation cannot prove absence.');
check('partial-confirmed-absence',['detach_pending'],states(hist(a,b,snap(10,blind('partial_evidence')))));
check('flagged-reappearance-confirmed-absence',['detach_pending'],states(hist(a,b,snap(10,{...fade(),flags:['setting_unparsed']}))),'Same role and magic found but needs review.');
{
 const h=hist(a,snap(8,fade('102'),blind()),snap(10,fade('103')));
 check('blind-changed-versions',['superseded','present'],states(h),'A valid change occurred while another chart failed parsing. Duplicate open versions must not remain.');
 check('blind-savedAt-current','103',R.savedAt(h,h.versions[0].key,stamp(20))?.row.source_magics.join(','));
}
{
 const h=hist(snap(0,fade(),blind('partial_evidence')),snap(10,fade('101','2.0')));
 check('partial-overwrites-past','1.0',R.savedAt(h,h.versions[0].key,stamp(2)).row.settings.InpLotMultiplier,'A known earlier multiplier was different before the complete observation.');
}
for(const [id,ss,r,expect] of [
 ['receipt-returns',[a,b,c],rc(c),['detach_pending','present']],
 ['receipt-future',[a,b],rc(b,60*24*60),['detach_pending']],
 ['receipt-valid',[a,b],rc(b),['detached']]
]){
 const p=payload(ss);p.roster.receipts=[r];const h=R.stage(p).state.history;
 check(id,expect,states(h),'A successful receipt of the profile AFTER the return must not confirm a past one-scan absence. Receipt time must be trusted.');
}
{
 const p=payload([a]);p.roster.receipts=[rc(c)];const h=R.stage(p).state.history;
 check('receipt-for-another-inventory',a.observed_utc,h.streams.get(stream).lastScan,'Freshness is for the represented profile.');
}
{
 const p=payload([a,c,d]);const s0=R.stage(p).state;const p1=payload([a,d],{previous:s0}); const s1=R.stage(p1).state;const s2=R.stage({...p1,previous:s1}).state;
 check('lost-snapshot-still-held',['held','held'],[s1,s2].map(s=>s.history.streams.get(stream).status),'An omitted snapshot is still absent on the following generation.');
}
{
 const p=payload([a],{cache:new Map()});R.stage(p);
 p.roster.files[0].observed_utc=stamp(99);
 check('warm-cache-metadata-same-as-cold',R.stage({...p,cache:new Map()}).state.history.streams.get(stream).status,R.stage(p).state.history.streams.get(stream).status);
}
function testPage(kind='drive', roster) {
 // Inject only the relevant unedited function blocks from the verified index.
 const code=[
 take(755,755),take(1118,1119),take(1258,1372),take(1473,1494),take(2264,2321),
 take(5299,5902),take(6392,6400),take(7951,7951),take(7972,7972),take(7979,8095),take(8120,8162)
 ].join('\n');
 const mock=String.raw`
 let ROS_IDX,ROS_FIDX,ROS_FIDX_N,ROS_FIRST,MC_CACHE,MC_DB,FS_CACHE,MO_CACHE,COV,UNA,CB_CACHE,FD_CACHE,CONS_POP,ROSC,ROS_ALLAM,ROS_MT,ROS_MA,LC;
 let SOURCE={kind,manifest:{files:[],trades:1}},TRADE_MAP,SNAP_RAW,OPEN_FILES,INTERN,CONFLICTS,CONFLICT_N,PARTIAL_LOAD=false,REFRESH,KEEP_FILTERS,SUMMARY;
 const DB={trades:[],open:[],gen:{id:1,complete:true,partial:false}}, SNAP_LB=new Set(), localStorage={getItem(){return 'on'},setItem(){}};
 const noop=()=>{}, $=()=>({}), perfNow=()=>0, perfAdd=noop,perfCount=noop,showProgress=noop,hideProgress=noop, perfEnd=noop,perfBegin=noop,perfMark=noop,perfSync=(n,f)=>f(),perfTime=async(n,f)=>await f(),perfLine=()=>'',rosOpenIndex=()=>new Map();
 const STALE_BUILD_MIN=20,STAGED_ADDED=0,BUILD={busy:false},showLastBuild=noop,render=noop,renderSummary=noop,guardCheck=noop,buildFilterOptions=noop,resetFilters=noop,buildAgeMinutes=()=>1,computeActivity=noop;
 const fixBrokerComments=noop,finalizeSnaps=noop,finalizeOpen=noop,computeDerived=noop,stampGeneration=noop,genCheck=()=>({problems:[],complete:true,market:1}),ingestStaged=()=>TRADE_MAP.set('t',{ticket:'t',closeTime:2});
 const PERF={runs:[]},MCP=true,ARCH_MODE='history',lastGood=()=>null,manifestProblem=()=>'',driveError=e=>{throw e},keepLastGood=(p,x)=>{throw Error(x)},genRetryLater=()=>{throw Error('retry')};
 let DRIVE_BUSY=false,DRIVE_SIG='',GEN_TIMER=null,GEN_TRIES=0,DRIVE_FOLDER='',QUICK_TOK=0;
 let listingCalls=0;const files=[{title:'mt4dash_manifest.json',id:'m',parentId:'folder',modifiedTime:'2026-12-16T09:00:00Z',fileSize:100},{title:'trades.csv',id:'t',parentId:'folder',modifiedTime:'2026-12-16T09:00:00Z',fileSize:45}];
 const manifest={files:['trades.csv'],trades:1,generatedUtc:'2026-12-16T09:00:00Z'};
 const driveCall=async()=>({files:[files[0]]}),driveListFolder=async()=>{listingCalls++;return files;},driveText=async(f)=>f===files[0]?JSON.stringify(manifest):'',genRole=n=>n==='mt4dash_manifest.json'?'manifest':'current',classify=()=> 'ignored';
 const FOLDER={handle:{name:'folder'},busy:false},walkDir=async(h,p,z,list)=>files.forEach(f=>list.push({name:f.title,path:f.title,h:{getFile:async()=>({lastModified:1,size:f.fileSize,text:()=>JSON.stringify(manifest)})}})),isCandidate=()=>true;
 `;
 const ret=String.raw`
 return {DB,ROSTER,AR,arApply,arSetEnabled,arInfoRows,arIngest,rosRoutesRaw,srcOf,
 setStage:s=>{AR.stage=s;AR.index={generatedUtc:'2026-12-16T09:00:00Z'};arApply()},
 status:()=>({enabled:AUTOROSTER_ON,overlay:AR.view.on,roster:ROSTER.faders.length,driveBusy:DRIVE_BUSY,folderBusy:FOLDER.busy,complete:DB.gen.complete,files:DB.files?.length,listings:listingCalls}),
 setMan:m=>SOURCE.manifest=m,loadFromDrive,files,manifest};
 `;
 return Function('kind','ROSTER',mock+'\n'+code+'\n'+ret)(kind,roster||{masters:[],faders:[],copiers:[],pretty:{},updated:'2026-12-06'});
}
function registry() {return {masters:[{a:account,m:'101',r:'MASTER',t:'T7',fby:'200'},{a:account,m:'102',r:'MASTER',t:'T7',fby:''}],faders:[{a:account,m:'200',r:'FADER',src:'101',t:'T7',b:'Example_Fader',sz:[1,0]}],copiers:[],pretty:{},updated:'2026-12-06'};}
(async()=>{
 
 for(const kind of ['drive','folder','manual']){
  const page=testPage(kind);page.setStage(R.stage(payload([a])));check('control-overlay-'+kind,1,page.ROSTER.faders.length);
  page.arSetEnabled(false);
  for(let i=0;i<100 && (page.status().driveBusy||page.status().folderBusy);i++)await new Promise(r=>setTimeout(r,5));
  const st=page.status();check('switch-off-'+kind,[false,false,0],[st.enabled,st.overlay,st.roster],JSON.stringify(st));
 }
 {
 const page=testPage('drive',registry());
 const init=R.stage(payload([a])),after=R.stage(payload([a,c]));page.setStage(init);
 const closeTime=Date.parse('2026-12-01T09:01:00Z'),openTime=closeTime-6e4;
 const adult=(t,m,acc=account)=>({symbol:'EURUSD',ticket:t,account:acc,magic:m,openTime,closeTime,net:m==='101'?-20:60});
 page.DB.trades=[adult('2052488935','101'),adult('2052488935','102','300003'),adult('2052888812','101'),adult('2052888833','102')];
 const child=(comment,ticket)=>({account,magic:'200',ticket,comment,symbol:'EURUSD',openTime:openTime+2000,closeTime:closeTime+1000,net:10});
 const arr=[child('MP T10 #2052488935','2052588011'),child('MP PW#BIG20528888','2052888855')];
 const assignments=()=>arr.map(x=>{const s=page.srcOf(x);return s?s.account+'|'+s.ticket+'|'+s.magic+'|'+s.net:'unresolved';});
 const pre=assignments();page.setStage(after);const post=assignments();check('same-closed-trades-after-new-source',pre,post,'Synthetic Dec 1 trades frozen. Only the Dec 16 saved source list changed. Data fields are source account | ticket | magic | net.');
 check('master-followers-consistent',['','200'],page.ROSTER.masters.map(m=>m.fby),'Source changed from 101 to 102.');
 page.setStage(R.stage(payload([a,snap(10,fade('101','2.0'))])));
 check('same-name-multiplier-change-listed',1,page.AR.view.changes.length);
 check('same-name-multiplier-reflected',2,page.ROSTER.faders[0].sz[0]);
 }
 {
 const page=testPage('drive');page.setStage(R.stage(payload([a,snap(5,master('200')),snap(10,master('200'),master('102'))])));
 check('reused-magic-roles-flagged',true,page.AR.view.review.some(r=>r.magic==='200'),'Fader 200 was replaced with a master occupying the same account + magic, new to registry.');
 }
 {
 const page=testPage('drive'); const p=payload([a]);const idx=new TextEncoder().encode(JSON.stringify(p.roster));
 const items=[{name:'mt4dash_roster_index.json',bytes:idx},...[...p.bytesByHash.entries()].map(([k,bytes])=>({name:'roster_'+k+'.json',bytes}))];
 page.setMan({roster:{indexSha256:'b'.repeat(64),generatedUtc:stamp(80)}});
 await page.arIngest(items,{manual:true,source:'test files'});page.arApply();
 check('manual-unpinned-sidecar-labelled',false,page.arInfoRows().some(r=>r[1].includes('pinned by the manifest')),'A manual test file is labelled with the other manifest’s pin.');
 await page.arIngest(items,{source:'drive'});page.arApply();
 check('failed-refresh-pinned-label',false,page.arInfoRows().some(r=>r[1].includes('pinned by the manifest')),page.AR.err);
 }
 const result={sha,node:process.version,platform:process.platform,tests:reports.length,failed:reports.filter(r=>r.verdict==='FAIL').length,reports};
 fs.writeFileSync(path.join(__dirname,'checks.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});


