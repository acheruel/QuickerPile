"use strict";
// Results: case band, sketch, profiles along the depth, p-y curves and station table.

const QUANTITIES=[
  {key:'y',symbol:'y',scale:1000,unit:'mm',color:'#9d762e',ink:'#81601f',label:()=>L('Déplacement','Displacement')},
  {key:'theta',symbol:'θ',scale:1000,unit:'mrad',color:'#5d7684',ink:'#4c6472',label:()=>'Rotation'},
  {key:'M',symbol:'M',scale:1,unit:'kN·m',color:'#008378',ink:'#00766c',label:()=>'Moment'},
  {key:'V',symbol:'V',scale:1,unit:'kN',color:'#407dcc',ink:'#3567ad',label:()=>L('Effort tranchant','Shear')},
  {key:'p',symbol:'p',scale:1,unit:'kN/m',color:'#7a5bb5',ink:'#6d5aa8',label:()=>L('Réaction du sol','Soil reaction')},
];
const PLOT_TOP=34,PLOT_BOTTOM=14;
const layerAt=depth=>project.layers.find(l=>depth>=l.top-1e-10&&depth<l.bottom-1e-10)||project.layers.at(-1);
const embedded=()=>project.L-project.free;
const placeholder=()=>`<p class="empty">${running?L('Calcul en cours…','Analysis in progress…'):L('Corriger les données pour obtenir les résultats.','Correct the input to get the results.')}</p>`;

function renderBand(){
  $('#case-band').innerHTML=project.cases.map((c,i)=>`<button type="button" data-case="${i}" aria-pressed="${i===caseIndex}"${i===caseIndex?' class="active"':''}>${esc(c.name||`${L('Cas','Case')} ${i+1}`)}</button>`).join('');
  const c=project.cases[caseIndex],N=c.N??project.N??0,sum=(c.distributed||[]).reduce((a,q)=>a+(q.qTop+q.qBottom)/2*(q.bottom-q.top),0);
  $('#load-caption').textContent=[
    imposesY(c)?`y = ${fmtAuto(c.yHead*1000)} mm`:`H = ${fmtAuto(c.H)} kN`,
    imposesRotation(c)?`θ = ${fmtAuto((c.thetaHead||0)*1000)} mrad`:`M = ${fmtAuto(c.M)} kN·m`,
    ...(N?[`N = ${fmtAuto(N)} kN`]:[]),...(sum?[`Σq = ${fmtAuto(sum)} kN`]:[]),...(c.soilMovement?.length?[L('sol en mouvement','moving soil')]:[]),
  ].join('   ');
  $('#structure-name').textContent=project.name;
}
function renderMetrics(){
  const r=result,at=z=>`${L('à','at')} z = ${fmt(z)} m`;
  $('#metrics').innerHTML=[
    [L('Déplacement en tête','Head displacement'),r?.y0*1000,'mm'],
    [L('Rotation en tête','Head rotation'),r?.theta0*1000,'mrad'],
    [L('Moment max |M|','Max |M|'),r?.maxM.value,'kN·m',r&&at(r.maxM.z),r?.section?.limit&&`${demandText(r)} ${L('de','of')} Mr`],
    [L('Effort tranchant max |V|','Max |V|'),r?.maxV.value,'kN',r&&at(r.maxV.z)],
  ].map(([label,value,unit,where,share])=>`<div class="metric"><div class="metric-label">${label}${share?`<span>${share}</span>`:''}</div><div class="metric-value">${fmtAuto(value)} <small>${unit}</small></div><div class="metric-location">${r&&where||''}</div></div>`).join('');
}
function checkItems(){
  if(!result)return [];
  const r=result,item=project.cases[caseIndex],gap=100*Math.max(Math.abs(r.forceError),Math.abs(r.momentError)),items=[];
  if(imposesY(item))items.push([L('Réaction H en tête','Head reaction H'),`${fmtAuto(r.reactionH)} kN`]);
  if(imposesRotation(item))items.push([L('Réaction M en tête','Head reaction M'),`${fmtAuto(r.headReaction)} kN·m`]);
  items.push([L('Écart d’équilibre','Equilibrium gap'),gap<.001?`< ${fmt(.001,3)} %`:`${fmt(gap,3)} %`,gap>.1]);
  if(mesh)items.push([L(`Écart avec ${mesh.n} éléments`,`Difference with ${mesh.n} elements`),`${fmt(mesh.max)} %`,mesh.max>1]);
  if(r.groupMultiplier<1)items.push([L('Multiplicateur de groupe','Group multiplier'),fmt(r.groupMultiplier)]);
  if(r.isoAlpha>0)items.push([L('α moyen','Average α'),fmt(r.isoAlpha,3)]);
  if(project.layering==='georgiadis'&&r.equivalentLayerTops)items.push([L('Profondeurs équivalentes aux toits','Equivalent depths at layer tops'),`${r.equivalentLayerTops.map(v=>fmt(v)).join(' ; ')} m`]);
  return items;
}
function renderChecks(){
  $('#checks').innerHTML=checkItems().map(([label,value,warn])=>`<span${warn?' class="warn"':''}>${label} <b>${value}</b></span>`).join('');
  $('#checks').classList.toggle('hidden',!result);
}

function valuesAt(z,r=result){
  const nodes=r.profile||r.nodes,j=nodes.findIndex(n=>n.z>=z);
  if(j<=0)return {...nodes[j<0?nodes.length-1:0]};
  const a=nodes[j-1],b=nodes[j],t=(z-a.z)/(b.z-a.z),out={...a,z};
  for(const key of ['y','ySoil','yRelative','theta','M','V','p','sigma'])out[key]=a[key]+t*(b[key]-a[key]);
  return out;
}
const depthScale=(height,p=project)=>z=>PLOT_TOP+z/p.L*(height-PLOT_TOP-PLOT_BOTTOM);
function niceTicks(length,count=5){
  const raw=length/count,power=10**Math.floor(Math.log10(raw)),step=[1,2,5,10].map(k=>k*power).find(s=>s>=raw*(1-1e-9));
  return Array.from({length:Math.floor(length/step+1e-9)+1},(_,i)=>Number((i*step).toPrecision(12)));
}
const depthTicks=()=>niceTicks(project.L,7);

function sketchSvg(width,height){
  const p=project,Y=depthScale(height),left=30,right=width-6,bottom=Y(p.L),shaft=left+44,item=p.cases[caseIndex],load='#ffc978';
  const fills={clay:'#31566c',stiff_clay:'#2b4a60',iso_clay:'#31566c',sand:'#6a6147',reese_sand:'#6a6147',weak_rock:'#59606b',linear:'#4a5568',user:'#4a5568'};
  const text=(x,y,value,fill,anchor='start',size=11)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" style="fill:${fill};font-size:${size}px">${value}</text>`;
  const arrow=(x1,y1,x2,y2)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${load}" stroke-width="1.6" marker-end="url(#arrow)"/>`;
  let svg=`<defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="${load}"/></marker></defs>`;
  p.layers.forEach((l,i)=>{
    const a=Y(Math.min(p.L,l.top+p.free)),b=Y(Math.min(p.L,l.bottom+p.free));if(!(b>a))return;
    svg+=`<rect x="${left}" y="${a}" width="${right-left}" height="${b-a}" fill="${fills[l.type]}"/>`;
    if(i)svg+=`<line x1="${left}" x2="${right}" y1="${a}" y2="${a}" stroke="#9db4c0" stroke-opacity=".6"/>`;
    const name=(l.name||SOILS[l.type]()),room=Math.floor((right-shaft-18)/6.2);
    if(b-a>16)svg+=`<g><title>${esc(name)}, ${esc(SOILS[l.type]())}</title>${text(right-7,(a+b)/2+4,esc(name.length>room?name.slice(0,room-1)+'…':name),'#e3edf1','end')}</g>`;
  });
  for(const z of depthTicks())svg+=text(left-6,Y(z)+4,fmt(z,Number.isInteger(z)?0:1),'#a6bfca','end');
  const ground=Y(p.free),water=Y(p.free+p.water);
  svg+=`<line x1="${left}" x2="${right}" y1="${ground}" y2="${ground}" stroke="#cfe0d6" stroke-width="1.5"/>`;
  if(water<=bottom)svg+=`<line x1="${left}" x2="${right}" y1="${water}" y2="${water}" stroke="#78cbe7" stroke-dasharray="5 4"/>`+text(right-7,water-5,L('nappe','water'),'#9bdaf0','end',10.5);
  svg+=`<rect x="${shaft-5}" y="${Y(0)}" width="10" height="${bottom-Y(0)}" fill="#8cddc7"/>`;
  for(const q of item.distributed||[])for(let k=0;k<5;k++){
    const t=(k+.5)/5,z=q.top+(q.bottom-q.top)*t,value=q.qTop+(q.qBottom-q.qTop)*t,peak=Math.max(...item.distributed.flatMap(d=>[Math.abs(d.qTop),Math.abs(d.qBottom)]),1e-12);
    if(value)svg+=value>0?arrow(shaft-9-18*value/peak,Y(z),shaft-7,Y(z)):arrow(shaft+9-18*value/peak,Y(z),shaft+7,Y(z));
  }
  const H=imposesY(item)?item.yHead:item.H,M=imposesRotation(item)?item.thetaHead||0:item.M;
  if(H)svg+=H>0?arrow(shaft-34,PLOT_TOP-2,shaft-7,PLOT_TOP-2):arrow(shaft+34,PLOT_TOP-2,shaft+7,PLOT_TOP-2);
  if(M)svg+=`<path d="M${shaft-11} ${PLOT_TOP-12}A12 12 0 0 1 ${shaft+11} ${PLOT_TOP-12}" transform="${M>0?'':`translate(${2*shaft} 0) scale(-1 1)`}" fill="none" stroke="${load}" stroke-width="1.6" marker-end="url(#arrow)"/>`;
  if(imposesRotation(item))svg+=`<line x1="${shaft-13}" x2="${shaft+13}" y1="${Y(0)}" y2="${Y(0)}" stroke="#fff" stroke-width="4"/>`;
  if(result){
    const nodes=result.profile||result.nodes,peak=Math.max(...nodes.map(n=>Math.abs(n.y)),1e-12);
    svg+=`<polyline points="${nodes.map(n=>`${(shaft+24*n.y/peak).toFixed(1)},${Y(n.z).toFixed(1)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  }
  return `<svg class="plot" data-plot="sketch" width="${width}" height="${height}" role="img" aria-label="${L('Pieu, couches de sol, nappe et charges','Pile, soil layers, water table and loads')}">${svg}<g class="cursor"></g></svg>`;
}

function plotFrame(q,width,labels){
  const nodes=result.profile||result.nodes,motion=q.key==='y'&&project.cases[caseIndex].soilMovement?.length;
  const values=nodes.map(n=>n[q.key]*q.scale),soil=motion?nodes.map(n=>n.ySoil*q.scale):[];
  const max=Math.max(0,...values,...soil),min=Math.min(0,...values,...soil),left=labels?34:14,right=width-14;
  const span=max-min||1,pad=.06*span;
  return {nodes,soil,left,right,values,X:v=>left+(v-min+pad)/(span+2*pad)*(right-left)};
}
function plotSvg(q,width,height,labels){
  const {nodes,soil,left,right,values,X}=plotFrame(q,width,labels),Y=depthScale(height),zero=X(0),point=(v,i)=>`${X(v).toFixed(1)},${Y(nodes[i].z).toFixed(1)}`;
  let svg='';
  for(const z of depthTicks())svg+=`<line x1="${left}" x2="${right}" y1="${Y(z)}" y2="${Y(z)}" stroke="#edf2f5"/>${labels?`<text x="${left-6}" y="${Y(z)+4}" text-anchor="end">${fmt(z,Number.isInteger(z)?0:1)}</text>`:''}`;
  for(const l of project.layers.slice(1)){const z=l.top+project.free;if(z<project.L)svg+=`<line x1="${left}" x2="${right}" y1="${Y(z)}" y2="${Y(z)}" stroke="#c3d1d9" stroke-dasharray="2 3"/>`;}
  if(project.free>0)svg+=`<line x1="${left}" x2="${right}" y1="${Y(project.free)}" y2="${Y(project.free)}" stroke="#7f98a6"/>`;
  svg+=`<line x1="${zero}" x2="${zero}" y1="${PLOT_TOP}" y2="${Y(project.L)}" stroke="#9fb3be"/><text x="${zero}" y="${PLOT_TOP-8}" text-anchor="middle">0</text>`;
  svg+=`<path d="M${zero},${Y(0)} L${values.map(point).join(' L')} L${zero},${Y(project.L)}Z" fill="${q.color}" fill-opacity=".13"/><polyline points="${values.map(point).join(' ')}" fill="none" stroke="${q.color}" stroke-width="2" stroke-linejoin="round"/>`;
  if(soil.length)svg+=`<polyline points="${soil.map(point).join(' ')}" fill="none" stroke="#17374b" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  // Largest value of each sign.
  const peaks=[values.indexOf(Math.max(...values)),values.indexOf(Math.min(...values))].filter((i,k)=>(k?-1:1)*values[i]>.03*Math.max(...values.map(Math.abs)));
  svg+='<g class="peaks">'+[...new Set(peaks)].map(i=>{
    const x=X(values[i]),toLeft=x>(left+right)/2,y=Math.max(PLOT_TOP+10,Math.min(height-6,Y(nodes[i].z)+4));
    return `<text class="value-label" data-y="${y}" x="${toLeft?Math.min(x-6,right):Math.max(x+6,left)}" y="${y}" text-anchor="${toLeft?'end':'start'}" style="fill:${q.ink}">${fmtAuto(values[i])}</text>`;
  }).join('')+'</g>';
  return `<svg class="plot" data-plot="${q.key}" width="${width}" height="${height}" role="img" aria-label="${q.label()} (${q.unit})">${svg}<g class="cursor"></g></svg>`;
}
// Static drawing, also used by the printed report.
function profileMarkup(sketchWidth,plotWidth,height,labels){
  return `<div class="profile profile-sketch"><h3>${L('Pieu et sols','Pile and soils')}<small>z (m)</small></h3>${sketchSvg(sketchWidth,height)}</div>`
    +QUANTITIES.map(q=>`<div class="profile"><h3 style="color:${q.ink}">${q.label()}<small>${q.symbol} (${q.unit})</small></h3>${plotSvg(q,plotWidth,height,labels)}</div>`).join('');
}
let plotSize={};
function renderDiagrams(){
  if(!result){$('#profiles').innerHTML='';$('#profiles').classList.add('hidden');$('#station-readout').innerHTML=placeholder();return;}
  const box=$('#profiles');box.classList.remove('hidden');
  const total=box.clientWidth,narrow=total<760,columns=narrow?2:6,sketch=narrow?Math.floor(total/2)-1:Math.min(210,Math.floor(total/5.5));
  const width=narrow?Math.floor(total/2)-1:Math.floor((total-sketch)/5)-1,height=narrow?320:Math.max(360,Math.min(640,innerHeight-410));
  plotSize={width,height,labels:narrow};
  box.style.gridTemplateColumns=narrow?'1fr 1fr':`${sketch}px repeat(5,minmax(0,1fr))`;
  box.dataset.columns=columns;
  box.innerHTML=profileMarkup(sketch,width,height,narrow);
  renderCursor();
}
function renderCursor(){
  if(!result||view!=='diagrams')return;
  station=Math.max(0,Math.min(project.L,station));
  const at=valuesAt(station),{width,height,labels}=plotSize,y=depthScale(height)(station);
  $$('#profiles [data-plot]').forEach(svg=>{
    const q=QUANTITIES.find(item=>item.key===svg.dataset.plot),w=Number(svg.getAttribute('width'));
    if(!q){svg.querySelector('.cursor').innerHTML=`<line x1="30" x2="${w-6}" y1="${y}" y2="${y}" stroke="#ffc978" stroke-width="1.2"/>`;return;}
    const {left,right,X}=plotFrame(q,width,labels),value=at[q.key]*q.scale,x=X(value),toLeft=x>(left+right)/2,ty=y<PLOT_TOP+16?y+15:y-6;
    svg.querySelector('.cursor').innerHTML=`<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="#426774" stroke-dasharray="3 3"/><circle cx="${x}" cy="${y}" r="4" fill="${q.color}" stroke="#fff" stroke-width="1.5"/><text class="value-label" x="${toLeft?x-7:x+7}" y="${ty}" text-anchor="${toLeft?'end':'start'}">${fmtAuto(value)}</text>`;
    svg.querySelectorAll('.peaks text').forEach(t=>t.classList.toggle('hidden',Math.abs(Number(t.dataset.y)-ty)<14));
  });
  const input=$('#station');if(document.activeElement!==input)input.value=inputText(Number(station.toFixed(2)));
  $('#station-slider').max=project.L;$('#station-slider').value=station;
  const moving=project.cases[caseIndex].soilMovement?.length;
  $('#station-readout').innerHTML=`<span>z <b>${fmt(station)} m</b></span>`+QUANTITIES.map(q=>`<span>${q.symbol} <b style="color:${q.ink}">${fmtAuto(at[q.key]*q.scale)} ${q.unit}</b></span>`).join('')
    +(moving?`<span class="dash-key">${L('u du sol','soil u')} <b>${fmtAuto(at.ySoil*1000)} mm</b></span>`:'')+`<span>${station<project.free?L('longueur libre','free length'):esc(layerAt(station-project.free).name||'')}</span>`;
}

// Largest displacement a user curve covers at this depth.
function userLimit(depth){
  const layer=layerAt(depth);if(layer.type!=='user')return Infinity;
  const curves=layer.curves;let j=1;while(j<curves.length-1&&depth>curves[j].z)j++;
  const a=curves[j-1],b=curves[j],t=(depth-a.z)/(b.z-a.z),end=c=>c.points.at(-1)[0];
  return t<=1e-12?end(a):t>=1-1e-12?end(b):Math.min(end(a),end(b));
}
function renderCurve(){
  const box=$('#curve-content');
  if(!check().ok){box.innerHTML=placeholder();return;}
  inspection=Math.max(0,Math.min(embedded(),inspection));
  const input=$('#inspect-depth');if(document.activeElement!==input)input.value=inputText(Number(inspection.toFixed(2)));
  $('#inspect-slider').max=embedded();$('#inspect-slider').value=inspection;
  const at=result?valuesAt(inspection+project.free):null,limit0=userLimit(inspection),y0=Math.min(Math.abs(at?.yRelative||0),limit0);
  const base=PileEngine.curve(y0,inspection,project),limit=Math.min(limit0,Math.max(y0*1.5,PileExport.rangeHint(base),.01));
  const points=Array.from({length:161},(_,i)=>{const y=limit*(i/160)**2;return [y,PileEngine.curve(y,inspection,project).p];});
  const width=Math.max(300,box.clientWidth-(box.clientWidth>720?250:0)),height=340,left=58,right=width-18,top=18,bottom=height-42;
  const peak=Math.max(...points.map(q=>q[1]),1e-12),maxP=peak*1.06,X=y=>left+y/limit*(right-left),Y=v=>bottom-v/maxP*(bottom-top);
  let svg='';
  for(const y of niceTicks(limit*1000))svg+=`<line x1="${X(y/1000)}" x2="${X(y/1000)}" y1="${top}" y2="${bottom}" stroke="#edf2f5"/><text x="${X(y/1000)}" y="${bottom+17}" text-anchor="middle">${inputText(y)}</text>`;
  for(const p of niceTicks(maxP))svg+=`<line x1="${left}" x2="${right}" y1="${Y(p)}" y2="${Y(p)}" stroke="#edf2f5"/><text x="${left-7}" y="${Y(p)+4}" text-anchor="end">${inputText(p)}</text>`;
  svg+=`<path d="M${left} ${bottom}H${right}M${left} ${top}V${bottom}" stroke="#9fb3be" fill="none"/><polyline points="${points.map(([y,p])=>`${X(y).toFixed(1)},${Y(p).toFixed(1)}`).join(' ')}" fill="none" stroke="#7a5bb5" stroke-width="2.2"/><text x="${(left+right)/2}" y="${height-6}" text-anchor="middle">y (mm)</text><text x="${left+7}" y="${top+6}">p (kN/m)</text>`;
  if(at)svg+=`<path d="M${X(y0)} ${bottom}V${Y(base.p)}H${left}" fill="none" stroke="#b66c16" stroke-dasharray="4 3"/><circle cx="${X(y0)}" cy="${Y(base.p)}" r="5" fill="#b66c16" stroke="#fff" stroke-width="2"/>`;
  const layer=layerAt(inspection),stats=[
    [L('Couche','Layer'),esc(layer.name||'')],[L('Modèle','Model'),SOILS[layer.type]()],
    ...(at?[[L('y relatif au sol','y relative to the soil'),`${fmtAuto(at.yRelative*1000)} mm`],[L('p mobilisé','Mobilized p'),`${fmtAuto(base.p)} kN/m`]]:[]),
    [L('p ultime','Ultimate p'),Number.isFinite(base.pu)?`${fmtAuto(base.pu)} kN/m`:L('sans limite','no limit')],
    ...(at&&base.pu>0?[[L('Taux de mobilisation','Mobilization ratio'),`${fmt(100*base.p/base.pu,0)} %`]]:[]),
    ...(base.y50?[['y₅₀',`${fmtAuto(base.y50*1000)} mm`]]:base.yrm?[['yrm',`${fmtAuto(base.yrm*1000)} mm`]]:[]),
    ['σ′v',`${fmtAuto(base.sigma)} kPa`],
  ];
  box.innerHTML=`<div class="curve-layout"><svg class="py-plot" width="${width}" height="${height}" role="img" aria-label="${L('Courbe p-y à la profondeur choisie','p-y curve at the chosen depth')}">${svg}</svg><dl class="curve-stats">${stats.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></div>`;
}

function stationTable(r=result){
  const head=[['z','m'],['y','mm'],['θ','mrad'],['M','kN·m'],['V','kN'],['p','kN/m'],[L('u sol','soil u'),'mm'],['σ′v','kPa'],['EI','kN·m²'],[L('Couche','Layer'),'']];
  return `<table><thead><tr>${head.map(([a,b])=>`<th scope="col">${a}${b?`<small>${b}</small>`:''}</th>`).join('')}</tr></thead><tbody>${r.nodes.map((n,i)=>`<tr data-station="${i}"><td>${fmt(n.z,3)}</td><td>${fmt(n.y*1000,3)}</td><td>${fmt(n.theta*1000,3)}</td><td>${fmt(n.M,2)}</td><td>${fmt(n.V,2)}</td><td>${fmt(n.p,2)}</td><td>${fmt(n.ySoil*1000,3)}</td><td>${fmt(n.sigma,1)}</td><td>${fmt(n.EI,0)}</td><td>${n.soilDepth<0?L('longueur libre','free length'):esc(n.layer?.name||n.layer||'')}</td></tr>`).join('')}</tbody></table>`;
}
function renderView(){
  $$('[data-view]').forEach(b=>{const on=b.dataset.view===view;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;});
  for(const name of ['diagrams','curves','table','cases']){$(`#${name}-view`).classList.toggle('hidden',name!==view);$(`#${name}-controls`)?.classList.toggle('hidden',name!==view||(name==='diagrams'&&!result));}
  if(view==='diagrams')renderDiagrams();
  else if(view==='curves')renderCurve();
  else if(view==='cases')renderCases();
  else $('#table-view').innerHTML=result?`<div class="table-scroll">${stationTable()}</div>`:placeholder();
}
function renderResults(){renderBand();renderMetrics();renderNotices();renderView();renderChecks();renderSection();}
