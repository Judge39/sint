/* Stint weekly injection status: days since, days to go, date taken.
   Shared by index.html and dashboard.html so both always show the same numbers. */
const SHOT_FROM=5, SHOT_TO=7;   // days after the last one: usual window is day 5 to day 7

/* days = S.days, today = "YYYY-MM-DD". Returns null if nothing is logged. */
function shotInfo(days,today){
  const last=Object.keys(days||{}).filter(k=>days[k]&&days[k].wegovy&&k<=today).sort().pop();
  if(!last) return null;
  const n=s=>{const[y,m,d]=s.split("-").map(Number);return Date.UTC(y,m-1,d)/86400000};
  const since=n(today)-n(last);
  const dose=typeof days[last].dose==="number"?days[last].dose:null;
  return {last,since,dose,left:SHOT_TO-since,state:since<SHOT_FROM?"wait":since<SHOT_TO?"window":since===SHOT_TO?"last":"over"};
}

/* the numbers block. pretty(ds) -> "Mon 3 Jun", addDays(ds,n) come from the page */
function shotHtml(i,pretty,addDays){
  const mono="font-family:var(--mono);font-variant-numeric:tabular-nums;";
  if(!i) return `<div style="font-size:14px;color:var(--muted);margin-top:10px">None logged yet. The day count starts once you tick one.</div>`;
  const teal="#3FB6C4", amber="#F5A524", c=i.state==="over"||i.state==="last"?amber:i.state==="window"?teal:"var(--text)";
  const days=x=>x===1?"day":"days";
  const tile=(l,v,s,col)=>`<div style="flex:1;min-width:0"><div style="${mono}font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)">${l}</div>
    <div style="${mono}font-size:30px;font-weight:600;line-height:1.15;margin-top:4px;color:${col};white-space:nowrap">${v}</div>
    <div style="font-size:12px;color:var(--muted);margin-top:2px">${s}</div></div>`;
  const wd=pretty(i.last).split(" ");
  const cells=[];for(let n=SHOT_FROM;n<=SHOT_TO;n++){const on=n===i.since;
    cells.push(`<div style="flex:1;text-align:center;padding:7px 2px;border-radius:4px;border:1px solid ${on?teal:"var(--line)"};background:${on?"#12262B":"transparent"};opacity:${n<i.since?.5:1}">
      <div style="${mono}font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${on?teal:"var(--muted)"}">Day ${n}${on?" · today":""}</div>
      <div style="font-size:13px;margin-top:2px">${pretty(addDays(i.last,n))}</div></div>`)}
  return `<div style="display:flex;gap:12px;margin-top:12px;text-align:left">
      ${tile("Since last",i.since,days(i.since)+" ago",c)}
      ${i.left>=0?tile("To go",i.left,days(i.left)+" to day "+SHOT_TO,c):tile("Past day "+SHOT_TO,-i.left,days(-i.left)+" over",c)}
      ${tile("Taken",wd[1]+" "+wd[2],wd[0]+(i.dose!=null?" · "+i.dose+" mg":""),"var(--text)")}</div>
    <div style="display:flex;gap:6px;margin-top:12px">${cells.join("")}</div>`;
}
