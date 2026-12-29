"use strict";
// State, analysis worker, files, undo and events.

let project,caseIndex=0,inputPanel='pile',view='diagrams',station=0,inspection=2;
let result=null,mesh=null,running=false,stale=true,all=[],meshes=[],solvedText='',opened=EXAMPLES[0],savedText='';
const pendingText=new Map(); // tables being typed that cannot be read yet: path → {text, message}
const engineReady=()=>PileEngine.setLanguage(lang);

function check(){
  const errors=[...pendingText.entries()].map(([path,item])=>`${pendingLabel(path)} : ${item.message}`);
  return errors.length?{ok:false,errors}:PileEngine.validate(project);
}
function pendingLabel(path){
  if(path==='L')return L('Longueur L','Length L');if(path==='free')return L('Longueur libre','Free length');
  if(path.includes('momentCurve'))return L('Loi moment-courbure','Moment-curvature law');
  if(path.includes('soilMovement'))return `${L('Mouvement du sol','Soil movement')}, ${project.cases[path.split('.')[1]].name}`;
  return `${L('Courbe p-y','p-y curve')}, ${project.layers[path.split('.')[1]].name}`;
}

// ---- Analysis: one worker, restarted when a newer change makes its work useless ----
let worker=null,ticket=0,timer=0;
function engineWorker(){
  if(worker)return worker;
  const tags=$$('script[data-engine]'),body=tags[0].src?`importScripts(${tags.map(t=>JSON.stringify(t.src)).join(',')});`:tags.map(t=>t.textContent).join('\n');
  const url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}));worker=new Worker(url);URL.revokeObjectURL(url);
  return worker;
}
let working=false;
function solveInWorker(index,n){
  if(working){worker.terminate();worker=null;}
  working=true;const id=++ticket;
  return new Promise((resolve,reject)=>{
    const w=engineWorker();
    w.onmessage=({data})=>{if(data.id!==id)return;working=false;data.error?reject(Error(data.error)):resolve(data.result);};
    w.onerror=event=>{working=false;worker=null;reject(Error(event.message||L('Le moteur de calcul n’a pas démarré.','The analysis engine did not start.')));};
    w.postMessage({id,project,caseIndex:index,n,language:lang});
  });
}
function setStatus(text,busy=false){$('#status').textContent=text;$('#status').classList.toggle('busy',busy);}
function showErrors(errors){
  $('#error').innerHTML=errors.length===1?esc(errors[0]):`<ul>${errors.slice(0,6).map(e=>`<li>${esc(e)}</li>`).join('')}</ul>`;
  $('#error').classList.toggle('hidden',!errors.length);
}
// Every case is solved, the displayed one first, then checked with twice as many elements.
// all[i] is {result} or {error}; both lists are kept until something that matters changes.
let run=0;
const calculationText=()=>JSON.stringify([lang,{...project,name:'',author:'',date:'',comment:'',cases:project.cases.map(c=>({...c,name:''}))}]);
function analyse(){
  clearTimeout(timer);const checked=check();
  if(!checked.ok){
    run++;all=[];meshes=[];solvedText='';result=mesh=null;running=false;if(working){worker.terminate();worker=null;working=false;}
    showErrors(checked.errors);setStatus(L('Données à corriger','Input to correct'));renderResults();syncButtons();return;
  }
  const text=calculationText();
  if(text!==solvedText){all=[];meshes=[];solvedText=text;run++;solveAll(run);}
  showCase();
}
function nextJob(){
  const order=[caseIndex,...project.cases.keys()];
  let i=order.find(k=>!all[k]);if(i!==undefined)return {i,n:project.n};
  i=project.n>200?undefined:order.find(k=>all[k].result&&meshes[k]===undefined);
  return i===undefined?null:{i,n:2*project.n,check:true};
}
async function solveAll(id){
  for(let job;id===run&&(job=nextJob());){
    let solved=null,message='';
    try{solved=await solveInWorker(job.i,job.n);}catch(error){message=error.message;}
    if(id!==run)return;
    // The finer mesh is a check: its failure must not hide the results.
    if(job.check)meshes[job.i]=solved&&meshGap(all[job.i].result,solved,job.n);
    else all[job.i]=solved?{result:solved}:{error:message};
    if(job.i===caseIndex)job.check?showMesh():showCase();else if(view==='cases'&&!job.check)renderCases();
    syncButtons();
  }
}
function meshGap(r,fine,n){
  const gap=(a,b)=>Math.abs(a-b)<1e-12?0:100*Math.abs(a-b)/Math.max(Math.abs(a),Math.abs(b));
  return {n,max:Math.max(gap(r.y0,fine.y0),gap(r.theta0,fine.theta0),gap(r.maxM.value,fine.maxM.value),gap(r.maxV.value,fine.maxV.value))};
}
function showMesh(){mesh=meshes[caseIndex]||null;renderChecks();}
function showCase(){
  const entry=all[caseIndex];mesh=meshes[caseIndex]||null;
  if(!entry){running=stale=true;syncButtons();setStatus(L('Calcul…','Analysing…'),true);return;}
  running=stale=false;result=entry.result||null;
  showErrors(entry.error?entry.error.split('\n'):[]);renderResults();syncButtons();
  setStatus(result?L(`${result.iterations} itérations`,`${result.iterations} iterations`):L('Pas de solution','No solution'));
}

// ---- Changes, undo, files ----
const projectText=()=>JSON.stringify(project);
let past=[],future=[],lastText='';
function changed(now=false){
  stale=true;renderBand();syncButtons();clearTimeout(timer);
  timer=setTimeout(()=>{remember();autosave();analyse();},now?0:250);
}
function remember(){
  if(pendingText.size)return;
  const text=projectText();if(text===lastText)return;
  past.push(lastText);if(past.length>100)past.shift();future=[];lastText=text;syncButtons();
}
function travel(from,to){
  if(!from.length)return;
  to.push(lastText);lastText=from.pop();project=JSON.parse(lastText);pendingText.clear();
  caseIndex=Math.min(caseIndex,project.cases.length-1);renderInputs();syncButtons();autosave();analyse();
}
const undo=()=>{clearTimeout(timer);remember();travel(past,future);},redo=()=>travel(future,past);
const isDirty=()=>pendingText.size>0||projectText()!==savedText;
function syncButtons(){
  $('#undo').disabled=!past.length;$('#redo').disabled=!future.length;
  $('#dirty-state').textContent=isDirty()?L('Modifié, non enregistré','Modified, not saved'):'';
  $('#export-springs').disabled=!result||stale;
  ['report','export-csv'].forEach(id=>{$(`#${id}`).disabled=!casesReady()||!solvedCases().length;});
}
function openProject(next,source=null){
  project=next;opened=source;caseIndex=0;station=0;inspection=Math.min(2,embedded());pendingText.clear();
  if(source)inputPanel=source.panel;
  past=[];future=[];lastText=savedText=projectText();
  renderInputs();$('#input-content').scrollTop=0;syncButtons();analyse();
}
// Unsaved changes are kept unless the user agrees to lose them.
async function mayReplace(){
  if(!isDirty())return true;
  const dialog=$('#replace-dialog');dialog.returnValue='cancel';dialog.showModal();
  await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
  return dialog.returnValue==='save'?saveProject():dialog.returnValue==='discard';
}
const fileName=()=>(project.name||'QuickerPile').replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,80);
function saveProject(){
  if(pendingText.size){showErrors(check().errors);return false;}
  download(`${fileName()}.quickerpile.json`,JSON.stringify(project,null,2)+'\n','application/json');savedText=projectText();autosave();syncButtons();return true;
}
// Two fields of the development versions, removed when they hold their usual value.
function upgrade(candidate){
  for(const l of Array.isArray(candidate?.layers)?candidate.layers:[]){
    if(l?.clayCurve==='continuous')delete l.clayCurve;
    if(l?.reeseCoefficients==='manual')delete l.reeseCoefficients;
  }
  return candidate;
}
async function openFile(file){
  let candidate;
  try{if(file.size>2e6)throw Error();candidate=upgrade(JSON.parse(await file.text()));}
  catch{showErrors([L(`« ${file.name} » n’est pas un projet QuickerPile.`,`“${file.name}” is not a QuickerPile project.`)]);return;}
  const checked=PileEngine.validate(candidate);
  if(!checked.ok){showErrors([L(`« ${file.name} » n’a pas été ouvert.`,`“${file.name}” was not opened.`),...checked.errors]);return;}
  if(await mayReplace()){openProject({name:'',...candidate});autosave();}
}

// ---- Language ----
function translate(){
  engineReady();document.documentElement.lang=lang;
  $$('[data-en]').forEach(el=>{el.dataset.fr??=el.textContent;el.textContent=el.dataset[lang];});
  $$('[data-en-label]').forEach(el=>{el.dataset.frLabel??=el.getAttribute('aria-label');const text=lang==='fr'?el.dataset.frLabel:el.dataset.enLabel;el.setAttribute('aria-label',text);if(el.hasAttribute('title'))el.title=text;});
  document.title=L('QuickerPile – Pieux chargés latéralement','QuickerPile – Laterally loaded piles');
  $$('.language button').forEach(b=>{const on=b.dataset.lang===lang;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
  $('#release-date').textContent=`${L('Mise à jour','Updated')} ${QP_META.date}`;
  $('#examples-list').innerHTML=EXAMPLES.map(e=>`<button type="button" role="menuitem" data-example="${e.id}"><span class="mi-text"><b>${e.title()}</b><small>${e.sub()}</small></span></button>`).join('');
  $('#method-view').innerHTML=methodHtml();renderRestore();
}
function setLanguage(next){
  if(next===lang)return;
  const untouched=opened&&!isDirty();lang=next;try{localStorage.setItem('qp-language',lang);}catch{/* storage blocked */}
  translate();
  if(untouched){const keep={caseIndex,station,inputPanel};project=opened.build();lastText=savedText=projectText();past=[];future=[];({caseIndex,station,inputPanel}=keep);}
  renderInputs();syncButtons();analyse();
}

// ---- Events ----
function togglePanel(){
  const hidden=document.body.classList.toggle('focus-results'),b=$('#panel-toggle');
  b.setAttribute('aria-expanded',String(!hidden));renderView();
}
const ACTIONS={
  undo,redo,'open-project':()=>$('#project-file').click(),'save-project':saveProject,'panel-toggle':togglePanel,
  report:()=>download(`${fileName()}-${L('rapport','report')}.html`,reportHtml(),'text/html'),
  'export-csv':()=>download(`${fileName()}-${L('resultats','results')}.csv`,PileExport.buildResultCsv(solvedCases().map(({i,r})=>({item:project.cases[i],result:r}))),'text/csv'),
  'export-springs':()=>{try{download(`${fileName()}-${L('ressorts','springs')}.csv`,PileExport.buildSpringCsv(project,result),'text/csv');}catch(error){showErrors([error.message]);}},
  'method-open':()=>$('#method-dialog').showModal(),'method-close':()=>$('#method-dialog').close(),
  'restore-do':restore,'restore-ignore':dismiss,
  reset:async()=>{if(await mayReplace()){openProject(EXAMPLES[0].build(),EXAMPLES[0]);autosave();}},
};
document.addEventListener('click',async event=>{
  const b=event.target.closest('button');
  if(b?.classList.contains('menu-button')){toggleMenu(b.closest('.qb-menu'));return;}
  closeMenus();
  if(event.target.id==='method-dialog'){event.target.close();return;}
  const row=event.target.closest('tr[data-station]');
  if(row&&result){station=result.nodes[row.dataset.station].z;view='diagrams';renderView();return;}
  if(!b||b.disabled)return;
  if(ACTIONS[b.id])return ACTIONS[b.id]();
  if(b.dataset.lang)return setLanguage(b.dataset.lang);
  if(b.dataset.example){const source=EXAMPLES.find(e=>e.id===b.dataset.example);if(await mayReplace()){openProject(source.build(),source);autosave();}return;}
  if(b.dataset.panel){inputPanel=b.dataset.panel;renderInputs();$('#input-content').scrollTop=0;return;}
  if(b.dataset.view){view=b.dataset.view;renderView();return;}
  if(b.dataset.case){caseIndex=Number(b.dataset.case);if(view==='cases')view='diagrams';if(inputPanel==='cases'){project.cases.forEach((_,i)=>{openGroups[`case${i}`]=i===caseIndex;});renderInputs();}renderBand();analyse();return;}
  if(b.dataset.action)onAction(b);
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.id==='project-name'){project.name=el.value;changed();return;}
  if(el.id==='station-slider'){station=Number(el.value);renderCursor();return;}
  if(el.id==='inspect-slider'){inspection=Number(el.value);renderCurve();return;}
  if(el.id==='station'||el.id==='inspect-depth'){
    const value=parseNumber(el.value);if(!Number.isFinite(value))return;
    if(el.id==='station'){station=value;renderCursor();}else{inspection=value;renderCurve();}
    return;
  }
  if(el.closest('#input-content'))onInput(el);
});
document.addEventListener('change',event=>{
  const el=event.target;
  if(el.id==='project-file'){const file=el.files[0];el.value='';if(file)openFile(file);}
});
document.addEventListener('focusin',event=>{if(event.target.classList?.contains('qb-num'))event.target.select();});
document.addEventListener('focusout',event=>{
  const el=event.target;
  if(['L','free'].includes(el.dataset?.path))lengthStart=null;
  if(el.classList?.contains('qb-num')){const value=el.id?null:checkInput(el);if(Number.isFinite(value))el.value=inputText(value);else if(el.id==='station')el.value=inputText(Number(station.toFixed(2)));else if(el.id==='inspect-depth')el.value=inputText(Number(inspection.toFixed(2)));}
});
document.addEventListener('toggle',event=>{
  const d=event.target;if(!d.matches?.('details.input-group')||!d.isConnected)return;openGroups[d.dataset.group]=d.open;
},true);
document.addEventListener('keydown',event=>{
  const el=event.target,key=event.key,command=event.ctrlKey||event.metaKey;
  const menu=el.closest?.('.qb-menu');
  if(menu){
    if(key==='Escape'){closeMenus();menu.querySelector('.menu-button').focus();return;}
    if(key==='ArrowDown'||key==='ArrowUp'){
      event.preventDefault();if(!menu.classList.contains('open')){toggleMenu(menu,true);return;}
      const items=menuItems(menu),i=items.indexOf(document.activeElement);items[(i+(key==='ArrowDown'?1:-1)+items.length)%items.length].focus();return;
    }
  }
  if(el.getAttribute?.('role')==='tab'&&['ArrowLeft','ArrowRight','Home','End'].includes(key)){
    const list=el.parentElement,tabs=[...list.querySelectorAll('[role="tab"]')],i=tabs.indexOf(el);event.preventDefault();
    const next=key==='Home'?0:key==='End'?tabs.length-1:(i+(key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].click();tabs[next].focus();return;
  }
  if(key==='Enter'&&el.classList?.contains('qb-num')){el.blur();return;}
  if(!command||document.querySelector('dialog[open]'))return;
  const letter=key.toLowerCase();
  if(letter==='s'){event.preventDefault();saveProject();}
  else if(letter==='o'){event.preventDefault();$('#project-file').click();}
  else if(letter==='z'||letter==='y'){if(el.tagName==='TEXTAREA')return;event.preventDefault();letter==='y'||event.shiftKey?redo():undo();}
});
// The pointer moves the station on the diagrams.
let frame=0;
$('#profiles').addEventListener('pointermove',event=>{
  const svg=event.target.closest('[data-plot]');if(!svg||!result||frame)return;
  const box=svg.getBoundingClientRect(),y=event.clientY-box.top;
  frame=requestAnimationFrame(()=>{frame=0;station=(y-PLOT_TOP)/(box.height-PLOT_TOP-PLOT_BOTTOM)*project.L;renderCursor();});
});
let resizeTimer=0,lastWidth=0;
new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{const size=$('.results').clientWidth*1e4+innerHeight;if(size!==lastWidth){lastWidth=size;if(result)renderView();}},80);}).observe(document.body);
window.addEventListener('beforeunload',event=>{if(isDirty())event.preventDefault();});

$('#release-version').textContent=`v${QP_META.version} · ${QP_META.author}`;
findAutosave();translate();
openProject(EXAMPLES[0].build(),EXAMPLES[0]);
