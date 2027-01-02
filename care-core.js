/* Stint shared rules: low-reading alerts, the BP week, injection doses and the HbA1c forecast.
   Shared by index.html, dashboard.html and report.html so all three always agree. Pure functions, no data here. */
const _cn=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)/86400000};
const _cd=n=>new Date(n*86400000).toISOString().slice(0,10);
const _cm=t=>{const m=/^(\d{1,2}):(\d{2})/.exec(t||"");return m?+m[1]*60+ +m[2]:null};
const _cavg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;

/* ---------- low readings ----------
   A low is cleared by a later reading of 4 or more. Readings are ordered in absolute minutes.
   The app's day runs to 4am, so a 1am time on a past day (or on today, before 4am) belongs to the next calendar day. */
const LOW=4;
function _readAt(ds,t,today,now){
  const m=_cm(t); if(m==null) return null;
  const late=m<240&&(ds!==today||now.getHours()<4);
  return _cn(ds)*1440+m+(late?1440:0);
}
function _nowAt(now){return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/60000+now.getHours()*60+now.getMinutes()}
function _reads(days,from,to,today,now){
  const out=[];
  for(let n=_cn(from);n<=_cn(to);n++){const ds=_cd(n);(((days||{})[ds]||{}).glu||[]).forEach((r,i)=>out.push({ds,i,v:r.v,k:r.k,t:r.t||"",at:_readAt(ds,r.t,today,now)}))}
  return out;
}
const _after=(x,l)=>x.at!=null&&l.at!=null?x.at>l.at||(x.at===l.at&&x.ds===l.ds&&x.i>l.i):x.ds>l.ds;   // no time: only a later day counts
/* every low in the period, oldest first, each with the reading that cleared it (or null) */
function lowList(days,from,to,today,now){
  now=now||new Date();
  const R=_reads(days,from,_cd(Math.min(_cn(to)+1,_cn(today))),today,now);
  return R.filter(r=>r.v<LOW&&r.ds<=to).map(l=>{
    const ok=R.filter(x=>x.v>=LOW&&_after(x,l)).sort((a,b)=>(a.at??_cn(a.ds)*1440+720)-(b.at??_cn(b.ds)*1440+720))[0]||null;
    return Object.assign({},l,{ok});
  }).sort((a,b)=>(a.at??_cn(a.ds)*1440+720)-(b.at??_cn(b.ds)*1440+720));
}
/* null = nothing to do; {state:"now"} = low in the last hour; {state:"recheck"} = older low with no reading since */
function lowAlert(days,today,now){
  now=now||new Date();
  const open=lowList(days,_cd(_cn(today)-1),today,today,now).filter(l=>!l.ok);
  if(!open.length) return null;
  const l=open[open.length-1], when=(l.t?" at "+l.t:"")+(l.ds!==today?" yesterday":"");
  const fresh=l.at!=null&&_nowAt(now)-l.at<=60;
  return fresh?{state:"now",low:l,title:"Low reading",msg:l.v.toFixed(1)+when+". Eat something sugary now and recheck in 15 minutes."}
    :{state:"recheck",low:l,title:"Recheck after a low",msg:"No reading of 4 or more logged since your "+l.v.toFixed(1)+when+". Check again now. If you're still under 4, eat something sugary and recheck in 15 minutes."};
}
/* has a reading of 4+ been logged on this day after time t? used for the "feeling low" symptom tip */
function okSince(days,ds,t,today,now){
  now=now||new Date(); const at=_readAt(ds,t,today,now);
  return at!=null&&_reads(days,ds,ds,today,now).some(r=>r.v>=LOW&&r.at!=null&&r.at>=at);
}

/* ---------- BP ----------
   bpR entry = [sys, dia, slot?, id?]; slot "am"/"pm", id = ms timestamp (keeps two identical readings apart when syncing).
   BP week = the 7 days before the retest: two readings morning and evening, first day left out of the average (RACGP home BP method). */
const BP_WEEK=7, BP_PER=2;
function bpWeek(plan,days,today){
  if(!plan||!plan.retest) return null;
  const to=_cd(_cn(plan.retest)-1), from=_cd(_cn(plan.retest)-BP_WEEK);
  if(plan.start&&from<plan.start) return null;
  const use=[]; let n=0, full=0;
  for(let i=0;i<BP_WEEK;i++){const ds=_cd(_cn(from)+i), r=bpSlots((days||{})[ds]);
    const c=Math.min(r.am.length,BP_PER)+Math.min(r.pm.length,BP_PER); n+=c; if(c===BP_PER*2) full++;
    if(i>0) use.push(...r.am,...r.pm,...r.any);}
  return {from,to,on:today>=from&&today<=to,day:_cn(today)-_cn(from)+1,until:_cn(from)-_cn(today),n,full,used:use.length,
    avg:use.length?[Math.round(_cavg(use.map(x=>x[0]))),Math.round(_cavg(use.map(x=>x[1])))]:null,
    enough:use.length>=16};   // at least four full days after day one
}
function bpSlots(d){const r=(d&&(d.bpR||(d.bp?[d.bp]:[])))||[];
  return {am:r.filter(x=>x[2]==="am"),pm:r.filter(x=>x[2]==="pm"),any:r.filter(x=>!x[2])}}

/* ---------- injection doses: day.dose = mg for the injection ticked that day ---------- */
const doseTxt=v=>typeof v==="number"?String(v)+" mg":"";
function shots(days,today){return Object.keys(days||{}).filter(k=>days[k]&&days[k].wegovy&&k<=today).sort()
  .map(ds=>({ds,dose:typeof days[ds].dose==="number"?days[ds].dose:null}))}
/* one entry per run of the same dose: {dose, from, to (next change or null), n, last} */
function doseRuns(days,today){const out=[];shots(days,today).forEach(s=>{const l=out[out.length-1];
  if(l&&l.dose===s.dose){l.n++;l.last=s.ds}else{if(l)l.to=s.ds;out.push({dose:s.dose,from:s.ds,last:s.ds,n:1,to:null})}});return out}

/* ---------- HbA1c forecast for the retest ----------
   HbA1c weighting by age of the days before the test: 50% days 0-30, 40% days 31-90, 10% days 91-120 (RACGP, AJGP Sept 2021).
   Days before the last lab test keep that lab's value. Days since use logged glucose, converted with the ADAG formula.
   Days still to come are assumed to match the last 14 days. */
const A1C_W=[[30,.5],[60,.4],[30,.1]], FC_PRICK=2, FC_GAP=1, FC_MARGIN=.3;
const a1cOf=g=>(g+2.59)/1.59;
function _a1cShare(age){let a=0;for(const[n,w]of A1C_W){if(age<a+n)return w/n;a+=n}return 0}
/* typical amount the sensor reads under a finger prick taken within 15 minutes; null with fewer than 3 pairs */
function sensorGap(days,cgm){const g=[];
  Object.keys(cgm||{}).forEach(ds=>(((days||{})[ds]||{}).glu||[]).forEach(r=>{const m=_cm(r.t);if(m==null||m<240)return;
    const p=cgm[ds].reduce((b,q)=>!b||Math.abs(q[0]-m)<Math.abs(b[0]-m)?q:b,null);if(p&&Math.abs(p[0]-m)<=15)g.push(r.v-p[1])}));
  if(g.length<3) return null; g.sort((a,b)=>a-b); const h=g.length>>1; return g.length%2?g[h]:(g[h-1]+g[h])/2;
}
function a1cForecast(D,today){
  const plan=D.plan||{}, labs=(D.labs||[]).filter(l=>typeof l.hba1c==="number").sort((a,b)=>a.date<b.date?-1:1);
  if(!plan.retest) return {need:"set a retest date in Stint"};
  const res=plan.start?labs.filter(l=>l.date>=_cd(_cn(plan.start)+14)).pop()||null:null;   // a result from during or after the plan
  const at=res?res.date:plan.retest, base=labs.filter(l=>l.date<(res?res.date:at)&&l!==res).pop();
  if(!base) return {need:"add your last HbA1c under Bloods",res,at};
  const N=_cn(at)-_cn(base.date), last=Math.min(N,_cn(today)-_cn(base.date)+1), raw=sensorGap(D.days,D.cgm);
  const gap=raw==null?FC_GAP:Math.min(Math.max(raw,0),2), lo=[],hi=[]; let known=0;
  for(let i=0;i<last;i++){const ds=_cd(_cn(base.date)+i), c=(D.cgm||{})[ds]||[], f=(((D.days||{})[ds]||{}).glu||[]).map(r=>r.v);
    if(c.length>=48){const m=_cavg(c.map(p=>p[1]));lo[i]=m;hi[i]=m+gap;known++}
    else if(f.length){const m=_cavg(f);lo[i]=m;hi[i]=m+FC_PRICK;known++}}
  if(known<7) return {need:"needs 7+ days of readings since the last blood test",base,res,at};
  const blend=a=>{const ks=Object.keys(a).map(Number), rec=_cavg(ks.filter(i=>i>=last-14).map(i=>a[i]))??a[ks[ks.length-1]];
    let s=0,w=0;for(let i=0;i<N;i++){const sh=_a1cShare(N-1-i);
      const g=i>=last?rec:a[i]!=null?a[i]:a[ks.reduce((b,k)=>Math.abs(k-i)<Math.abs(b-i)?k:b)]; s+=sh*g; w+=sh}
    return {v:w*a1cOf(s/w)+(1-w)*base.hba1c,w}};
  const L=blend(lo),H=blend(hi);
  return {lo:L.v-FC_MARGIN,hi:H.v+FC_MARGIN,newShare:L.w,base,res,at,known};
}
