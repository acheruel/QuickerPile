"use strict";
// Printable report of all the cases: one HTML file without any link or script.

const REPORT_CSS=`body{font:13px/1.5 "Segoe UI",Arial,sans-serif;color:#17374b;margin:28px auto;max-width:1120px;padding:0 16px}h1{font-size:24px;color:#102d41;margin:0}h2{font-size:16px;color:#102d41;margin:24px 0 8px;break-after:avoid}h3{font-size:13px;margin:14px 0 4px;break-after:avoid}p{margin:6px 0}.meta{color:#566e7c}.warning{border:1px solid #d9b36a;background:#fff9ec;border-radius:7px;padding:8px 12px;margin:12px 0}table{border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:11px}.wide,.case-table{width:100%}.case-table th[scope=row]{background:none;text-align:left}.case-table .top{font-weight:700}.case-message{text-align:left}.notices{border:1px solid #e6cf9f;border-radius:7px;padding:8px 12px 8px 28px;margin:8px 0;break-inside:avoid}.notices .bad{font-weight:600;color:#9c3325}.envelopes{display:grid;grid-template-columns:repeat(5,1fr);break-inside:avoid}.envelopes h3{text-align:center;font-size:12px}.envelopes h3 small{display:block;font-weight:400;color:#566e7c}.case{break-before:page}.case-facts{display:flex;gap:48px;align-items:start}.case-table th:first-child{text-align:left}th,td{padding:4px 8px;border-bottom:1px solid #dce5eb;text-align:right}th{background:#edf3f6}th small{display:block;font-weight:400}.facts th,.facts td,td.text,th.text{text-align:left}thead{display:table-header-group}tr{break-inside:avoid}.key b{font-size:16px}.profiles{display:grid;grid-template-columns:180px repeat(5,1fr);break-inside:avoid;margin-top:8px}.profile h3{text-align:center;font-size:12px}.profile h3 small{display:block;font-weight:400;color:#566e7c}.profile-sketch{background:#102d41;border-radius:7px}.profile-sketch h3,.profile-sketch h3 small{color:#d3e2e9}svg{display:block}svg text{font:11px "Segoe UI",Arial,sans-serif;fill:#5d7684}.value-label{font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px}dt{font-weight:600;margin-top:6px}dd{margin:0 0 0 16px}@page{size:letter landscape;margin:12mm}@media print{body{margin:0;max-width:none;padding:0}}`;

function inputTables(){
  const p=project,row=(a,b)=>`<tr><th class="text" scope="row">${a}</th><td class="text">${b}</td></tr>`,num=(v,unit='')=>`${inputText(v)}${unit?' '+unit:''}`;
  const section={solid:L('cercle plein, EI constant','solid circle, constant EI'),tube:`${L('tube','tube')}, ${num(p.t*1000,'mm')}`,custom:L('inertie saisie','user inertia'),
    hp:`${p.hp}, ${p.axis==='weak'?L('axe faible','weak axis'):L('axe fort','strong axis')}, Fy = ${num(p.Fy,'MPa')}, φ = ${num(p.phi)}`,
    concrete:`${L('béton armé','reinforced concrete')}, f′c = ${num(p.fc,'MPa')}, ${p.bars} × ${p.bar}, fy = ${num(p.fy,'MPa')}, ${L('enrobage des barres','cover to the bars')} ${num(p.cover*1000,'mm')}, φc = ${num(p.phiC)}, φs = ${num(p.phiS)}`}[p.section];
  const pile=[
    row(L('Longueur','Length'),num(p.L,'m')),row(L('Longueur libre','Free length'),num(p.free,'m')),row(L('Diamètre','Diameter'),num(p.D,'m')),
    row('Section',section),...(p.section==='concrete'?[row('EI',L('selon la loi moment-courbure de la section, pour le N de chaque cas','from the moment-curvature law of the section, for the N of each case'))]:[row('E',num(p.E,'GPa')),row('EI',`${fmt(sectionEI(),0)} kN·m²`)]),
    ...(p.group?[row(L('Groupe','Group'),`${{1:L('1re rangée','1st row'),2:L('2e rangée','2nd row'),3:L('3e rangée et suivantes','3rd row and beyond'),average:L(`moyenne de ${p.group.rows} rangées`,`average of ${p.group.rows} rows`)}[p.group.row]}, ${L('entraxe','spacing')} ${num(p.group.spacing,'m')}, ${L('multiplicateur de p','p-multiplier')} = ${fmt(PileSection.groupMultiplier(p.group,p.D))} (AASHTO LRFD, ${L('table','Table')} 10.7.2.4-1)`)]:[]),
    row(L('Nappe','Water table'),num(p.water,'m')),row(L('Effet des couches','Layering effect'),p.layering==='georgiadis'?'Georgiadis':L('profondeur réelle','actual depth')),
    ...(p.sections||[]).map((s,i)=>row(`${L('Tronçon','Segment')} ${i+1}`,`${num(s.top)} – ${num(s.bottom,'m')}, EI = ${fmt(s.EI,0)} kN·m²${s.momentCurve?`, M–κ : ${curveText(s.momentCurve)}`:''}`)),
    ...(p.momentCurve?[row('M–κ',`N = ${num(p.curveN,'kN')} : ${curveText(p.momentCurve)}`)]:[]),
  ].join('');
  const names={suTop:L('Su haut','Su top'),suBottom:L('Su bas','Su bottom'),eps50:'ε₅₀',J:'J',suAvg:L('Su moyen','average Su'),phi:'φ′',k:'k',qu:'qu',Erm:'Erm',RQD:'RQD',krm:'krm',ocrTop:L('OCR haut','OCR top'),ocrBottom:L('OCR bas','OCR bottom'),plasticity:L('Ip','PI'),teRatio:'Su TE/DSS',alphaAvg:L('α moyen','average α'),su0:L('Su au terrain','Su at ground')};
  const units={suTop:'kPa',suBottom:'kPa',suAvg:'kPa',su0:'kPa',phi:'°',k:'kN/m³',qu:'kPa',Erm:'kPa',RQD:'%',plasticity:'%'};
  const used={clay:['suTop','suBottom','eps50','J'],stiff_clay:['suTop','suBottom','eps50','suAvg'],iso_clay:['suTop','suBottom','ocrTop','ocrBottom','plasticity','teRatio','alphaAvg','su0'],sand:['phi','k'],reese_sand:['phi','k'],weak_rock:['qu','Erm','RQD','krm'],linear:['k'],user:[]};
  const layers=p.layers.map(l=>`<tr><td class="text">${esc(l.name)}</td><td>${num(l.top)} – ${num(l.bottom)}</td><td class="text">${SOILS[l.type]()}</td><td>${num(l.gammaDry)}</td><td>${num(l.gammaSat)}</td><td class="text">${[
      ...used[l.type].filter(key=>!(['suAvg','alphaAvg','su0'].includes(key)&&!l[key])).map(key=>`${key==='k'&&l.type==='linear'?'K':names[key]} = ${num(l[key],key==='k'&&l.type==='linear'?'kN/m²':units[key])}`),
      ...(l.type==='iso_clay'?[l.gap==='yes'?L('avec décollement','with gapping'):L('sans décollement','without gapping')]:[]),
      ...(l.type==='user'?l.curves.map(c=>`${num(c.z,'m')} : ${curveText(c.points)}`):[]),
    ].join(', ')}</td><td>${num(l.multiplier)}</td></tr>`).join('');
  return `<h2>${L('Données','Input')}</h2><table class="facts">${pile}</table>
<h3>${L('Couches, depuis le terrain','Layers, from the ground line')}</h3><table class="wide"><thead><tr><th class="text">${L('Couche','Layer')}</th><th>m</th><th class="text">${L('Modèle','Model')}</th><th>γ<small>kN/m³</small></th><th>γ sat<small>kN/m³</small></th><th class="text">${L('Paramètres','Parameters')}</th><th>${L('Multiplicateur','p-multiplier')}</th></tr></thead><tbody>${layers}</tbody></table>`;
}
const curveText=points=>points.map(([a,b])=>`(${inputText(a)} ; ${inputText(b)})`).join(' ');

const factTable=rows=>`<table class="facts">${rows.map(([a,b])=>`<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join('')}</table>`;
// The drawings read the displayed case: each case is displayed in turn while its part is written.
function withCase(i,write){
  const keep=[caseIndex,result,mesh];
  [caseIndex,result,mesh]=[i,all[i].result||null,meshes[i]||null];
  try{return write();}finally{[caseIndex,result,mesh]=keep;}
}
function caseReport(){
  const p=project,c=p.cases[caseIndex],r=result,list=notices(r),loads=[
    [L('Tête','Head'),HEADS[c.head]()],
    imposesY(c)?['y',`${fmtAuto(c.yHead*1000)} mm`]:['H',`${fmtAuto(c.H)} kN`],
    imposesRotation(c)?['θ',`${fmtAuto((c.thetaHead||0)*1000)} mrad`]:['M',`${fmtAuto(c.M)} kN·m`],
    ['N',`${fmtAuto(c.N??p.N??0)} kN`],
    ...(c.distributed||[]).map(q=>[L('Charge répartie','Distributed load'),`${inputText(q.top)} – ${inputText(q.bottom)} m, ${inputText(q.qTop)} → ${inputText(q.qBottom)} kN/m`]),
    ...(c.soilMovement?.length?[[L('Mouvement du sol (m ; mm)','Soil movement (m ; mm)'),curveText(c.soilMovement.map(([z,u])=>[z,u*1000]))]]:[]),
  ];
  const title=`<section class="case"><h2>${esc(c.name||`${L('Cas','Case')} ${caseIndex+1}`)}</h2>`;
  if(!r)return `${title}${factTable(loads)}<p class="warning">${esc(all[caseIndex].error)}</p></section>`;
  const results=[
    [L('Déplacement en tête','Head displacement'),`${fmtAuto(r.y0*1000)} mm`],[L('Rotation en tête','Head rotation'),`${fmtAuto(r.theta0*1000)} mrad`],
    ['Max |M|',`${fmtAuto(r.maxM.value)} kN·m, z = ${fmt(r.maxM.z)} m`],['Max |V|',`${fmtAuto(r.maxV.value)} kN, z = ${fmt(r.maxV.z)} m`],
    ...(r.section?.limit?[['Mr',`${fmtAuto(r.section.Mr)} kN·m, M/Mr = ${demandText(r)}`]]:[]),...checkItems(),
  ];
  return `${title}<div class="case-facts"><div><h3>${L('Charges','Loads')}</h3>${factTable(loads)}</div><div><h3>${L('Résultats','Results')}</h3>${factTable(results)}</div></div>${list.length?`<ul class="notices">${noticeList(list)}</ul>`:''}
<div class="profiles">${profileMarkup(180,172,330,false)}</div></section>`;
}
function reportHtml(){
  const p=project,day=p.date||new Date().toLocaleDateString('sv');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.name)} – QuickerPile</title><style>${REPORT_CSS}</style></head><body>
<h1>${esc(p.name)}</h1><p class="meta">${[esc(p.author||''),esc(day),`QuickerPile ${QP_META.version}`].filter(Boolean).join(', ')}</p>${p.comment?`<p>${esc(p.comment)}</p>`:''}
<p class="warning">${WARNING()}</p>
<h2>${L('Synthèse des cas','Summary of the cases')}</h2>${caseTable(false)}
${solvedCases().length>1?`<h3>${L('Enveloppe','Envelope')}</h3><div class="envelopes">${envelopeMarkup(200,330,true)}</div>`:''}
${inputTables()}
${p.cases.map((_,i)=>withCase(i,caseReport)).join('')}
${solvedCases().map(({i})=>withCase(i,()=>`<section class="case"><h2>${L('Stations','Stations')}, ${esc(project.cases[i].name)}</h2>${stationTable().replace('<table>','<table class="wide">')}</section>`)).join('')}
<section class="case"><h2>${L('Méthode','Method')}</h2>${methodHtml()}</section></body></html>`;
}
