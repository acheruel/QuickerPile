"use strict";
// CSV exports. The p-y curves are refined until linear interpolation is within 0.1 % of pu.
const PileExport = (() => {
  function rangeHint(base) {return Math.max(.05,10*(base.y50||base.yrm||0),1.25*Math.max(0,...(base.transitions||[])));}
  function sampleCurve(c,depth,requestedRange) {
    const layer=c.layers.find(l=>depth>=l.top-1e-10&&depth<l.bottom-1e-10)||c.layers.at(-1);
    const base=PileEngine.curve(0,depth,c),budget=1e-3;
    let range=requestedRange??rangeHint(base),seeds=[0],tables=[];
    if(layer.type==='user') {
      let j=1;while(j<layer.curves.length-1&&depth>layer.curves[j].z)j++;
      const a=layer.curves[j-1],b=layer.curves[j],t=(depth-a.z)/(b.z-a.z);
      tables=t<=1e-12?[a]:t>=1-1e-12?[b]:[a,b];
      range=Math.min(range,...tables.map(table=>table.points.at(-1)[0]));
      seeds.push(...tables.flatMap(table=>table.points.map(point=>point[0])));
    } else if(layer.type==='clay'||layer.type==='stiff_clay')seeds.push(c.regularization*base.y50,base.y50,(layer.type==='clay'?8:16)*base.y50);
    if(base.transitions)seeds.push(...base.transitions);if(base.yrm)seeds.push(base.yrm);
    if(!Number.isFinite(range)||range<=0)throw Error(L('Étendue de déplacement invalide pour l’export des ressorts.','Invalid displacement range for the spring export.'));
    seeds=[...new Set([...seeds.filter(y=>y<=range),range])].sort((a,b)=>a-b);
    const referenceP=Number.isFinite(base.pu)?base.pu:Math.abs(PileEngine.curve(range,depth,c).p);
    const points=[[0,0]],allowed=budget*Math.max(referenceP,1e-12);let maxError=0,count=0;
    function segment(a,b,pa,pb,level=0) {
      if(++count>8192||level>30)throw Error(L('Courbe p-y trop raide pour l’export à 0,1 % près.','p-y curve too steep for an export within 0.1 %.'));
      const slope=(pb-pa)/(b-a);let lo=a,hi=b;
      // On a concave branch the largest gap is where p′(y) equals the slope of the chord.
      for(let i=0;i<35;i++){const mid=(lo+hi)/2;if(PileEngine.curve(mid,depth,c).tangent>slope)lo=mid;else hi=mid;}
      const y=(lo+hi)/2,p=PileEngine.curve(y,depth,c).p,error=Math.abs(p-(pa+slope*(y-a)));
      if(error>allowed*.999){segment(a,y,pa,p,level+1);segment(y,b,p,pb,level+1);}
      else {maxError=Math.max(maxError,error/Math.max(referenceP,1e-12));points.push([b,pb]);}
    }
    for(let i=1;i<seeds.length;i++)segment(seeds[i-1],seeds[i],PileEngine.curve(seeds[i-1],depth,c).p,PileEngine.curve(seeds[i],depth,c).p);
    return {points:[...points.slice(1).reverse().map(([y,p])=>[-y,-p]),...points],pu:base.pu,referenceP,maxError,budget,range};
  }
  // French spreadsheets read ";" and a decimal comma, English ones "," and a point.
  function toCsv(rows) {
    const fr=lang==='fr',sep=fr?';':',';
    const cell=value=>{
      if(typeof value==='number')return Number.isFinite(value)?(fr?String(value).replace('.',','):String(value)):'';
      let s=String(value??'');if(/^[=+@-]/.test(s))s="'"+s;
      return /[;,"\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;
    };
    return '\uFEFF'+rows.map(row=>row.map(cell).join(sep)).join('\r\n');
  }
  function buildSpringCsv(c,result) {
    const rows=[L(
      ['noeud','z_m','profondeur_sol_m','largeur_m','y_relatif_m','p_kN_m','F_kN','tangente_kN_m2','couche','point','y_pieu_m','u_sol_m','profondeur_equivalente_m'],
      ['node','z_m','soil_depth_m','width_m','y_relative_m','p_kN_m','F_kN','tangent_kN_m2','layer','point','y_pile_m','u_soil_m','equivalent_depth_m'])];
    for(const spring of result.springs||PileEngine.springRows(result)) {
      const relative=spring.yRelative??spring.y,base=PileEngine.curve(relative,spring.soilDepth,c),range=Math.max(Math.abs(relative)*1.5,rangeHint(base));
      const sampled=sampleCurve(c,spring.soilDepth,range);
      for(const [y,p] of sampled.points){const response=PileEngine.curve(y,spring.soilDepth,c);rows.push([spring.node,spring.z,spring.soilDepth,spring.w,y,p,p*spring.w,response.tangent,spring.layer,L('courbe','curve'),'','',response.equivalentDepth]);}
      rows.push([spring.node,spring.z,spring.soilDepth,spring.w,relative,spring.p,spring.F,spring.tangent,spring.layer,L('mobilisé','mobilized'),spring.y,spring.ySoil??0,base.equivalentDepth]);
    }
    return toCsv(rows);
  }
  // items: [{item, result}], one per solved case.
  function buildResultCsv(items) {
    const head=L(
      ['cas','z_m','profondeur_sol_m','y_m','theta_rad','M_kNm','V_kN','p_kN_m','sigma_v_kPa','couche','u_sol_m','y_relatif_m','profondeur_equivalente_m','EI_secant_kNm2','courbure_1_m','N_kN'],
      ['case','z_m','soil_depth_m','y_m','theta_rad','M_kNm','V_kN','p_kN_m','sigma_v_kPa','layer','u_soil_m','y_relative_m','equivalent_depth_m','EI_secant_kNm2','curvature_1_m','N_kN']);
    return toCsv([head,...items.flatMap(({item,result})=>result.nodes.map(n=>[item.name,n.z,n.soilDepth,n.y,n.theta,n.M,n.V,n.p,n.sigma,n.layer?.name??n.layer,n.ySoil,n.yRelative,n.equivalentDepth,n.EI,n.kappa,result.N]))]);
  }
  return {sampleCurve,buildSpringCsv,buildResultCsv,toCsv,rangeHint};
})();
