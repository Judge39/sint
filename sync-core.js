/* Stint sync core: shared by the app (index.html) and the dashboard (dashboard.html).
   Pure crypto, GitHub storage and merge functions. No data, keys or tokens live here.
   Format: SYNC-FORMAT.md */
const SYNC_PATH="stint.sync.json", KDF_ITER=600000;
const b64=u8=>{let s="";const a=new Uint8Array(u8);for(let i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const J=x=>JSON.stringify(x===undefined?null:x);
async function deriveKey(pass,salt){
  const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:KDF_ITER},
    base,{name:"AES-GCM",length:256},true,["encrypt","decrypt"]);
}
async function seal(obj,key,salt){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(obj)));
  return {format:"stint-sync",v:1,
    kdf:{name:"PBKDF2",hash:"SHA-256",iterations:KDF_ITER,salt:salt},
    cipher:{name:"AES-GCM",iv:b64(iv)},
    updated:new Date().toISOString(),data:b64(ct)};
}
async function open_(env,key){
  const pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(env.cipher.iv)},key,unb64(env.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
function gh(cfg,method,body){
  return fetch("https://api.github.com/repos/"+cfg.repo+"/contents/"+SYNC_PATH+(method==="GET"?"?t="+Date.now():""),{
    method,cache:"no-store",
    headers:{"Authorization":"Bearer "+cfg.token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"},
    body:body?JSON.stringify(body):undefined});
}
async function pull(cfg){
  const r=await gh(cfg,"GET");
  if(r.status===404) return null;
  if(r.status===401) throw new Error("GitHub refused the token. It may have expired.");
  if(r.status===403) throw new Error("The token can't read that repo. Check it has Contents access to it.");
  if(!r.ok) throw new Error("GitHub said "+r.status+".");
  const j=await r.json();
  return {sha:j.sha,env:JSON.parse(atob((j.content||"").replace(/\n/g,"")))};
}
async function push(cfg,env,sha){
  const r=await gh(cfg,"PUT",{message:"sync",content:btoa(JSON.stringify(env)),sha:sha||undefined});
  if(r.status===409||r.status===422) return false;   // someone else wrote first: pull and merge again
  if(r.status===401) throw new Error("GitHub refused the token. It may have expired.");
  if(r.status===403||r.status===404) throw new Error("The token can't write to that repo. It needs Contents: Read and write.");
  if(!r.ok) throw new Error("GitHub said "+r.status+".");
  return true;
}

/* three-way merge against the last synced copy, so nothing logged on either device is lost */
function mergeArr(b,l,r){
  const bk=new Set((b||[]).map(J)), lk=new Set((l||[]).map(J)), rk=new Set((r||[]).map(J));
  const gone=k=>bk.has(k)&&(!lk.has(k)||!rk.has(k));   // deleted on one side since last sync
  const out=[],seen=new Set();
  (l||[]).concat(r||[]).forEach(x=>{const k=J(x);if(!seen.has(k)&&!gone(k)){seen.add(k);out.push(x)}});
  return out;
}
function mergeDay(b,l,r){
  if(!l) return r; if(!r) return l;
  b=b||{};
  if(J(l)===J(b)) return r;
  if(J(r)===J(b)) return l;
  const later=(l._m||0)>=(r._m||0)?l:r, out={};
  new Set(Object.keys(l).concat(Object.keys(r))).forEach(f=>{
    const bf=b[f],lf=l[f],rf=r[f];
    if(Array.isArray(lf)||Array.isArray(rf)){out[f]=mergeArr(bf,lf,rf);return}
    out[f]=J(lf)===J(bf)?rf:J(rf)===J(bf)?lf:later[f];
  });
  out.touched=!!(l.touched||r.touched);
  out._m=Math.max(l._m||0,r._m||0);
  if(out.bpR&&out.bpR.length){const m=i=>Math.round(out.bpR.reduce((t,x)=>t+x[i],0)/out.bpR.length);out.bp=[m(0),m(1)]}
  Object.keys(out).forEach(f=>{if(out[f]===undefined)delete out[f]});
  return out;
}
function merge3(b,l,r){
  b=b||{days:{}};
  const out={};
  const lNewer=(l.lastSave||0)>=(r.lastSave||0);
  new Set(Object.keys(l).concat(Object.keys(r))).forEach(k=>{
    if(k==="days"||k==="lastSave"||k==="cgm") return;
    const bk=b[k],lk=l[k],rk=r[k];
    out[k]=J(lk)===J(bk)?rk:J(rk)===J(bk)?lk:(lNewer?lk:rk);
    if(out[k]===undefined) delete out[k];
  });
  out.days={};
  const bd=b.days||{}, ld=l.days||{}, rd=r.days||{};
  new Set(Object.keys(ld).concat(Object.keys(rd))).forEach(ds=>{out.days[ds]=mergeDay(bd[ds],ld[ds],rd[ds])});
  if(l.cgm||r.cgm) out.cgm=typeof cgmMerge==="function"?cgmMerge(l.cgm,r.cgm):(l.cgm||r.cgm);   // sensor data only ever adds
  if(l.start&&r.start) out.start=l.start<r.start?l.start:r.start;   // earliest start wins
  out.lastSave=Math.max(l.lastSave||0,r.lastSave||0);
  return out;
}
