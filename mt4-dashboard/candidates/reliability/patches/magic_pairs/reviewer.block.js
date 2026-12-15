// Magic Split staging. A route is destination account + fader + source account + master.
// Original CSV, existing sorting and the dashboard's shared route calculations are retained.
const mpState={account:'',view:'pairs',order:'dd',role:'All'};
function mpLegacyLabel(th,c) {
  const labels={
   master:['Parent net · linked','Closed parents referenced by non-extra copies, each parent counted once. See Pairs for the full master and matched first copies.'],
   masterN:['Linked parents','Distinct closed parents referenced by non-extra copies.'],
   masterDiff:['Linked sum','Linked master net plus resolved non-extra copies, including repeats and PREWIN.'],
   firstN:['Non-extra orders','Includes repeats, PREWIN and unlinked non-extra orders.'],
   firsts:['Non-extra net','Includes repeats, PREWIN and unlinked non-extra orders.'],
   mratio:['Cash vs |parent net|','Positive resolved non-extra net divided by the absolute linked master net. For first-copy loss recovery or sizing, use Pairs.'],
   mcov:['Legacy coverage','Includes open trades. Uses the earliest copy for the fader. The Pairs detail shows the Roster route definition.'],
   masterStatus:['Parent lookup','Checks references on copies. Uncopied master orders are a separate question.']
  };
  const v=labels[c.key];if(v){th.textContent=v[0];th.title=v[1];}
}
const mpKey=t=>t.account+'|'+t.magic;
const mpCash=n=>Number.isFinite(n)?(n>=0.005?'+':'')+money(Math.abs(n)<0.005?0:n):'—';
const mpRatio=v=>Number.isFinite(v)?v.toFixed(2)+'×':'—';
const mpPct=v=>Number.isFinite(v)?(v*100).toFixed(2)+'%':'—';
const mpN=v=>Number.isFinite(v)?v.toLocaleString('en-US'):'—';
const mpSum=ts=>ts.reduce((s,t)=>s+Math.round(t.net*100),0)/100;
const mpID=(a,m)=>rosterIndex()?.byAM.get(a+'|'+m);
function mpStats(ts) {
  if(!ts?.length)return null;
  const s=stats(ts),days=new Map(),sizes=new Map();
  for(const t of ts){
    const day=fmtDate(t.closeTime),v=Math.round(t.net*100);
    days.set(day,(days.get(day)||0)+v);
    if(t.lots>0&&!t._m?.noLots)sizes.set(t.lots,(sizes.get(t.lots)||0)+v);
  }
  const best=[...days].sort((a,b)=>b[1]-a[1])[0],net=mpSum(ts);
  const size=sizes.size&&!ts.some(t=>!(t.lots>0)||t._m?.noLots)?Math.max(...sizes.keys()):null;
  return {n:s.n,net,dd:s.maxDD,score:s.maxDD>0.005?net/s.maxDD:null,win:s.winRate,payoff:s.payoff,days:days.size,
    good:[...days.values()].filter(v=>v>0).length,first:fmtDate(s.first),last:fmtDate(s.last),best:best[0],bestNet:best[1]/100,
    ex:net-best[1]/100,top:size,topNet:size?sizes.get(size)/100:null,smaller:size&&sizes.size>1?net-sizes.get(size)/100:null,
    buy:s.buyNet,sell:s.sellNet,cost:s.comm+s.swap,syms:[...s.symbols].join(', '),ts};
}
function mpCollect(T,a) {
  const picked=T.filter(t=>t.account===a);
  const groups=groupBy(picked,mpKey),keys=new Set(),routes=[],whole=[],used=new Map(),sources=new Map();
  const booked=new Map((ROSTER?.faders||[]).filter(e=>e.a===a).map(e=>[String(e.m),e]));
  // Identify roles by exact account. Never borrow a roster entry from a different terminal.
  for(const [key,ts] of groups) {
    const m=String(ts[0].magic),cfg=booked.get(m);
    if(!cfg&&!ts.some(t=>faderOf(t).is))continue;
    const entry=cfg||{a,m,r:'FADER',_observed:true};
    for(const o of rosRoutes(entry,groups)) {
      if(!o.arr.length)continue;
      const e=rosRouteEntry(entry,o),R=rosPairs(e,o.arr),k=o.sa+'|'+o.sm;
      routes.push({f:m,a,sa:o.sa,sm:o.sm,entry:e,r:R,fs:mpStats(o.arr),k});
      if(o.sm){keys.add(k);used.set(k,(used.get(k)||0)+1);}
    }
  }
  // Source cash is shown only when selected by the same filters. Matched parents come
  // from the shared roster ledger and may sit outside the user's account or side filter.
  for(const t of T)if(keys.has(mpKey(t))){const k=mpKey(t);if(!sources.has(k))sources.set(k,[]);sources.get(k).push(t);}
  const src=new Map();
  for(const [key,ts] of sources)src.set(key,{ms:mpStats(ts),ids:new Set(ts.map(srcKey))});
  for(const row of routes){
    const who=src.get(row.k),r=row.r;
    row.ms=who?.ms;row.repeated=used.get(row.k)>1;
    row.comparable=!!who&&[...r.parents.keys()].every(k=>who.ids.has(k));
    row.rest=row.comparable?row.ms.n-r.fN:null;
    row.restCash=row.comparable?row.ms.net-r.mnet:null;
    row.coverage=row.comparable? r.fN/row.ms.n:null;
    row.pairNet=r.fN?r.fnet+r.mnet:null;
    row.firstNet=r.fN?r.fnet:null;
    row.masterNet=r.fN?r.mnet:null;
    row.miss=r.unm.n+r.other.n;
  }
  const fkeys=new Set(routes.map(o=>o.f));
  for(const [k,ts] of groups){
    const m=String(ts[0].magic),info=mpID(a,m),f=fkeys.has(m),master=keys.has(k)||info?.r==='MASTER';
    const role=f&&master?'Mixed':f?(info?.r==='COPIER'?'Copier':'Fader'):master?'Master':info?.r==='COPIER'?'Copier':'Other';
    whole.push({a,m,role,s:src.get(k)?.ms||mpStats(ts),name:info?.n||'',f,master});
  }
  const cents=v=>Math.round(v*100);
  const net=mpSum(picked);
  const total=role=>whole.filter(x=>x.role===role).reduce((v,x)=>v+cents(x.s.net),0)/100;
  const masters=total('Master'),faders=total('Fader'),other=net-masters-faders;
  const consistent=routes.reduce((v,x)=>v+x.fs.n,0)===whole.filter(x=>x.f).reduce((v,x)=>v+x.s.n,0)
    &&routes.reduce((v,x)=>v+cents(x.fs.net),0)===whole.filter(x=>x.f).reduce((v,x)=>v+cents(x.s.net),0)
    &&routes.every(x=>cents(x.r.total)===cents(x.fs.net));
  routes.sort((x,y)=>y.fs.syms.localeCompare(x.fs.syms)||x.sa.localeCompare(y.sa)||x.sm.localeCompare(y.sm)||x.f.localeCompare(y.f));
  return {a,net,masters,faders,other,consistent,whole,routes,picked,currencies:[...new Set(picked.map(t=>t.currency||'unknown'))]};
}
function mpSignal(row){
  const e=mpID(row.sa,row.sm);
  const label=(e?.p||[]).map(x=>x[0]).find(x=>/^Signal:\s*(M\d+|H\d+|D1|W1)\b/i.test(x));
  return label?label.replace(/^Signal:\s*/i,''):'';
}
function mpExport(data,list,pairMode){
  const exportRows=list.map(x=>{
    const r=x.r,z=x.s;
    const basic={Account:x.a,Currency:data.currencies.join(', ')};
    if(!pairMode)return {...basic,Magic:x.m,Role:x.role,Symbols:z.syms,Closes:z.n,Net:z.net,'Max closed DD (magnitude)':z.dd,'Net / closed DD':z.score,'Win %':z.win*100,'Avg win / avg loss':z.payoff,'Closing days':z.days,'Positive days':z.good,'Best day':z.best,'Best day net':z.bestNet,'Net without best day':z.ex,'Largest order size':z.top,'Net at largest size':z.topNet,'Smaller size net':z.smaller,'Buy net':z.buy,'Sell net':z.sell,'Commission + swap':z.cost,'First close date':z.first,'Last close date':z.last};
    return {...basic,Symbols:x.fs.syms,'Master account':x.sa,'Master magic':x.sm,'Saved signal':mpSignal(x),'Shared master in this view':x.repeated?'yes':'no','Selected master closes (reference only)':x.ms?.n,'Selected master net (reference only)':x.ms?.net,'Master max closed DD':x.ms?.dd,
      'Fader magic':x.f,'Route closes':x.fs.n,'Route net all orders':x.fs.net,'Route max closed DD':x.fs.dd,'Route net without best day':x.fs.ex,
      'Matched first copies':r.fN,'Matched master net':x.masterNet,'Matched first-copy net':x.firstNet,'Matched sum':x.pairNet,'Source closes outside matched firsts':x.rest,'Source net outside matched firsts':x.restCash,
      'Matched firsts / selected source closes %':x.coverage==null?null:x.coverage*100,'Lot multiplier (matched firsts)':r.lotRatio,'Master net loss recovered %':r.cap.capture*100,
      'Verified links':r.ver.length,'Reconstructed links':r.rec.length,'Awaiting parent close':r.await.n,'Unresolved':r.unm.n,'Not recognized as copies':r.other.n,'Source opened before period':r.preAll.n,'Route net outside firsts':x.fs.net-r.fnet};
  });
  if(!exportRows.length)return;
  exportCSV(Object.keys(exportRows[0]).map(key=>({key,label:key})),exportRows,pairMode?'magicPairs':'magicStrategies');
}
function mpLegacyInfo(host){
  host.appendChild(el('h2',null,'Original By magic table'));
  host.appendChild(el('p',{class:'sub'},'Independent rows sorted by the selected column. Adjacent rows can belong to different pairs. The controls below apply to this table only. Its CSV keeps the original headings and units.'));
}
function mpAdd(parent,tag,cls,text){const q=el(tag,cls?{class:cls}:null,text);parent.appendChild(q);return q;}
function mpButton(parent,label,click,cls='btn small'){
  const b=mpAdd(parent,'button',cls,label);b.type='button';b.addEventListener('click',click);return b;
}
function mpPick(parent,label,values,value,act){
  const select=mpAdd(parent,'select','mpSelect');select.setAttribute('aria-label',label);
  for(const [k,l]of values){const o=mpAdd(select,'option','',l);o.value=k;}
  select.value=value;select.addEventListener('change',()=>act(select.value));return select;
}
function mpBox(parent,title){
  const p=mpAdd(parent,'div');mpAdd(p,'h3','',title);const dl=mpAdd(p,'dl');
  return (k,v,c)=>{mpAdd(dl,'dt','',k);mpAdd(dl,'dd',c||'',v);};
}
function mpDetail(x,t){
  const line=(parent,s)=>mpAdd(parent,'p','mpSmall',s);
  if(!x.r){
    const z=x.s,bs=basketStats(baskets(z.ts));
    mpAdd(t,'h3','',x.m+' · '+(x.name||x.role)+' · '+z.syms);
    const side=mpAdd(t,'div','mpRow');
    const a=mpBox(side,'Sample'),b=mpBox(side,'Profit concentration'),c=mpBox(side,'Closed results');
    a('First close',z.first);a('Last close',z.last);a('Positive days',z.good+' of '+z.days);
    a('Finished baskets',bs.fin+' of '+bs.n);a('Worst finished basket',mpCash(bs.worst));a('Best finished basket',mpCash(bs.best));
    b('Best day · '+z.best,mpCash(z.bestNet));b('Without best day',mpCash(z.ex),signCls(z.ex));
    b('Largest order in lots',money(z.top));b('At that size',mpCash(z.topNet));b('All smaller orders',mpCash(z.smaller),signCls(z.smaller));
    c('Buy net',mpCash(z.buy));c('Sell net',mpCash(z.sell));c('Commission + swap',mpCash(z.cost));
    c('Average win / loss size',mpRatio(z.payoff));c('Closed drawdown',money(z.dd));
    line(t,'All amounts include costs. Removing a day or grouping by size describes the recorded trades only. Unfinished baskets and open positions can still change the outcome.');
    return;
  }
  const r=x.r,br=r.bridge;
  mpAdd(t,'h3','',x.sm?'Master '+x.sa+' / '+x.sm+'  →  fader '+x.a+' / '+x.f:'No resolved source for '+x.a+' / '+x.f);
  if(x.repeated)line(t,'This master feeds several rows. Count its full result once in All strategies.');
  if(!x.comparable&&x.sm)line(t,'The current account or filters hide some or all parent trades. Matched references use the source ledger. No missing count is inferred.');
  const side=mpAdd(t,'div','mpRow'),a=mpBox(side,'Master orders'),b=mpBox(side,'Fader orders'),c=mpBox(side,'Same first copies');
  a('Selected closed orders',mpN(x.ms?.n));a('Selected net',mpCash(x.ms?.net));a('Matched net',mpCash(x.masterNet));
  a('Without first match',mpN(x.rest));a('Net without first match',mpCash(x.restCash));a('Firsts / selected closes',mpPct(x.coverage));
  b('Closed on this route',mpN(x.fs.n));b('All orders net',mpCash(x.fs.net));b('Matched firsts net',mpCash(x.firstNet));b('Other orders net',mpCash(x.fs.net-r.fnet));b('Closed drawdown',money(x.fs.dd));b('Without best day',mpCash(x.fs.ex),signCls(x.fs.ex));
  c('Verified / reconstructed',r.ver.length+' / '+r.rec.length);c('Master / fader lots',r.fN?money(r.mlots)+' / '+money(r.flots):'—');
  c('Fader lots ÷ master lots',mpRatio(r.lotRatio));c('Loss recovered',mpPct(r.cap.capture));c('Combined net',mpCash(x.pairNet),signCls(x.pairNet));
  if(r.fN&&br.valid){
    const costs=br.masterCosts+br.faderCosts,prices=br.entryEffect+br.exitEffect+br.otherGrossEffect;
    line(t,'Matched sum = '+mpCash(costs)+' commission and swap, '+mpCash(br.lotEffect)+' from sizing, '+mpCash(prices)+' from fills, currency and remaining gross effects.'+(br.mismatch||Math.abs(br.residual)>.01?' Check the cash fields before comparing.':''));
  }
  const other=rosBuckets(r).filter(z=>z[1]&&z[3]!=='first');
  if(other.length)line(t,other.map(([name,n,net])=>name+' · '+n+' orders · '+mpCash(net)).join('  /  '));
  const ms=rosMissing(x.entry,x.fs.ts);
  if(ms?.cands)line(t,'Roster coverage including open trades · '+mpN(ms.copied)+' / '+mpN(ms.cands)+' ('+mpPct(ms.copied/ms.cands)+') from the route start.'+(ms.defect?' Check coverage exceptions.':'')+' A source trade outside the closed matches may be pending, filtered or never copied.');
}
function mpTable(parent,headers,list,pairs){
  const wrap=mpAdd(parent,'div','mpWrap'),table=mpAdd(wrap,'table',pairs?'mpPairs':''),tr=mpAdd(mpAdd(table,'thead'),'tr');
  for(const name of headers){const th=mpAdd(tr,'th','',name);th.scope='col';}
  const tb=mpAdd(table,'tbody');
  for(const x of list){
    const row=mpAdd(tb,'tr','mpTap');
    const cell=(v,sub,cls)=>{const td=mpAdd(row,'td',cls||'',v);if(sub)mpAdd(td,'small','',sub);return td;};
    const cash=(v,sub)=>cell(mpCash(v),sub,'mpNum '+signCls(v));
    const label=pairs?(x.sm||'Unassigned'):x.m;
    const name=cell(''),btn=mpButton(name,label,()=>toggle(),'mpBtn');btn.setAttribute('aria-expanded','false');
    const sub=pairs?[x.fs.syms,mpSignal(x),x.sa&&x.sa!==x.a?'from '+x.sa:'',x.repeated?'shared':''].filter(Boolean).join(' · '):[x.role,x.s.syms,x.role==='Master'?mpSignal({sa:x.a,sm:x.m}):''].filter(Boolean).join(' · ');
    mpAdd(name,'small','',sub);
    if(pairs){
      cash(x.ms?.net,x.ms?mpN(x.ms.n)+' closes':x.sm?'outside selection':'unknown');
      cell(x.f,mpN(x.fs.n)+' closes','mpLabel');cash(x.fs.net,x.fs.n!==x.r.fN?'includes other orders':'');
      cell(mpN(x.r.fN),x.miss?mpN(x.miss)+' unresolved / other':x.rest!=null?mpN(x.rest)+' unmatched':'');
      cash(x.masterNet);cash(x.firstNet);cash(x.pairNet);
      cell(mpRatio(x.r.lotRatio),null);cell(mpPct(x.r.cap.capture),x.masterNet>0?'master gained':'');
    }else{
      const z=x.s;
      cell(mpN(z.n),z.days+' days');cash(z.net);cell(money(z.dd));cell(mpRatio(z.score));cell(mpPct(z.win));cell(mpRatio(z.payoff));
      cash(z.ex,z.net>0&&z.ex<=0?'profit disappears':'');cell(z.last);
    }
    let detail;
    function toggle(){
      if(detail){detail.remove();detail=null;btn.setAttribute('aria-expanded','false');row.classList.remove('mpSel');return;}
      detail=el('tr',{class:'mpDetail'});const td=mpAdd(detail,'td');td.colSpan=headers.length;
      mpDetail(x,td);row.after(detail);btn.setAttribute('aria-expanded','true');row.classList.add('mpSel');
    }
    row.addEventListener('click',ev=>{if(!btn.contains(ev.target)&&!String(window.getSelection()||'').trim())toggle();});
  }
  if(!list.length)mpAdd(parent,'p','mpSub',pairs?'No closed copy rows for this selection. See All strategies for masters and independent results.':'No closed orders for this role.');
}
function mpPanel(host,T){
  const box=mpAdd(host,'section');box.id='magicPairs';
  const names=[...new Set(T.map(t=>t.account))].sort(),single=names.length===1;
  const label=a=>((DB.accounts.get(a)||{}).terminal||'Account')+' · '+a;
  function draw(){
    box.textContent='';
    const a=single?names[0]:names.includes(mpState.account)?mpState.account:'';
    const head=mpAdd(box,'div','mpRow');
    mpAdd(head,'h2','',single?label(a):'Master and fader pairs');
    if(!single)mpPick(head,'Inspect one account',[['','Choose a terminal…'],...names.map(k=>[k,label(k)])],a,v=>{mpState.account=v;draw();});
    mpAdd(head,'span','mpTrend mpRight','Private staging');
    if(!a){mpAdd(box,'p','mpSub',names.length?'Pick an account to compare each fader with its source. The original table below keeps your full selection.':'No closed trades in these filters. Check the original roster rows below.');return;}
    const data=mpCollect(T,a);
    if(!data.consistent||data.currencies.length!==1||data.currencies[0]==='unknown'){
      mpAdd(box,'p','mpWarning','Comparison withheld. Check currency and route totals in the original data.');return;
    }
    if(!DB.gen?.complete||DB.gen.partial||DB.gen.staged||DB.staleWarning||DB.genNote)mpAdd(box,'p','mpWarning','Use for inspection only. Check Files for incomplete, staged or stale data.');
    const others=data.whole.filter(x=>!['Master','Fader'].includes(x.role));
    mpAdd(box,'p','mpSub','Closed results in '+data.currencies[0]+' after commission and swap · '+mpN(data.picked.length)+' orders · '+fmtDate(data.picked[0].closeTime)+' to '+fmtDate(data.picked.at(-1).closeTime)+' · Open profit and floating drawdown excluded. Timeframes come from saved settings.');
    const metrics=mpAdd(box,'div','mpMetrics');
    function metric(label,v,sub){const node=mpAdd(metrics,'div','mpMetric');mpAdd(node,'small','',label);mpAdd(node,'b',signCls(v),mpCash(v));mpAdd(node,'small','',sub);}
    for(const [k,v] of [['Master',data.masters],['Fader',data.faders]]){
      const a=data.whole.filter(x=>x.role===k);metric(k+'s',a.length?v:null,a.filter(x=>x.s.net>0).length+' of '+a.length+' positive');
    }
    if(others.length)metric('Other / mixed',data.other,others.length+' strategy IDs');
    else{
      const m=mpAdd(metrics,'div','mpMetric'),rs=data.routes.filter(x=>x.r.fN);
      mpAdd(m,'small','','Matched pairs');mpAdd(m,'b','',rs.filter(x=>x.pairNet>0).length+' of '+rs.length+' positive');
      mpAdd(m,'small','','Both sides on shared tickets');
    }
    metric('Selected net',data.net,'Each closed order counted once');
    const body=mpAdd(box,'div');
    function switchView(){
      body.textContent='';
      const pair=mpState.view==='pairs',bar=mpAdd(body,'div','mpRow mpBar'),tg=mpAdd(bar,'div','mpGroup');
      for(const [k,l]of [['pairs','Pairs'],['whole','All strategies']]){
        const btn=mpButton(tg,l,()=>{mpState.view=k;switchView();});btn.setAttribute('aria-pressed',String(k===mpState.view));
      }
      if(!pair){
        mpPick(bar,'Strategy role',['All','Master','Fader','Copier','Mixed','Other'].map(k=>[k,k==='All'?'All roles':k]),mpState.role,v=>{mpState.role=v;switchView();});
        mpPick(bar,'Rank strategies',[['dd','Net ÷ closed DD'],['net','Highest net'],['ex','Without best day'],['n','Most trades']],mpState.order,v=>{mpState.order=v;switchView();});
      }
      const val=x=>(mpState.order==='dd'?x.s.score:x.s[mpState.order])??-Infinity;
      const list=pair?data.routes:data.whole.filter(x=>mpState.role==='All'||mpState.role===x.role).sort((x,y)=>val(y)-val(x)||x.m.localeCompare(y.m));
      const exp=mpButton(bar,pair?'Export pairs CSV':'Export strategies CSV',()=>mpExport(data,list,pair),'btn small mpRight');exp.disabled=!list.length;
      mpAdd(body,'p','mpSub',pair?'Each row puts a master beside its own fader. Compare the two matched columns on the same source tickets. Select a row for costs and coverage.':'Each magic appears once, including masters with no fader. Select a row for order sizes, best day and finished baskets. Totals above keep every role.');
      mpTable(body,pair?['Master','Master net · all','Fader','Fader net · all','First matches','Master · matched','Fader · matched','Matched sum','Lot multiple','Loss recovered']:['Magic','Closes','Net','Closed DD','Net / DD','Win rate','Avg win / loss','Without best day','Last close'],list,pair);
      mpAdd(body,'p','mpSub',pair?'Matched sum adds both sides of first matches only. Lot multiple compares volumes. Loss recovered compares cash only when the matched master lost. Unmatched counts selected master closes with no matched first copy here. Shared master totals repeat.':'DD measures the largest decline in cumulative closed profit. A dash means the ratio or result is unavailable. Removing the best closing day is a sensitivity check.');
    }
    switchView();
  }
  draw();
}
function renderMagicPairs(host,T){
  const block=mpAdd(host,'div');
  try{mpPanel(block,T);}catch(err){block.textContent='Pair view unavailable. The original table is below.';console.error('By magic comparison',err);}
  mpLegacyInfo(host);
}
