"use strict";
// Unsaved work is kept in this browser and offered again at the next start, as in QuickerBridge.

const AUTOSAVE='qp-autosave-v1';
const store=run=>{try{return run(localStorage);}catch{return null;/* storage blocked */}};
let found=null;
// The last valid state only: a value being typed is not worth restoring.
function autosave(){
  if(!isDirty())store(s=>s.removeItem(AUTOSAVE));
  else if(check().ok)store(s=>s.setItem(AUTOSAVE,JSON.stringify({project,when:new Date().toISOString()})));
}
function findAutosave(){
  const raw=store(s=>s.getItem(AUTOSAVE));if(!raw)return;
  try{const entry=JSON.parse(raw);if(PileEngine.validate(entry.project).ok)found=entry;}catch{/* unreadable: ignored */}
  if(!found)store(s=>s.removeItem(AUTOSAVE));
}
function renderRestore(){
  const bar=$('#restore-bar');bar.classList.toggle('hidden',!found);if(!found)return;
  const when=new Date(found.when).toLocaleString(locale(),{dateStyle:'medium',timeStyle:'short'});
  bar.innerHTML=`<span class="rb-text"><b>${L('Modèle non enregistré retrouvé','Unsaved model found')}</b><small>${esc(found.project.name||'QuickerPile')}, ${L('dernière modification','last change')} : ${when}</small></span><span class="rb-actions"><button type="button" id="restore-do">${L('Restaurer','Restore')}</button><button type="button" id="restore-ignore">${L('Ignorer','Dismiss')}</button></span>`;
}
async function restore(){
  if(!await mayReplace())return;
  const next=found.project;found=null;renderRestore();openProject({name:'',...next});savedText='';autosave();syncButtons();
}
function dismiss(){found=null;renderRestore();autosave();}
