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

/* ---------- views ---------- */
function home(){
  S=null; document.title="Practice · Block 3.3";
  const rows=LECS.map(l=>{
    const st=store.get(KEY(l.no)), rem=Cloud.remoteAns(); const done=l.questions.filter(q=>{const id=l.no+"."+q.n;return (st&&st.ans[id])||rem[id]}).length, n=l.questions.length;
    return `<button class="set" data-set="${l.no}" style="--c:${COL[l.no]||"#ffd27f"}">
      <span class="no">${l.no}</span>
      <span><b>${l.title}</b><small>${n} questions${done?` · ${done} done`:""}</small><span class="bar"><i style="width:${Math.round(done/n*100)}%"></i></span></span>
      <span class="go">${done&&done<n?"Resume":done?"Again":"Start"} →</span></button>`}).join("");
  const sa=store.get(KEY("all")), remA=Cloud.remoteAns(), dn=ALL.filter(q=>(sa&&sa.ans[q.id])||remA[q.id]).length;
  stage.innerHTML=`
   <span class="chip">Week 1 · Growth & Nutrition</span>
   <h1 class="big">Answer cold. Then see why.</h1>
   <p class="lead">Nothing is labelled above a question, so you work out what it is testing yourself. Tap an option and the key and the reasoning open straight away. Your progress stays on this device.</p>
   <div class="opts-row"><label class="toggle"><input type="checkbox" id="shuf" ${store.get("b33.shuffle")!==false?"checked":""}> Shuffle the questions</label></div>
   <div class="sets">
     <button class="set all" data-set="all"><span class="no" style="background:#fff">All</span>
       <span><b>Every lecture, mixed</b><small>${ALL.length} questions${dn?` · ${dn} done`:""}</small><span class="bar"><i style="width:${Math.round(dn/ALL.length*100)}%"></i></span></span>
       <span class="go">${dn&&dn<ALL.length?"Resume":dn?"Again":"Start"} →</span></button>
     ${rows}
   </div>`;
  stage.querySelectorAll(".set").forEach(b=>b.addEventListener("click",()=>{store.set("b33.shuffle",$("#shuf").checked);location.hash="#set-"+b.dataset.set}));
}

function start(set,fresh,only){
  const pool=poolOf(set); if(!pool.length) return home();
  let st=fresh?null:store.get(KEY(set));
  if(st&&(!Array.isArray(st.order)||st.order.some(id=>!byId[id]))) st=null;
  if(!st){
    const base=only||pool.map(q=>q.id);
    st={set,order:store.get("b33.shuffle")!==false?shuffle(base):base,ans:{},i:0};
  }
  S=st; S.set=set; seed(S); save(); document.title=titleOf(set)+" · Practice";
  S.i=Math.min(S.i||0,S.order.length-1);
  render();
}
const save=()=>store.set(KEY(S.set),S);
const counts=()=>{let r=0,w=0,s=0;S.order.forEach(id=>{const g=grade(byId[id],S.ans[id]);if(g==="r")r++;else if(g==="w")w++;else if(g==="s")s++});return{r,w,s,d:r+w+s}};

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
   <p class="hint">Keys: A to ${q.opts[q.opts.length-1][0]} answer · → next · ← previous</p>`;
  stage.querySelectorAll(".opt").forEach(b=>b.addEventListener("click",()=>answer(b.dataset.l)));
  const rv=$("#reveal"); if(rv) rv.addEventListener("click",()=>answer("seen"));
  stage.querySelectorAll(".dot").forEach(b=>b.addEventListener("click",()=>go(+b.dataset.k)));
  $("#prev").addEventListener("click",()=>go(S.i-1));
  $("#next").addEventListener("click",()=>last?finish():go(S.i+1));
  const cur=stage.querySelector(".dot.cur"); if(cur&&cur.scrollIntoView&&0) cur.scrollIntoView({block:"nearest"});
}
function answer(l){const q=byId[S.order[S.i]]; if(S.ans[q.id]) return; S.ans[q.id]=l; if(S.skip) S.skip=S.skip.filter(x=>x!==q.id); save(); Cloud.record(q.id,l,grade(q,l)==="r"); render(); const r=stage.querySelector(".result"); if(r&&r.scrollIntoView) r.scrollIntoView({block:"nearest",behavior:"smooth"})}
function go(k){if(k<0||k>=S.order.length)return;S.i=k;save();render();window.scrollTo({top:0})}

function finish(){
  const c=counts(), n=S.order.length, graded=c.r+c.w;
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
    <div class="btns">
      ${missed.length?`<button class="btn dark" id="retry">Retry the ${missed.length} I missed</button>`:""}
      ${unans.length?`<button class="btn" id="back">Back to the unanswered</button>`:""}
      <button class="btn" id="again">Start over</button>
      <a class="btn" href="#practice">Pick another set</a>
    </div></div>`;
  window.scrollTo({top:0});
  const m=$("#retry"); if(m) m.addEventListener("click",()=>{ // retry set: same pool, only the missed, saved under the same key
    const keep=Object.assign({},S.ans); missed.forEach(id=>delete keep[id]);
    S.order=store.get("b33.shuffle")!==false?shuffle(missed.concat(S.order.filter(id=>!missed.includes(id)))):missed.concat(S.order.filter(id=>!missed.includes(id)));
    S.ans=keep; S.skip=(S.skip||[]).concat(missed); S.i=0; save(); render(); window.scrollTo({top:0});
  });
  const b=$("#back"); if(b) b.addEventListener("click",()=>{S.i=S.order.indexOf(unans[0]);save();render();window.scrollTo({top:0})});
  $("#again").addEventListener("click",()=>{store.del(KEY(S.set));start(S.set,true)});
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
/* signing in or out, or answers arriving from another device: refresh what is on screen */
Cloud.onChange(t=>{ if(t!=="data"||!window.__routed) return;
  if(S){ if(stage.querySelector(".qcard")){seed(S);save();render()} }
  else if(!PRAC.hidden) home(); });

/* router: only plain #names, so it works inside the artifact viewer */
const HOME=$("#homeView"), PRAC=$("#practiceView"), DLG=$("#dlg");
function route(){
  const h=location.hash.slice(1), m=h.match(/^set-(all|\d{3})$/);
  if(DLG&&DLG.open) DLG.close();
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
