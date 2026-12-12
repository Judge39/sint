/* Stint CGM support: import a LibreView "Download glucose data" CSV, merge, and summarise.
   Stored as S.cgm = { "YYYY-MM-DD": [[minuteOfDay, mmolL], ...] } sorted by minute.
   Shared by index.html and dashboard.html. No network, nothing leaves the device except via the encrypted sync. */
const CGM_LOW=3.9, CGM_HIGH=10;   // standard time-in-range band (international consensus)

/* split one CSV line, honouring quotes */
function cgmSplit(line){const out=[];let cur="",q=false;
  for(let i=0;i<line.length;i++){const c=line[i];
    if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}
    else if(c==='"')q=true;else if(c===","){out.push(cur);cur=""}else cur+=c}
  out.push(cur);return out.map(s=>s.trim());}

/* LibreView timestamps depend on account locale: DD-MM-YYYY HH:MM (AU/UK), MM-DD-YYYY hh:mm AM (US), or YYYY-MM-DD HH:MM.
   dayFirst decides the ambiguous DD/MM case. Returns {ds, min} or null. */
function cgmTime(s,dayFirst){
  const m=String(s).match(/^(\d{1,4})[-\/.](\d{1,2})[-\/.](\d{1,4})[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if(!m) return null;
  let a=+m[1],b=+m[2],c=+m[3],y,mo,d;
  if(m[1].length===4){y=a;mo=b;d=c}
  else{y=c<100?2000+c:c; if(a>12){d=a;mo=b}else if(b>12){mo=a;d=b}else if(dayFirst){d=a;mo=b}else{mo=a;d=b}}
  let h=+m[4]; const mi=+m[5], ap=m[6]&&m[6].toLowerCase();
  if(ap==="pm"&&h<12)h+=12; if(ap==="am"&&h===12)h=0;
  if(!(mo>=1&&mo<=12&&d>=1&&d<=31&&h<24&&mi<60)) return null;
  return {ds:y+"-"+String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0"),min:h*60+mi};
}

/* parse the CSV text; returns {cgm, n, first, last, unit} or throws a plain-English Error */
function cgmParse(text){
  const lines=String(text).replace(/^﻿/,"").split(/\r?\n/).filter(l=>l.trim());
  const hi=lines.findIndex(l=>/Device Timestamp/i.test(l)&&/Record Type/i.test(l));
  if(hi<0) throw new Error("That doesn't look like a LibreView glucose export. In LibreView, use Download glucose data.");
  const head=cgmSplit(lines[hi]), col=re=>head.findIndex(h=>re.test(h));
  const cT=col(/^Device Timestamp/i), cR=col(/^Record Type/i), cH=col(/^Historic Glucose/i), cS=col(/^Scan Glucose/i);
  const unit=/mg\/dL/i.test(head[cH]||head[cS]||"")?"mg":"mmol";
  const rows=lines.slice(hi+1).map(cgmSplit);
  // work out date order: if any first field is over 12 it's day-first; if any second field is, it's month-first; else assume day-first (AU)
  let dayFirst=true;
  for(const r of rows){const m=String(r[cT]||"").match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/);if(!m)continue;
    if(+m[1]>12){dayFirst=true;break} if(+m[2]>12){dayFirst=false;break}}
  const cgm={};let n=0;
  rows.forEach(r=>{
    const rt=String(r[cR]);if(rt!=="0"&&rt!=="1")return;          // 0 = sensor history, 1 = scan
    const raw=rt==="0"?r[cH]:r[cS]; let v=parseFloat(raw); if(!isFinite(v))return;
    if(unit==="mg") v=v/18.016;
    v=Math.round(v*10)/10; if(v<1||v>35)return;
    const t=cgmTime(r[cT],dayFirst); if(!t)return;
    (cgm[t.ds]=cgm[t.ds]||[]).push([t.min,v]); n++;
  });
  if(!n) throw new Error("No glucose readings found in that file.");
  Object.keys(cgm).forEach(k=>cgm[k]=cgmDedupe(cgm[k]));
  const ks=Object.keys(cgm).sort();
  return {cgm,n,first:ks[0],last:ks[ks.length-1],unit};
}

/* one value per minute, sorted */
function cgmDedupe(a){const m=new Map();(a||[]).forEach(p=>{if(!m.has(p[0]))m.set(p[0],p)});return [...m.values()].sort((x,y)=>x[0]-y[0])}

/* union two cgm maps (first wins on the same minute) */
function cgmMerge(a,b){const out={};
  new Set(Object.keys(a||{}).concat(Object.keys(b||{}))).forEach(ds=>{out[ds]=cgmDedupe((a&&a[ds]||[]).concat(b&&b[ds]||[]))});
  return out;}

/* summary for one or more days: mean, time below/in/above range, min, max, count */
function cgmStats(cgm,dsList){
  const v=[];(dsList||[]).forEach(ds=>((cgm||{})[ds]||[]).forEach(p=>v.push(p[1])));
  if(!v.length) return null;
  const lo=v.filter(x=>x<CGM_LOW).length, hi=v.filter(x=>x>CGM_HIGH).length;
  return {n:v.length,mean:v.reduce((a,b)=>a+b,0)/v.length,min:Math.min(...v),max:Math.max(...v),
    below:lo/v.length,inR:(v.length-lo-hi)/v.length,above:hi/v.length};
}

/* overnight low point, a sensor stand-in for fasting: lowest reading 4am-8am */
function cgmMorning(cgm,ds){const a=((cgm||{})[ds]||[]).filter(p=>p[0]>=240&&p[0]<480);
  return a.length?a.reduce((m,p)=>p[1]<m[1]?p:m):null}

const cgmHM=min=>String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0");
