/* Practice mode: set list, question card, results. Reads window.WEEK1 from week1.js. */
(function(){
"use strict";
const $=s=>document.querySelector(s), stage=$("#stage");
const LECS=window.WEEK1.lectures;
const Cloud=window.Cloud;
const ALL=[]; LECS.forEach(l=>l.questions.forEach(q=>ALL.push(Object.assign({id:l.no+"."+q.n,lec:l.no,lecTitle:l.title},q))));
const COL={"004":"#4beab0","005":"#f58ba0","006":"#b7a5ff","007":"#ffd27f","014":"#7fd8ff","015":"#ff9a8c","016":"#4beab0"};

/* storage that never throws */
const store={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const KEY=set=>"b33.w1."+set;
const poolOf=set=>set==="all"?ALL:ALL.filter(q=>q.lec===set);
const titleOf=set=>set==="all"?"All of Week 1":set+" · "+LECS.find(l=>l.no===set).title;
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const byId=Object.fromEntries(ALL.map(q=>[q.id,q]));
const isRight=(q,a)=>q.keys.includes(a);
/* r right, w wrong, s ungraded (short answers, and a pick that is not the paper's key on a disputed question) */
const grade=(q,a)=>!a?"":a==="seen"?"s":isRight(q,a)?"r":q.kind==="disputed"?"s":"w";
let S=null; // {set, order:[ids], ans:{id:letter|"seen"}, i, skip:[ids]}
/* answers saved in the account fill in anything not answered on this device (not ones being retried) */
function seed(st){
  const r=Cloud.remoteAns(), skip=st.skip||[]; let ch=false;
  st.order.forEach(id=>{const q=byId[id],p=r[id];
    if(q&&p&&!st.ans[id]&&!skip.includes(id)&&(p==="seen"?q.kind==="short":q.opts.some(o=>o[0]===p))){st.ans[id]=p;ch=true}});
  return ch;
}

/* ---------- attempts: every finished run is kept, so a retake never erases the old score ---------- */
const AKEY="b33.w1.attempts";
const attAll=()=>{const m=new Map();(store.get(AKEY)||[]).concat(Cloud.remoteAttempts()).forEach(a=>{if(a&&a.s&&a.t)m.set(a.s+"|"+a.t,a)});return [...m.values()].sort((a,b)=>a.t-b.t)};
const attOf=set=>attAll().filter(a=>a.s===set);
const pc=a=>a.g?Math.round(a.r/a.g*100):0;
const fmtD=t=>{const d=new Date(t),same=d.getFullYear()===new Date().getFullYear();return d.toLocaleDateString("en-GB",same?{day:"numeric",month:"short"}:{day:"numeric",month:"short",year:"numeric"})};
/* change against the run before: in questions when both had the same number graded, otherwise in percentage points */
const delta=(a,b)=>{if(!a)return "";const same=a.g===b.g,d=same?b.r-a.r:pc(b)-pc(a),u=same?"":"%";return d>0?`<em class="dl up">+${d}${u}</em>`:d<0?`<em class="dl dn">${d}${u}</em>`:`<em class="dl">same</em>`};
const countsOf=st=>{let r=0,w=0,s=0;st.order.forEach(id=>{const g=grade(byId[id],st.ans[id]);if(g==="r")r++;else if(g==="w")w++;else if(g==="s")s++});return{r,w,s,d:r+w+s}};
const doneIn=(st,rem,ids)=>ids.filter(id=>(st&&st.ans&&st.ans[id])||(rem[id]&&!(st&&st.skip&&st.skip.includes(id)))).length;
const complete=st=>!!(st&&Array.isArray(st.order)&&st.order.length&&st.order.every(id=>st.ans[id]));
/* the moment the last question of a run is answered, the run is written into the history (once) */
function logRun(st){
  if(!complete(st)||st.logged) return false;
  const c=countsOf(st); if(!(c.r+c.w)) return false;
  const row={s:st.set,t:Date.now(),r:c.r,g:c.r+c.w,n:st.order.length};
  const all=store.get(AKEY)||[]; all.push(row); store.set(AKEY,all);
  st.logged=row.t; Cloud.attempt(row); return true;
}
function trackerHTML(){
  const rows=["all"].concat(LECS.map(l=>l.no)).map(set=>{
    const at=attOf(set); if(!at.length) return "";
    const last=at[at.length-1], prev=at[at.length-2];
    const bars=at.slice(-8).map(a=>`<i style="height:${Math.max(10,pc(a))}%" title="${fmtD(a.t)}: ${a.r}/${a.g}"></i>`).join("");
    return `<div class="trk"><span class="tt"><b>${set==="all"?"Every lecture":set+" · "+LECS.find(l=>l.no===set).title}</b><small>${at.length} attempt${at.length>1?"s":""} · last ${fmtD(last.t)}</small></span>
      <span class="spark" aria-hidden="true">${bars}</span>
      <span class="tv"><b>${last.r}/${last.g}</b>${prev?` <small>was ${prev.r}/${prev.g}</small> ${delta(prev,last)}`:""}</span></div>`}).join("");
  return rows?`<section class="track" aria-label="Your progress over time"><h2 class="trh">Your progress</h2><p class="trs">Each finished run is saved. Retake a lecture later and watch the score move.</p>${rows}</section>`:"";
}
function histHTML(set,fin){
  const at=attOf(set); if(!at.length) return fin?"":`<p class="hnote">This run is not finished yet, so it is not in your history.</p>`;
  const first=at[0], last=at[at.length-1], best=at.reduce((b,a)=>pc(a)>pc(b)?a:b,at[0]), shown=at.slice(-8), off=at.length-shown.length;
  const head=at.length===1?`<p class="hsum"><b>First attempt saved.</b> Retake it in a week and see how far you move.</p>`
    :`<p class="hsum"><b>${first.r}/${first.g}</b> at the start, <b>${last.r}/${last.g}</b> now ${delta(first,last)}. Best so far ${best.r}/${best.g}.</p>`;
  const rows=shown.map((a,i)=>`<div class="arow${a===last?" now":""}"><span class="an">#${off+i+1}</span><span class="ad">${fmtD(a.t)}</span><span class="abar"><i style="width:${pc(a)}%"></i></span><span class="as">${a.r}/${a.g}</span><span class="ap">${pc(a)}%</span><span class="adl">${i>0?delta(shown[i-1],a):off+i>0?delta(at[off+i-1],a):""}</span></div>`).join("");
  return `<div class="hist"><h3>Your attempts</h3>${head}${rows}${fin?"":`<p class="hnote">This run is not finished yet, so it is not in the list.</p>`}</div>`;
}
/* a retake button: one tap if the run is finished (it is kept in the history), two taps if it would throw away an unfinished run */
function retakeBtn(btn,set,needsConfirm,note){
  btn.addEventListener("click",e=>{
    e.stopPropagation();
    if(needsConfirm&&!btn.dataset.arm){
      btn.dataset.arm="1"; const was=btn.textContent; btn.textContent=note;
      setTimeout(()=>{if(btn.isConnected){delete btn.dataset.arm;btn.textContent=was}},4500); return;
    }
    if(location.hash==="#set-"+set) retake(set); else location.hash="#retake-"+set;
  });
}
/* a blank run: the finished one is kept in the history, nothing from the account refills it */
function retake(set){
  const old=store.get(KEY(set));
  if(old&&Array.isArray(old.order)&&old.order.every(id=>byId[id])) logRun(old);
  store.del(KEY(set)); start(set,true);
}

/* ---------- views ---------- */
function home(){
  S=null; document.title="Practice · Block 3.3";
  const rows=LECS.map(l=>{
    const st=store.get(KEY(l.no)), rem=Cloud.remoteAns(), n=l.questions.length;
    const done=doneIn(st,rem,l.questions.map(q=>l.no+"."+q.n)), at=attOf(l.no), last=at[at.length-1];
    return `<div class="setrow"><button class="set" data-set="${l.no}" data-act="${done>=n?"retake":"go"}" style="--c:${COL[l.no]||"#ffd27f"}">
      <span class="no">${l.no}</span>
      <span><b>${l.title}</b><small>${n} questions${done?` · ${done} done`:""}${last?` · last ${last.r}/${last.g}`:""}</small><span class="bar"><i style="width:${Math.round(done/n*100)}%"></i></span></span>
      <span class="go">${done&&done<n?"Resume":done?"Retake":"Start"} →</span></button>${done&&done<n?`<button class="retk" data-rt="${l.no}">Retake from zero</button>`:""}</div>`}).join("");
  const sa=store.get(KEY("all")), remA=Cloud.remoteAns(), dn=doneIn(sa,remA,ALL.map(q=>q.id)), atA=attOf("all"), lastA=atA[atA.length-1];
  stage.innerHTML=`
   <span class="chip">Week 1 · Growth & Nutrition</span>
   <h1 class="big">Answer cold. Then see why.</h1>
   <p class="lead">Nothing is labelled above a question, so you work out what it is testing yourself. Tap an option and the key and the reasoning open straight away. Your progress stays on this device.</p>
   <div class="opts-row"><label class="toggle"><input type="checkbox" id="shuf" ${store.get("b33.shuffle")!==false?"checked":""}> Shuffle the questions</label></div>
   ${trackerHTML()}
   <div class="sets">
     <div class="setrow"><button class="set all" data-set="all" data-act="${dn>=ALL.length?"retake":"go"}"><span class="no" style="background:#fff">All</span>
       <span><b>Every lecture, mixed</b><small>${ALL.length} questions${dn?` · ${dn} done`:""}${lastA?` · last ${lastA.r}/${lastA.g}`:""}</small><span class="bar"><i style="width:${Math.round(dn/ALL.length*100)}%"></i></span></span>
       <span class="go">${dn&&dn<ALL.length?"Resume":dn?"Retake":"Start"} →</span></button>${dn&&dn<ALL.length?`<button class="retk" data-rt="all">Retake from zero</button>`:""}</div>
     ${rows}
   </div>`;
  stage.querySelectorAll(".set").forEach(b=>b.addEventListener("click",()=>{store.set("b33.shuffle",$("#shuf").checked);location.hash=(b.dataset.act==="retake"?"#retake-":"#set-")+b.dataset.set}));
  stage.querySelectorAll(".retk").forEach(b=>retakeBtn(b,b.dataset.rt,true,"Tap again: drops the unfinished run"));
}

function start(set,fresh,only){
  const pool=poolOf(set); if(!pool.length) return home();
  let st=fresh?null:store.get(KEY(set));
  if(st&&(!Array.isArray(st.order)||st.order.some(id=>!byId[id]))) st=null;
  if(!st){
    const base=only||pool.map(q=>q.id);
    st={set,order:store.get("b33.shuffle")!==false?shuffle(base):base,ans:{},i:0};
    if(fresh&&!only) st.skip=base.slice();   // a retake from zero: saved answers must not refill it
  }
  S=st; S.set=set; seed(S); save(); document.title=titleOf(set)+" · Practice";
  S.i=Math.min(S.i||0,S.order.length-1);
  render();
}
const save=()=>store.set(KEY(S.set),S);
const counts=()=>countsOf(S);

function render(){
  if(!S) return home();
  const q=byId[S.order[S.i]], a=S.ans[q.id], c=counts(), n=S.order.length;
  const dots=S.order.map((id,k)=>{const x=S.ans[id],cls=grade(byId[id],x);return `<button class="dot ${cls} ${k===S.i?"cur":""}" data-k="${k}" aria-label="Question ${k+1}${cls==="r"?", right":cls==="w"?", wrong":""}">${k+1}</button>`}).join("");
  const short=q.kind==="short";
  let body="";
  if(short){
    body=`<ul class="prompts">${q.opts.map(o=>`<li><span class="l">${o[0]}</span><span>${o[1]}</span></li>`).join("")}</ul>`+
      (a?"":`<button class="btn dark" id="reveal">Show the model answer</button>`);
  }else{
    body=`<div class="options" role="group" aria-label="Options">`+q.opts.map(o=>{
      let cls="",mark="";
      if(a){const key=q.keys.includes(o[0]);
        if(key){cls="right";mark="✓"}
        else if(a===o[0]){cls=q.kind==="disputed"?"alt":"wrong";mark=q.kind==="disputed"?"!":"✗"}
        else cls="dim"}
      return `<button class="opt ${cls}" data-l="${o[0]}" ${a?'aria-disabled="true"':""}><span class="l">${o[0]}</span><span>${o[1]}</span><span class="m" aria-hidden="true">${mark}</span></button>`}).join("")+`</div>`;
  }
  let res="";
  if(a){
    const ok=!short&&isRight(q,a);
    const keyTxt=q.keys.length>1?q.keys.join(" or "):q.keys[0];
    const v=short?`<div class="verdict s">Model answer</div>`:
      ok?`<div class="verdict r"><span>Right!</span></div>`:q.kind==="disputed"?`<div class="verdict s"><span>Not the paper's key</span><small>The paper says ${keyTxt}, read the flag</small></div>`:`<div class="verdict w"><span>Not quite</span><small>The key is ${keyTxt}</small></div>`;
    res=`<div class="result">${v}<div class="why">${q.kind==="mine"?`<p><strong>Heads up:</strong> the papers carried no key for this one. ${q.keys.length>1?"Both answers are accepted here.":"The key shown is the collection's own answer."}</p>`:""}${q.why}</div><div class="pt">Point: ${q.point}${S.set==="all"?` · from ${q.lec} ${q.lecTitle}`:""}</div></div>`;
  }
  const last=S.i===n-1;
  stage.innerHTML=`
   <div class="qtop"><h2>${titleOf(S.set)}</h2>
     <div class="stats"><span class="stat">${c.d} / ${n} done</span><span class="stat good">${c.r} right</span><span class="stat">${c.w} missed</span></div></div>
   <div class="bar" aria-hidden="true"><i style="width:${Math.round(c.d/n*100)}%"></i></div>
   <div class="map">${dots}</div>
   <article class="qcard">
     <div class="qmeta"><span class="qn">Question ${S.i+1} of ${n}</span>
       ${a&&q.kind==="mine"?`<span class="tag mine">No paper key</span>`:""}${a&&q.kind==="disputed"?`<span class="tag disp">Disputed key</span>`:""}</div>
     <p class="stem">${q.stem}</p>
     ${body}${res}
   </article>
   <div class="nav">
     <button class="btn" id="prev" ${S.i===0?"disabled":""}>← Previous</button>
     <button class="btn dark" id="next">${last?(c.d===n?"See my score":"Finish"):"Next →"}</button>
   </div>
   <p class="hint">Keys: A to ${q.opts[q.opts.length-1][0]} answer · → next · ← previous</p>
   ${c.d?`<p class="hint"><button class="retk" id="rt">Retake from zero</button></p>`:""}`;
  stage.querySelectorAll(".opt").forEach(b=>b.addEventListener("click",()=>answer(b.dataset.l)));
  const rtb=$("#rt"); if(rtb) retakeBtn(rtb,S.set,c.d<n,"Tap again: drops the unfinished run");
  const rv=$("#reveal"); if(rv) rv.addEventListener("click",()=>answer("seen"));
  stage.querySelectorAll(".dot").forEach(b=>b.addEventListener("click",()=>go(+b.dataset.k)));
  $("#prev").addEventListener("click",()=>go(S.i-1));
  $("#next").addEventListener("click",()=>last?finish():go(S.i+1));
  const cur=stage.querySelector(".dot.cur"); if(cur&&cur.scrollIntoView&&0) cur.scrollIntoView({block:"nearest"});
}
function answer(l){const q=byId[S.order[S.i]]; if(S.ans[q.id]) return; S.ans[q.id]=l; if(S.skip) S.skip=S.skip.filter(x=>x!==q.id); logRun(S); save(); Cloud.record(q.id,l,grade(q,l)==="r"); render(); const r=stage.querySelector(".result"); if(r&&r.scrollIntoView) r.scrollIntoView({block:"nearest",behavior:"smooth"})}
function go(k){if(k<0||k>=S.order.length)return;S.i=k;save();render();window.scrollTo({top:0})}

function finish(){
  if(logRun(S)) save();
  const c=counts(), n=S.order.length, graded=c.r+c.w, fin=c.d===n;
  const missed=S.order.filter(id=>grade(byId[id],S.ans[id])==="w");
  const unans=S.order.filter(id=>!S.ans[id]);
  let by="";
  if(S.set==="all"){
    by="<table><tr><th>Lecture</th><th>Right</th></tr>"+LECS.map(l=>{
      const ids=S.order.filter(id=>byId[id].lec===l.no), g=ids.filter(id=>{const x=grade(byId[id],S.ans[id]);return x==="r"||x==="w"}), r=g.filter(id=>grade(byId[id],S.ans[id])==="r").length;
      return `<tr><td>${l.no} ${l.title}</td><td>${g.length?r+" / "+g.length:"not answered"}</td></tr>`}).join("")+"</table>";
  }
  const pct=graded?Math.round(c.r/graded*100):0;
  const msg=!graded?"Nothing answered yet.":pct>=85?"Strong. Keep this one warm.":pct>=60?"Solid base. The missed ones are where the marks are.":"Good that you found this out now. Go again on the missed ones.";
  stage.innerHTML=`<div class="done">
    <span class="chip">${titleOf(S.set)}</span>
    <div class="score">${c.r}<span style="font-size:.45em"> / ${graded}</span></div>
    <p style="font-size:20px;margin:8px 0 0"><strong>${pct}%</strong> right. ${msg}</p>
    ${unans.length?`<p>${unans.length} not answered yet.</p>`:""}${by}
    ${histHTML(S.set,fin)}
    <div class="btns">
      ${missed.length?`<button class="btn dark" id="retry">Retry the ${missed.length} I missed</button>`:""}
      ${unans.length?`<button class="btn" id="back">Back to the unanswered</button>`:""}
      <button class="btn${missed.length||unans.length?"":" dark"}" id="again">Retake from zero</button>
      <a class="btn" href="#practice">Pick another set</a>
    </div>
    <p class="hnote">${fin?"Retake from zero starts a blank run. This score stays in your history.":"Retaking now drops this unfinished run. Only finished runs go into your history."}</p></div>`;
  window.scrollTo({top:0});
  const m=$("#retry"); if(m) m.addEventListener("click",()=>{ // retry set: same pool, only the missed, saved under the same key
    const keep=Object.assign({},S.ans); missed.forEach(id=>delete keep[id]);
    S.order=store.get("b33.shuffle")!==false?shuffle(missed.concat(S.order.filter(id=>!missed.includes(id)))):missed.concat(S.order.filter(id=>!missed.includes(id)));
    S.ans=keep; S.skip=(S.skip||[]).concat(missed); S.i=0; save(); render(); window.scrollTo({top:0});
  });
  const b=$("#back"); if(b) b.addEventListener("click",()=>{S.i=S.order.indexOf(unans[0]);save();render();window.scrollTo({top:0})});
  retakeBtn($("#again"),S.set,!fin,"Tap again: drops this unfinished run");
}

/* keyboard */
document.addEventListener("keydown",e=>{
  if(!S||e.metaKey||e.ctrlKey||e.altKey||/INPUT|TEXTAREA/.test((e.target||{}).tagName||"")) return;
  const q=byId[S.order[S.i]]; if(!q||!stage.querySelector(".qcard")) return;
  const k=e.key;
  if(/^[a-hA-H]$/.test(k)&&q.kind!=="short"&&q.opts.some(o=>o[0]===k.toUpperCase())) answer(k.toUpperCase());
  else if(k==="ArrowRight"||k==="Enter"){ if(S.ans[q.id]||k==="ArrowRight"){e.preventDefault();const nx=$("#next");nx&&nx.click()} else if(q.kind==="short"){const r=$("#reveal");r&&r.click()} }
  else if(k==="ArrowLeft"){const p=$("#prev");p&&!p.disabled&&p.click()}
});

/* every answer on this device, handed to the account when someone signs in */
Cloud.collect=function(){const m={};
  [...LECS.map(l=>l.no),"all"].forEach(set=>{const st=store.get(KEY(set)); if(!st||!st.ans) return;
    Object.keys(st.ans).forEach(id=>{const q=byId[id]; if(!q) return; const pk=st.ans[id], ok=grade(q,pk)==="r"; if(!m[id]||(ok&&!m[id].ok)) m[id]={q:id,pick:pk,ok}})});
  return Object.values(m)};
Cloud.collectAttempts=()=>store.get(AKEY)||[];
/* signing in or out, or answers arriving from another device: refresh what is on screen */
Cloud.onChange(t=>{ if(t!=="data"||!window.__routed) return;
  if(S){ if(stage.querySelector(".qcard")){seed(S);save();render()} }
  else if(!PRAC.hidden) home(); });

/* router: only plain #names, so it works inside the artifact viewer */
const HOME=$("#homeView"), PRAC=$("#practiceView"), DLG=$("#dlg");
function route(){
  const h=location.hash.slice(1), m=h.match(/^set-(all|\d{3})$/), rt=h.match(/^retake-(all|\d{3})$/);
  if(DLG&&DLG.open) DLG.close();
  if(rt&&(rt[1]==="all"||LECS.some(l=>l.no===rt[1]))){HOME.hidden=true;PRAC.hidden=false;window.scrollTo(0,0);retake(rt[1]);try{history.replaceState(null,"",location.pathname+location.search+"#set-"+rt[1])}catch(e){}return}
  if(m&&(m[1]==="all"||LECS.some(l=>l.no===m[1]))){HOME.hidden=true;PRAC.hidden=false;window.scrollTo(0,0);return start(m[1],false)}
  if(h==="practice"){HOME.hidden=true;PRAC.hidden=false;window.scrollTo(0,0);return home()}
  S=null;PRAC.hidden=true;HOME.hidden=false;document.title="Block 3.3 \u00b7 Life Cycle 2";
  const t=h&&document.getElementById(h); if(t) t.scrollIntoView(); else window.scrollTo(0,0);
}
window.addEventListener("hashchange",route);
/* always open at the top: stop the browser restoring an old scroll position on reload or back */
try{history.scrollRestoration="manual"}catch(e){}
window.addEventListener("pageshow",e=>{if(e.persisted)route()});
/* a tab reopened on a stale section address (#weeks, #updates...) still opens at the top; practice addresses are kept */
{const first=location.hash.slice(1); if(first&&!/^(set-(all|\d{3})|practice)$/.test(first)){try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}}}
route(); window.__routed=true;
if(!location.hash) window.scrollTo(0,0);
window.addEventListener("load",()=>{if(!location.hash) window.scrollTo(0,0)});
})();
