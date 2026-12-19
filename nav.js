/* Stint page switcher, shared by index.html (log), dashboard.html and report.html */
(function(){
  const css=`.snav{display:inline-flex;border:1px solid #2C3340;border-radius:6px;overflow:hidden;background:#161A23}
.snav a{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;
  font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#79839A;text-decoration:none;border-left:1px solid #2C3340;white-space:nowrap}
.snav a:first-child{border-left:none}
.snav a:hover{color:#E8EAF0;background:#1B202B}
.snav a.on{color:#E8EAF0;background:#1D1630;box-shadow:inset 0 -2px 0 #A17BFF}
.snav svg{width:14px;height:14px;flex:none}
@media (max-width:420px){.snav a{padding:8px 10px;letter-spacing:.08em}}
@media print{.snav{display:none!important}}`;
  const st=document.createElement("style");st.textContent=css;document.head.appendChild(st);
  const I={
    log:'<path d="M4 7l3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    dash:'<path d="M2 12a6 6 0 0 1 12 0" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 12l3-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    report:'<path d="M3 13V8M8 13V3M13 13V6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'};
  const P=[["log","index.html","Log"],["dash","dashboard.html","Dashboard"],["report","report.html","Report"]];
  window.stintNav=active=>`<nav class="snav" aria-label="Stint pages">${P.map(([k,href,l])=>
    `<a href="${href}" class="${k===active?"on":""}"${k===active?' aria-current="page"':""}><svg viewBox="0 0 16 16" aria-hidden="true">${I[k]}</svg>${l}</a>`).join("")}</nav>`;
})();
