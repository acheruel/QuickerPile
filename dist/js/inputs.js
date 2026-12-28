"use strict";
// Input panel: pile, soils, loads, options. Every field carries the path of its value in the project.

const SOILS={
  clay:()=>L('Argile molle (Matlock)','Soft clay (Matlock)'),
  stiff_clay:()=>L('Argile raide, sans eau libre (Reese)','Stiff clay, no free water (Reese)'),
  iso_clay:()=>L('Argile ISO (essais DSS)','ISO clay (DSS tests)'),
  sand:()=>L('Sable API','API sand'),
  reese_sand:()=>L('Sable de Reese (1974)','Reese sand (1974)'),
  weak_rock:()=>L('Roche faible (Reese 1997)','Weak rock (Reese 1997)'),
  linear:()=>L('Ressort linéaire','Linear spring'),
  user:()=>L('Courbes p-y saisies','User p-y curves'),
};
const HEADS={
  free:()=>L('Libre','Free'),
  fixed:()=>L('Rotation imposée','Imposed rotation'),
  displacement:()=>L('Déplacement imposé','Imposed displacement'),
  clamped:()=>L('Déplacement et rotation imposés','Imposed displacement and rotation'),
};
const imposesY=item=>['displacement','clamped'].includes(item?.head);
const imposesRotation=item=>['fixed','clamped'].includes(item?.head);
// Values a soil model needs when it is chosen for the first time.
const SOIL_DEFAULTS={
  stiff_clay:{suAvg:0},weak_rock:{qu:1000,Erm:100000,RQD:50,krm:.0001},
  iso_clay:{ocrTop:4,ocrBottom:4,plasticity:20,gap:'yes',teRatio:.9,alphaAvg:0,su0:0},
};

const openGroups={};
function field(path,label,value,unit='',{min,max,scale=1,title=''}={}){
  const limits=`${min===undefined?'':` data-min="${min}"`}${max===undefined?'':` data-max="${max}"`}`;
  return `<label class="field"${title?` title="${esc(title)}"`:''}><span>${label}</span><input class="qb-num" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="${path}" data-scale="${scale}"${limits} value="${esc(inputText(value*scale))}"><small class="unit">${unit}</small></label>`;
}
function choice(path,label,value,options){
  return `<label class="field select-field"><span>${label}</span><select data-path="${path}">${options.map(([key,name])=>`<option value="${key}"${key===value?' selected':''}>${esc(name)}</option>`).join('')}</select></label>`;
}
function textField(path,label,value,type='text'){return `<label class="field text-field"><span>${label}</span><input type="${type}" data-path="${path}" maxlength="200" value="${esc(value)}"></label>`;}
// Table of points typed or pasted as two columns.
function pairs(path,label,points,columns,scale=[1,1]){
  const draft=pendingText.get(path),rows=Math.min(12,Math.max(4,(points?.length||0)+1));
  return `<label class="pairs"><span>${label}</span><span class="pairs-head"><b>${columns[0]}</b><b>${columns[1]}</b></span><textarea data-pairs="${path}" data-scale="${scale.join(',')}" rows="${rows}" spellcheck="false"${draft?' class="num-err"':''}>${esc(draft?.text??pairsText(points,scale))}</textarea></label>`;
}
function group(id,title,meta,body,open=true){
  return `<details class="input-group" data-group="${id}"${(openGroups[id]??open)?' open':''}><summary><b>${title}</b><span class="group-meta">${meta}</span></summary><div class="group-body">${body}</div></details>`;
}
const help=text=>`<p class="help">${text}</p>`;
const addButton=(action,text,data='')=>`<button type="button" class="add-button" data-action="${action}" ${data}>${text}</button>`;
const linkButton=(action,text,data='')=>`<button type="button" class="text-button" data-action="${action}" ${data}>${text}</button>`;
function nameRow(path,value,label,action,index,removable){
  const remove=L('Supprimer','Delete');
  return `<div class="card-head"><input type="text" data-path="${path}" maxlength="200" value="${esc(value)}" aria-label="${label}"><button type="button" class="icon-button" data-action="${action}" data-index="${index}" title="${remove}" aria-label="${remove} : ${esc(value)}"${removable?'':' disabled'}>×</button></div>`;
}

function sectionInertia(p=project){
  if(p.section==='custom')return p.I;
  return Math.PI/64*(p.D**4-(p.section==='tube'?(p.D-2*p.t)**4:0));
}
const sectionEI=(p=project)=>p.E*1e6*sectionInertia(p);
const stiffnessText=()=>`I = <b>${sci(sectionInertia())} m⁴</b><br>EI = <b>${fmt(sectionEI(),0)} kN·m²</b>`;

function bendingEditor(section,prefix){
  const at=prefix?prefix+'.':'',data=`data-section="${prefix}"`;
  if(!section.momentCurve)return addButton('enable-bending',L('Saisir une loi moment-courbure','Enter a moment-curvature law'),data);
  return pairs(at+'momentCurve',L('Loi moment-courbure','Moment-curvature law'),section.momentCurve,['κ (1/m)','M (kN·m)'])
    +field(at+'curveN',L('N de cette loi','N of this law'),section.curveN,'kN')
    +help(L('Loi symétrique, établie pour ce N, qui doit être aussi celui des cas de charge. Le calcul s’arrête au dernier point.','Symmetric law, established for this N, which must also be the N of the load cases. The analysis stops at the last point.'))
    +linkButton('clear-bending',L('Revenir à EI constant','Back to constant EI'),data);
}
function pilePanel(){
  const p=project,custom=p.section==='custom';
  const geometry=field('L',L('Longueur L','Length L'),p.L,'m',{min:.1,max:1000})
    +field('free',L('Longueur libre','Free length'),p.free,'m',{min:0,title:L('Hauteur de la tête au-dessus du terrain','Height of the head above the ground line')})
    +field('D',L('Diamètre D','Diameter D'),p.D,'m',{min:.01,max:100});
  const section=choice('section','Section',p.section,[['solid',L('Cercle plein','Solid circle')],['tube',L('Tube','Tube')],['custom',L('Inertie saisie','User inertia')]])
    +(p.section==='tube'?field('t',L('Épaisseur','Thickness'),p.t,'mm',{scale:1000,min:.1}):'')
    +(custom?field('I','I',p.I,'m⁴',{min:0}):'')
    +field('E','E',p.E,'GPa',{min:.01,max:1000})+`<div class="section-props" id="section-props">${stiffnessText()}</div>`
    +(custom?help(L('D reste la largeur de réaction du sol.','D remains the width of the soil reaction.')):'');
  const segments=p.sections?p.sections.map((s,i)=>`<div class="sub-card"><div class="sub-head"><b>${L('Tronçon','Segment')} ${i+1}</b><small>${inputText(s.top)} – ${inputText(s.bottom)} m</small>${p.sections.length>1?`<button type="button" class="icon-button" data-action="delete-section" data-index="${i}" aria-label="${L('Supprimer le tronçon','Delete segment')} ${i+1}">×</button>`:''}</div>`
      +(i<p.sections.length-1?field(`sections.${i}.bottom`,L('Bas, depuis la tête','Bottom, from the head'),s.bottom,'m',{min:0}):'')
      +field(`sections.${i}.EI`,'EI',s.EI,'kN·m²',{min:0})+bendingEditor(s,`sections.${i}`)+'</div>').join('')
      +addButton('add-section',L('Ajouter un tronçon','Add a segment'))+linkButton('clear-sections',L('Revenir à une rigidité constante','Back to constant stiffness'))
    :bendingEditor(p,'')+(p.momentCurve?'':addButton('enable-sections',L('Définir EI par tronçons','Define EI by segments')));
  const meta=p.sections?`${p.sections.length} ${L('tronçons','segments')}`:p.momentCurve?'M–κ':L('constante','constant');
  return group('geometry',L('Géométrie','Geometry'),`${L('fiche','embedded')} ${inputText(p.L-p.free)} m`,geometry)
    +group('section','Section','',section)
    +group('stiffness',L('Rigidité variable','Variable stiffness'),meta,segments,!!(p.sections||p.momentCurve));
}

function soilFields(l,at){
  const row=(key,fr,en,unit,options)=>field(`${at}.${key}`,L(fr,en),l[key]??0,unit,options);
  const strength=dss=>row('suTop',`Su${dss} en haut`,`Su${dss} at top`,'kPa',{min:.01})+row('suBottom',`Su${dss} en bas`,`Su${dss} at bottom`,'kPa',{min:.01});
  switch(l.type){
    case 'clay':return strength('')+row('eps50','ε₅₀','ε₅₀','',{min:.00001,max:.1})+row('J','J','J','',{min:.25,max:.5});
    case 'stiff_clay':return strength('')+row('eps50','ε₅₀','ε₅₀','',{min:.00001,max:.1})+row('suAvg','Su moyen au-dessus','Average Su above','kPa',{min:0,title:L('0 : intégré depuis le terrain. À saisir sous une couche non cohésive.','0: integrated from the ground line. Enter it below a cohesionless layer.')});
    case 'iso_clay':return strength(' DSS')+row('ocrTop','OCR en haut','OCR at top','',{min:.1,max:10})+row('ocrBottom','OCR en bas','OCR at bottom','',{min:.1,max:10})
      +row('plasticity','Ip','PI','%',{min:0,max:100})+row('teRatio','Su TE / Su DSS','Su TE / Su DSS','',{min:.1,max:1.5})
      +choice(`${at}.gap`,L('Décollement','Gapping'),l.gap,[['yes',L('Oui','Yes')],['no',L('Non','No')]])
      +row('alphaAvg','α moyen','Average α','',{min:0,max:1,title:L('0 : calculé. À saisir pour un profil mixte.','0: computed. Enter it for a mixed profile.')})
      +row('su0','Su DSS au terrain','Su DSS at ground','kPa',{min:0,title:L('0 : calculé. À saisir sous un sol non cohésif.','0: computed. Enter it below a cohesionless soil.')});
    case 'sand':case 'reese_sand':return row('phi','φ′','φ′','°',{min:20,max:45})+row('k','k','k','kN/m³',{min:.01});
    case 'weak_rock':return row('qu','qu','qu','kPa',{min:.01})+row('Erm','Erm','Erm','kPa',{min:.01})+row('RQD','RQD','RQD','%',{min:0,max:100})+row('krm','krm','krm','',{min:.00005,max:.0005});
    case 'linear':return row('k','K','K','kN/m²',{min:.01});
    default:return l.curves.map((c,j)=>`<div class="sub-card"><div class="sub-head"><b>${L('Courbe','Curve')} ${j+1}</b>${l.curves.length>2?`<button type="button" class="icon-button" data-action="delete-curve" data-layer="${at.split('.')[1]}" data-row="${j}" aria-label="${L('Supprimer la courbe','Delete curve')} ${j+1}">×</button>`:''}</div>${field(`${at}.curves.${j}.z`,L('Profondeur','Depth'),c.z,'m',{min:0})}${pairs(`${at}.curves.${j}.points`,'',c.points,['y (mm)','p (kN/m)'],[1000,1])}</div>`).join('')
      +addButton('add-curve',L('Ajouter une courbe','Add a curve'),`data-layer="${at.split('.')[1]}"`)
      +help(L('Interpolation entre les courbes, sans prolongement après leur dernier point.','Interpolated between the curves, not extended past their last point.'));
  }
}
function soilPanel(){
  const p=project;
  return group('ground',L('Terrain','Ground'),'',field('water',L('Profondeur de la nappe','Water table depth'),p.water,'m',{min:0})
      +choice('layering',L('Effet des couches','Layering effect'),p.layering||'none',[['none',L('Profondeur réelle','Actual depth')],['georgiadis',L('Profondeur équivalente (Georgiadis)','Equivalent depth (Georgiadis)')]]))
    +p.layers.map((l,i)=>group(`layer${i}`,`${L('Couche','Layer')} ${i+1}`,`${inputText(l.top)} – ${inputText(l.bottom)} m`,
      nameRow(`layers.${i}.name`,l.name,`${L('Nom de la couche','Name of layer')} ${i+1}`,'delete-layer',i,p.layers.length>1)
      +field(`layers.${i}.bottom`,L('Bas, depuis le terrain','Bottom, from ground'),l.bottom,'m',{min:0})
      +choice(`layers.${i}.type`,L('Modèle p-y','p-y model'),l.type,Object.entries(SOILS).map(([key,name])=>[key,name()]))
      +field(`layers.${i}.gammaDry`,L('γ au-dessus de la nappe','γ above water'),l.gammaDry,'kN/m³',{min:0,max:100})
      +field(`layers.${i}.gammaSat`,L('γ saturé','Saturated γ'),l.gammaSat,'kN/m³',{min:9.82,max:100})
      +soilFields(l,`layers.${i}`)
      +field(`layers.${i}.multiplier`,L('Multiplicateur de p','p-multiplier'),l.multiplier,'',{min:.01,max:10}))).join('')
    +addButton('add-layer',L('Ajouter une couche','Add a layer'),p.layers.length>=30?'disabled':'');
}

function casePanel(){
  return project.cases.map((c,i)=>{
    const at=`cases.${i}`,loads=c.distributed||[],motion=c.soilMovement||[],embedded=project.L-project.free;
    const body=nameRow(`${at}.name`,c.name,`${L('Nom du cas','Name of case')} ${i+1}`,'delete-case',i,project.cases.length>1)
      +choice(`${at}.head`,L('Tête','Head'),c.head,Object.entries(HEADS).map(([key,name])=>[key,name()]))
      +(imposesY(c)?field(`${at}.yHead`,L('Déplacement imposé','Imposed displacement'),c.yHead,'mm',{scale:1000}):field(`${at}.H`,L('Effort latéral H','Lateral load H'),c.H,'kN'))
      +(imposesRotation(c)?field(`${at}.thetaHead`,L('Rotation imposée','Imposed rotation'),c.thetaHead??0,'mrad',{scale:1000}):field(`${at}.M`,'Moment M',c.M,'kN·m'))
      +field(`${at}.N`,L('Effort axial N','Axial load N'),c.N??project.N??0,'kN',{title:L('Compression positive. Constant sur la hauteur, avec les effets du second ordre.','Compression positive. Constant along the pile, with second-order effects.')})
      +loads.map((q,j)=>`<div class="sub-card"><div class="sub-head"><b>${L('Charge répartie','Distributed load')} ${j+1}</b><button type="button" class="icon-button" data-action="delete-load" data-index="${i}" data-row="${j}" aria-label="${L('Supprimer la charge répartie','Delete distributed load')} ${j+1}">×</button></div>${field(`${at}.distributed.${j}.top`,L('Haut, depuis la tête','Top, from the head'),q.top,'m',{min:0})}${field(`${at}.distributed.${j}.bottom`,L('Bas','Bottom'),q.bottom,'m',{min:0})}${field(`${at}.distributed.${j}.qTop`,L('q en haut','q at top'),q.qTop,'kN/m')}${field(`${at}.distributed.${j}.qBottom`,L('q en bas','q at bottom'),q.qBottom,'kN/m')}</div>`).join('')
      +(motion.length?pairs(`${at}.soilMovement`,L('Mouvement du sol','Soil movement'),motion,[L('Profondeur (m)','Depth (m)'),'u (mm)'],[1,1000])
        +help(L(`Du terrain (0 m) à la pointe (${inputText(embedded)} m).`,`From the ground line (0 m) to the toe (${inputText(embedded)} m).`)):'')
      +`<div class="button-row"><button type="button" data-action="add-load" data-index="${i}">${L('Charge répartie','Distributed load')}</button>${motion.length?`<button type="button" data-action="clear-motion" data-index="${i}">${L('Retirer le mouvement','Remove movement')}</button>`:`<button type="button" data-action="add-motion" data-index="${i}">${L('Mouvement du sol','Soil movement')}</button>`}</div>`;
    return group(`case${i}`,`${L('Cas','Case')} ${i+1}`,esc(HEADS[c.head]?.()||''),body,i===caseIndex);
  }).join('')+addButton('add-case',L('Ajouter un cas','Add a case'),project.cases.length>=20?'disabled':'');
}

function optionPanel(){
  const p=project;
  return group('identity',L('Identification','Identification'),'',textField('author',L('Auteur','Author'),p.author||'')+textField('date','Date',p.date||'','date')
      +`<label class="pairs"><span>${L('Commentaire','Comment')}</span><textarea data-path="comment" rows="4" maxlength="5000">${esc(p.comment||'')}</textarea></label>`)
    +group('solver',L('Calcul','Solver'),`n = ${p.n}`,field('n',L('Éléments','Elements'),p.n,'',{min:4,max:400})+field('steps',L('Paliers de charge','Load steps'),p.steps,'',{min:1,max:100})
      +field('maxIterations',L('Itérations par palier','Iterations per step'),p.maxIterations,'',{min:1,max:300})+field('tolerance',L('Tolérance','Tolerance'),p.tolerance,'',{min:1e-10,max:1e-3})
      +field('regularization',L('Régularisation à l’origine','Regularization at the origin'),p.regularization,'y₅₀',{min:1e-8,max:.01,title:L('Rend finie la pente initiale des lois d’argile. Fraction de y₅₀.','Keeps the initial slope of the clay laws finite. Fraction of y₅₀.')}),false);
}

function renderInputs(){
  $('#project-name').value=project.name;
  $('#input-content').innerHTML={pile:pilePanel,soil:soilPanel,cases:casePanel,options:optionPanel}[inputPanel]();
  $$('#input-content .qb-num').forEach(checkInput);
  $$('[data-panel]').forEach(b=>{const on=b.dataset.panel===inputPanel;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;});
}

function setPath(path,value){
  const keys=path.split('.'),last=keys.pop();
  keys.reduce((object,key)=>object[key],project)[last]=value;
}
// Depths that were at the end of the pile, or at an interface, follow the value being edited.
function follow(path,before){
  const p=project,near=(a,b)=>Math.abs(a-b)<1e-9;
  const layer=/^layers\.(\d+)\.bottom$/.exec(path),segment=/^sections\.(\d+)\.bottom$/.exec(path);
  if(layer&&p.layers[+layer[1]+1])p.layers[+layer[1]+1].top=p.layers[layer[1]].bottom;
  if(segment&&p.sections[+segment[1]+1])p.sections[+segment[1]+1].top=p.sections[segment[1]].bottom;
  if(path!=='L'&&path!=='free')return;
  const toe=p.L-p.free,oldToe=before.L-before.free;
  if(!Number.isFinite(toe))return;
  if(near(p.layers.at(-1).bottom,oldToe))p.layers.at(-1).bottom=toe;
  if(p.sections&&near(p.sections.at(-1).bottom,before.L))p.sections.at(-1).bottom=p.L;
  for(const c of p.cases){
    if(c.distributed?.length&&near(c.distributed.at(-1).bottom,before.L))c.distributed.at(-1).bottom=p.L;
    if(c.soilMovement?.length&&near(c.soilMovement.at(-1)[0],oldToe))c.soilMovement.at(-1)[0]=toe;
  }
}
function setSoilType(layer,type){
  layer.type=type;
  for(const [key,value] of Object.entries(SOIL_DEFAULTS[type]||{}))layer[key]??=value;
  if(type==='user'&&!(layer.curves?.length>1)){
    const points=()=>[[0,0],[.01,100],[.1,200]];
    layer.curves=[{z:layer.top,points:points()},{z:layer.bottom,points:points()}];
  }
}
function setHead(item,head){
  item.head=head;
  if(imposesY(item)){item.yHead??=.005;item.H=0;}else delete item.yHead;
  if(imposesRotation(item)){item.thetaHead??=0;item.M=0;}else delete item.thetaHead;
}

function onInput(el){
  if(el.dataset.pairs){
    const path=el.dataset.pairs;
    try{setPath(path,parsePairs(el.value,el.dataset.scale.split(',').map(Number)));pendingText.delete(path);el.classList.remove('num-err');}
    catch(error){pendingText.set(path,{text:el.value,message:error.message});el.classList.add('num-err');}
    changed();return;
  }
  const path=el.dataset.path;if(!path)return;
  if(el.tagName==='SELECT'){
    const layer=/^layers\.(\d+)\.type$/.exec(path),head=/^cases\.(\d+)\.head$/.exec(path);
    if(layer){forgetPending(`layers.${layer[1]}.`);setSoilType(project.layers[layer[1]],el.value);}
    else if(head)setHead(project.cases[head[1]],el.value);
    else setPath(path,el.value);
    renderInputs();changed();$(`[data-path="${path}"]`)?.focus();return;
  }
  if(!el.classList.contains('qb-num')){setPath(path,el.value);changed();return;}
  const typed=checkInput(el),before={L:project.L,free:project.free};
  // An invalid entry keeps the old end depths, so that the next valid one still moves them.
  if(['L','free'].includes(path)&&!Number.isFinite(typed)){pendingText.set(path,{text:el.value,message:L('nombre attendu','number expected')});changed();return;}
  pendingText.delete(path);
  setPath(path,Number((typed/Number(el.dataset.scale)).toPrecision(12)));follow(path,before);
  const props=$('#section-props');if(props)props.innerHTML=stiffnessText();
  changed();
}
function forgetPending(prefix=''){for(const key of [...pendingText.keys()])if(key.startsWith(prefix))pendingText.delete(key);}

function onAction(b){
  const p=project,i=Number(b.dataset.index),j=Number(b.dataset.row);
  const target=b.dataset.section===undefined?null:b.dataset.section?p.sections[b.dataset.section.split('.')[1]]:p;
  const merge=(list,k)=>{if(k<list.length-1)list[k+1].top=list[k].top;else list[k-1].bottom=list[k].bottom;list.splice(k,1);};
  const split=list=>{const last=list.at(-1),next=clone(last);last.bottom=next.top=(last.top+last.bottom)/2;list.push(next);return [last,next];};
  switch(b.dataset.action){
    case 'enable-bending':target.momentCurve=defaultMomentCurve(target.EI||sectionEI());target.curveN=p.cases[caseIndex].N??p.N??0;break;
    case 'clear-bending':delete target.momentCurve;delete target.curveN;break;
    case 'enable-sections':{const EI=Number(sectionEI().toPrecision(6));p.sections=[{top:0,bottom:p.L,EI},];split(p.sections);break;}
    case 'add-section':split(p.sections);break;
    case 'delete-section':merge(p.sections,i);break;
    case 'clear-sections':delete p.sections;break;
    case 'add-layer':{
      const [upper,lower]=split(p.layers);
      for(const [top,bottom] of [['suTop','suBottom'],['ocrTop','ocrBottom']])if(Number.isFinite(upper[top]))upper[bottom]=lower[top]=(upper[top]+upper[bottom])/2;
      lower.name=`${L('Couche','Layer')} ${p.layers.length}`;break;
    }
    case 'delete-layer':merge(p.layers,i);break;
    case 'add-curve':{const l=p.layers[b.dataset.layer],last=clone(l.curves.at(-1));last.z+=1;l.curves.push(last);break;}
    case 'delete-curve':p.layers[b.dataset.layer].curves.splice(j,1);break;
    case 'add-case':p.cases.push({name:`${L('Cas','Case')} ${p.cases.length+1}`,H:100,M:0,head:'free',...(p.cases.at(-1).N!==undefined?{N:p.cases.at(-1).N}:{})});caseIndex=p.cases.length-1;break;
    case 'delete-case':p.cases.splice(i,1);caseIndex=Math.min(caseIndex>i?caseIndex-1:caseIndex,p.cases.length-1);break;
    case 'add-load':{const loads=p.cases[i].distributed??=[],top=loads.at(-1)?.bottom??0;if(top>=p.L)loads.at(-1).bottom=(loads.at(-1).top+p.L)/2;loads.push({top:loads.at(-1)?.bottom??0,bottom:p.L,qTop:5,qBottom:5});break;}
    case 'delete-load':p.cases[i].distributed.splice(j,1);if(!p.cases[i].distributed.length)delete p.cases[i].distributed;break;
    case 'add-motion':p.cases[i].soilMovement=[[0,.01],[p.L-p.free,0]];break;
    case 'clear-motion':delete p.cases[i].soilMovement;break;
    default:return;
  }
  forgetPending();renderInputs();changed(true);
}
