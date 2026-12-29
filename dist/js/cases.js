"use strict";
// Notices on the results, and the summary of all the load cases.

// What the numbers alone do not say. Each notice is {text, bad}.
function notices(r,p=project){
  if(!r)return [];
  const list=[],add=(fr,en,bad=false)=>list.push({text:L(fr,en),bad}),mm=v=>fmtAuto(Math.abs(v)*1000),D=p.D,N=r.N;
  const M=Math.abs(r.maxM.value),s=r.section,embeddedRows=r.springs;
  if(s?.brittle)add('Armature trop faible : la section fissurée résiste à un moment inférieur au moment de fissuration.','Too little reinforcement: the cracked section carries less than the cracking moment.',true);
  if(s?.limit==='resistance'&&M>s.Mr)add(`Le moment maximal dépasse la résistance pondérée de la section, Mr = ${fmtAuto(s.Mr)} kN·m.`,`The largest moment exceeds the factored resistance of the section, Mr = ${fmtAuto(s.Mr)} kN·m.`,true);
  if(s?.limit==='yield'&&M>s.Mr)add(`Le moment maximal dépasse le début de plastification, Mr = ${fmtAuto(s.Mr)} kN·m. Le calcul élastique n’est plus valable au-delà.`,`The largest moment exceeds the onset of yielding, Mr = ${fmtAuto(s.Mr)} kN·m. The elastic analysis no longer holds beyond it.`,true);
  // A solid circle with the modulus of a concrete and a constant EI: tension against 0.4 √f′c.
  if(p.section==='solid'&&!p.sections&&!p.momentCurve&&p.E>=20&&p.E<=45){
    const tension=32*M/(Math.PI*D**3)-4*N/(Math.PI*D**2),limit=400*(p.E*1000-6900)/3000;
    if(tension>limit)add(`Le béton serait fissuré (traction de ${fmt(tension/1000,1)} MPa) alors que EI est constant : le déplacement est sous-estimé. Choisir la section « Béton armé ».`,`The concrete would be cracked (tension of ${fmt(tension/1000,1)} MPa) while EI is constant: the displacement is underestimated. Choose the “Reinforced concrete” section.`);
  }
  const y=Math.max(...embeddedRows.map(q=>Math.abs(q.yRelative)));
  if(y>.1*D)add(`Le pieu se déplace de ${mm(y)} mm dans le sol, plus de 10 % de D : résultat à prendre comme un signe de rupture du sol.`,`The pile moves ${mm(y)} mm through the soil, more than 10 % of D: read this result as a sign of soil failure.`,true);
  const toe=Math.abs(embeddedRows.at(-1).yRelative);
  if(toe>.001&&toe>.05*y)add(`La pointe se déplace de ${mm(toe)} mm : le pieu est trop court pour être encastré dans le sol.`,`The toe moves ${mm(toe)} mm: the pile is too short to be fixed in the ground.`);
  const limited=embeddedRows.reduce((a,q)=>a+(q.pu>0&&Math.abs(q.p)>=.95*q.pu?q.w:0),0),length=p.L-p.free;
  if(limited>.2*length)add(`Le sol est à sa résistance limite sur ${fmt(limited,1)} m des ${fmt(length,1)} m de fiche.`,`The soil is at its ultimate resistance over ${fmt(limited,1)} m of the ${fmt(length,1)} m embedded.`);
  if(D>2)add('Diamètre de plus de 2 m : les lois p-y viennent d’essais sur des pieux de 0,3 à 1,2 m.','Diameter above 2 m: the p-y laws come from tests on piles of 0.3 to 1.2 m.');
  return list;
}
const noticeList=list=>list.map(n=>`<li${n.bad?' class="bad"':''}>${esc(n.text)}</li>`).join('');
function renderNotices(){
  const list=notices(result);$('#notices').innerHTML=noticeList(list);$('#notices').classList.toggle('hidden',!list.length);
}
const demand=r=>r.section?.limit?r.section.Mr>0?100*Math.abs(r.maxM.value)/r.section.Mr:Infinity:null;
const demandText=r=>{const d=demand(r);return d===null?'–':d<=999?`${fmt(d,0)} %`:'> 999 %';};

// ---- All the cases ----
const solvedCases=()=>all.map((entry,i)=>({i,r:entry?.result})).filter(item=>item.r);
const casesReady=()=>!stale&&project.cases.every((_,i)=>all[i]);
function caseTable(interactive=true){
  const solved=solvedCases(),withMr=solved.some(({r})=>r.section?.limit),worst=pick=>Math.max(...solved.map(({r})=>Math.abs(pick(r))));
  const columns=[
    ['y',L('tête, mm','head, mm'),r=>r.y0,r=>fmtAuto(r.y0*1000)],['θ',L('tête, mrad','head, mrad'),r=>r.theta0,r=>fmtAuto(r.theta0*1000)],
    ['M max','kN·m',r=>r.maxM.value,r=>fmtAuto(r.maxM.value)],['z','m',null,r=>fmt(r.maxM.z)],
    ['V max','kN',r=>r.maxV.value,r=>fmtAuto(r.maxV.value)],...(withMr?[['M/Mr','',r=>demand(r)??0,demandText]]:[]),
  ];
  const head=`<th scope="col">${L('Cas','Case')}</th><th scope="col">H<small>kN</small></th><th scope="col">M<small>kN·m</small></th><th scope="col">N<small>kN</small></th>`+columns.map(([a,b])=>`<th scope="col">${a}${b?`<small>${b}</small>`:''}</th>`).join('')+`<th scope="col">${L('Avertissements','Notices')}</th>`;
  const top=columns.map(c=>c[2]?worst(c[2]):null);
  const rows=project.cases.map((c,i)=>{
    const entry=all[i],r=entry?.result,name=esc(c.name||`${L('Cas','Case')} ${i+1}`);
    const load=`<td>${fmtAuto(r?r.totalH:imposesY(c)?NaN:c.H)}</td><td>${fmtAuto(r?r.totalM:imposesRotation(c)?NaN:c.M)}</td><td>${fmtAuto(c.N??project.N??0)}</td>`;
    const count=r?notices(r).length:0;
    const values=r?columns.map(([,,pick,text],k)=>`<td${pick&&solved.length>1&&top[k]>0&&Math.abs(pick(r))>=top[k]*(1-1e-9)?' class="top"':''}>${text(r)}</td>`).join('')+`<td>${count||'–'}</td>`
      :`<td colspan="${columns.length+1}" class="case-message">${entry?esc(entry.error):L('Calcul en cours…','Analysis in progress…')}</td>`;
    return `<tr><th scope="row">${interactive?`<button type="button" class="link-button" data-case="${i}">${name}</button>`:name}</th>${load}${values}</tr>`;
  }).join('');
  return `<table class="case-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}
function envelopeData(){
  const solved=solvedCases();if(!solved.length)return null;
  const depths=new Set(Array.from({length:161},(_,i)=>project.L*i/160));
  for(const {r} of solved){depths.add(r.maxM.z);depths.add(r.maxV.z);}
  const z=[...depths].sort((a,b)=>a-b),values=solved.map(({r})=>z.map(d=>valuesAt(d,r)));
  const bounds={};
  for(const q of QUANTITIES)bounds[q.key]=z.map((_,k)=>{
    let low=Infinity,high=-Infinity,lowCase=0,highCase=0;
    values.forEach((v,j)=>{const x=v[k][q.key]*q.scale;if(x<low){low=x;lowCase=solved[j].i;}if(x>high){high=x;highCase=solved[j].i;}});
    return {low,high,lowCase,highCase};
  });
  return {z,bounds};
}
function envelopeSvg(q,data,width,height,labels){
  const rows=data.bounds[q.key],Y=depthScale(height),left=labels?34:14,right=width-14;
  const max=Math.max(0,...rows.map(r=>r.high)),min=Math.min(0,...rows.map(r=>r.low)),span=max-min||1,X=v=>left+(v-min+.06*span)/(1.12*span)*(right-left);
  const line=side=>rows.map((r,k)=>`${X(r[side]).toFixed(1)},${Y(data.z[k]).toFixed(1)}`);
  let svg='';
  for(const z of depthTicks())svg+=`<line x1="${left}" x2="${right}" y1="${Y(z)}" y2="${Y(z)}" stroke="#edf2f5"/>${labels?`<text x="${left-6}" y="${Y(z)+4}" text-anchor="end">${fmt(z,Number.isInteger(z)?0:1)}</text>`:''}`;
  svg+=`<polygon points="${[...line('low'),...line('high').reverse()].join(' ')}" fill="${q.color}" fill-opacity=".13"/>`;
  svg+=`<line x1="${X(0)}" x2="${X(0)}" y1="${PLOT_TOP}" y2="${Y(project.L)}" stroke="#9fb3be"/><text x="${X(0)}" y="${PLOT_TOP-8}" text-anchor="middle">0</text>`;
  for(const side of ['low','high'])svg+=`<polyline points="${line(side).join(' ')}" fill="none" stroke="${q.color}" stroke-width="2" stroke-linejoin="round"/>`;
  for(const [side,value] of [['high',max],['low',min]]){
    if(Math.abs(value)<.03*Math.max(max,-min)||!value)continue;
    const k=rows.findIndex(r=>r[side]===value),x=X(value),toLeft=x>(left+right)/2,name=project.cases[rows[k][side+'Case']].name;
    svg+=`<text class="value-label" x="${toLeft?x-6:x+6}" y="${Math.max(PLOT_TOP+10,Y(data.z[k])+4)}" text-anchor="${toLeft?'end':'start'}" style="fill:${q.ink}"><title>${esc(name)}</title>${fmtAuto(value)}</text>`;
  }
  return `<svg class="plot envelope" width="${width}" height="${height}" role="img" aria-label="${L('Enveloppe','Envelope')}, ${q.label()} (${q.unit})">${svg}</svg>`;
}
function envelopeMarkup(width,height,labels,every=false){
  const data=envelopeData();if(!data)return '';
  return QUANTITIES.map((q,k)=>`<div class="profile"><h3 style="color:${q.ink}">${q.label()}<small>${q.symbol} (${q.unit})</small></h3>${envelopeSvg(q,data,width,height,labels&&(every||k===0))}</div>`).join('');
}
function renderCases(){
  const box=$('#cases-view');if(!check().ok){box.innerHTML=placeholder();return;}
  const total=box.clientWidth-(innerWidth<=800?16:28),narrow=total<760,width=narrow?Math.floor(total/2)-1:Math.floor(total/5)-1,height=narrow?300:Math.max(300,Math.min(520,innerHeight-430-34*Math.min(6,project.cases.length)));
  const solved=solvedCases().length;
  box.innerHTML=`<div class="case-scroll">${caseTable()}</div>`+(solved?`<h3 class="envelope-title">${solved<project.cases.length?L(`Enveloppe de ${solved} cas sur ${project.cases.length}`,`Envelope of ${solved} cases out of ${project.cases.length}`):L('Enveloppe des cas','Envelope of the cases')}</h3><div class="profiles" style="grid-template-columns:repeat(${narrow?2:5},minmax(0,1fr))">${envelopeMarkup(width,height,true,narrow)}</div>`:'');
}
