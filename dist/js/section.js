'use strict';
// Pile sections: steel HP shapes and round reinforced concrete.
// Units: m, kN, kN·m, kPa; fc, fy in MPa. Compression positive. No access to the page.
globalThis.PileSection = (() => {
  // Depth, flange width, flange thickness, web thickness, fillet radius (mm).
  const HP={
    'HP200x54':[204,207,11.3,11.3,10],'HP250x62':[246,256,10.7,10.5,13],'HP250x85':[254,260,14.4,14.4,13],
    'HP310x79':[299,306,11,11,15],'HP310x94':[303,308,13.1,13.1,15],'HP310x110':[308,310,15.5,15.4,15],
    'HP310x125':[312,312,17.4,17.4,15],'HP310x132':[314,313,18.3,18.3,15],
    'HP360x108':[346,370,12.8,12.8,15],'HP360x132':[351,373,15.6,15.6,15],'HP360x152':[356,376,17.9,17.9,15],'HP360x174':[361,378,20.4,20.4,15],
  };
  // Canadian bars: diameter (mm) and area (mm²).
  const BARS={'15M':[16,200],'20M':[19.5,300],'25M':[25.2,500],'30M':[29.9,700],'35M':[35.7,1000],'45M':[43.7,1500],'55M':[56.4,2500]};
  const ES=2e8,EPS_CU=.0035,EPS_STEEL=.05,STRIPS=120,RING=72;

  // Bending about the strong axis pushes a flange against the soil, about the weak axis the depth of the shape.
  function hp(name,axis){
    const [d,b,t,w,r]=HP[name].map(v=>v/1000),web=d-2*t,strong=axis!=='weak';
    const fillet=(1-Math.PI/4)*r*r,own=.00755*r**4,offset=.2234*r;
    const A=2*b*t+web*w+4*fillet;
    const I=strong?(b*d**3-(b-w)*web**3)/12+4*(own+fillet*(web/2-offset)**2):(2*t*b**3+web*w**3)/12+4*(own+fillet*(w/2+offset)**2);
    return {A,I,S:2*I/(strong?d:b),width:strong?b:d};
  }

  const elasticModulus=fc=>(3000*Math.sqrt(fc)+6900)*1000;
  const crackingStress=fc=>.4*Math.sqrt(fc)*1000;
  function bars(c){
    const [diameter,area]=BARS[c.bar];
    return {As:c.bars*area*1e-6,radius:c.D/2-c.cover-diameter/2000,ratio:c.bars*area*1e-6/(Math.PI*c.D**2/4)};
  }
  function fibres(c){
    const R=c.D/2,list=[],{As,radius}=bars(c);
    for(let i=0;i<STRIPS;i++){const y=R*(2*(i+.5)/STRIPS-1);list.push([y,2*Math.sqrt(R*R-y*y)*2*R/STRIPS]);}
    const scale=Math.PI*R*R/list.reduce((a,f)=>a+f[1],0);list.forEach(f=>{f[1]*=scale;});
    // The bars are spread on their circle: the result does not depend on their orientation.
    const steel=Array.from({length:RING},(_,i)=>[radius*Math.cos(2*Math.PI*(i+.5)/RING),As/RING]);
    return {concrete:list,steel,R,radius,As};
  }
  // Parabola to 0.85 f′c, whose initial slope is Ec, then a line losing 15 % at 0.0038.
  function concreteStress(e,m){
    if(e<=0)return m.tension?m.Ec*e:0;
    if(e<m.e0)return m.peak*e/m.e0*(2-e/m.e0);
    return m.peak*(1-.15*Math.min(1,(e-m.e0)/(.0038-m.e0)));
  }
  function forces(centre,kappa,f,m){
    let N=0,M=0;
    for(const [y,a] of f.concrete){const s=concreteStress(centre+kappa*y,m)*a;N+=s;M+=s*y;}
    for(const [y,a] of f.steel){const e=centre+kappa*y,s=(Math.max(-m.fy,Math.min(m.fy,ES*e))-concreteStress(e,m))*a;N+=s;M+=s*y;}
    return {N,M};
  }
  // Strain at the centre that balances N, for a given curvature.
  function balance(N,kappa,f,m){
    let low=-.06-kappa*f.R,high=.004+kappa*f.R;
    for(let i=0;i<46;i++){const mid=(low+high)/2;if(forces(mid,kappa,f,m).N<N)low=mid;else high=mid;}
    const centre=(low+high)/2;return {centre,M:forces(centre,kappa,f,m).M,top:centre+kappa*f.R,bottom:centre-kappa*f.R,steel:centre-kappa*f.radius};
  }
  function largest(ok,high){let low=0;for(let i=0;i<40;i++){const mid=(low+high)/2;if(ok(mid))low=mid;else high=mid;}return low;}
  const material=(c,phiC,phiS,tension=false)=>{const Ec=elasticModulus(c.fc),peak=850*c.fc;return {Ec,peak:phiC*peak,e0:2*peak/Ec,fy:phiS*c.fy*1000,tension};};
  const squash=(c,f,m)=>m.peak*(Math.PI*f.R**2-f.As)+m.fy*f.As;
  // Largest curvature before the concrete crushes or a bar breaks, and points of the cracked branch.
  function crackedBranch(N,f,m,from,count){
    const end=largest(k=>{const s=balance(N,k,f,m);return s.top<=EPS_CU&&s.steel>=-EPS_STEEL;},.12/f.R);
    const start=Math.min(from||end/200,end/2);
    return Array.from({length:count},(_,i)=>{const k=start*(end/start)**(i/(count-1));return [k,balance(N,k,f,m).M];});
  }
  const cache=new Map();
  // Moment-curvature law and resistance for one axial force. null when the section cannot carry N.
  function concrete(c,N){
    const key=JSON.stringify([c.D,c.fc,c.fy,c.bars,c.bar,c.cover,c.phiC,c.phiS,N]);if(cache.has(key))return cache.get(key);
    const f=fibres(c),nominal=material(c,1,1),tension=material(c,1,1,true),factored=material(c,c.phiC,c.phiS);
    let result=null;
    if(N<.8*squash(c,f,nominal)&&N>-.95*nominal.fy*f.As){
      const fcr=crackingStress(c.fc),whole=k=>balance(N,k,f,tension);
      const kcr=largest(k=>{const s=whole(k);return s.bottom*tension.Ec>=-fcr&&s.top<=EPS_CU;},.01/f.R),Mcr=kcr>1e-9?whole(kcr).M:0;
      const cracked=crackedBranch(N,f,nominal,kcr,32),peak=Math.max(...cracked.map(p=>p[1])),brittle=peak<Mcr;
      const points=[[0,0]];
      if(Mcr>0&&!brittle)for(let i=1;i<=6;i++)points.push([kcr*i/6,whole(kcr*i/6).M]);
      else points.push([cracked[0][0]/2,balance(N,cracked[0][0]/2,f,nominal).M]);
      // Average curvature between cracks, short-term loading (EN 1992-1-1, 7.4.3): cracked and
      // uncracked curvatures weighted by 1 − (Mcr/M)² and (Mcr/M)².
      const stiffened=!brittle&&Mcr>0,add=(k,M)=>{
        const w=stiffened?(Mcr/M)**2:0,mean=(1-w)*k+w*Math.min(k,M*kcr/Mcr),[k0,M0]=points.at(-1);
        if(mean>k0*(1+1e-9)&&M>M0)points.push([mean,M]);else if(k>k0*(1+1e-9)&&M<=M0&&M0>=peak*(1-1e-9)&&M>=.95*peak)points.push([k,M0]);
      };
      cracked.forEach(([k,M],i)=>{
        const [a,b]=i?cracked[i-1]:[0,0];
        if(stiffened)for(const r of [1.02,1.05,1.1,1.2,1.35])if(r*Mcr>b&&r*Mcr<M)add(a+(k-a)*(r*Mcr-b)/(M-b),r*Mcr);
        if(!stiffened||M>Mcr)add(k,M);
      });
      const carries=N<.8*squash(c,f,factored)&&N>-.95*factored.fy*f.As;
      const Mr=carries?Math.max(0,...crackedBranch(N,f,factored,0,32).map(p=>p[1])):0;
      result={curve:points.map(([k,M])=>[Number(k.toPrecision(10)),Number(M.toPrecision(10))]),Mcr,Mn:points.at(-1)[1],Mr,brittle,EI:points[1][1]/points[1][0]};
    }
    if(cache.size>200)cache.clear();
    cache.set(key,result);return result;
  }
  // P-multiplier of a row (AASHTO LRFD, Table 10.7.2.4-1), interpolated between 3 and 5 diameters.
  const ROWS=[[.8,1],[.4,.85],[.3,.7]];
  function groupMultiplier(group,D){
    if(!group)return 1;
    const t=Math.max(0,Math.min(1,(group.spacing/D-3)/2)),at=row=>ROWS[row][0]+t*(ROWS[row][1]-ROWS[row][0]);
    if(group.row!=='average')return at(Number(group.row)-1);
    let sum=0;for(let i=0;i<group.rows;i++)sum+=at(Math.min(i,2));return sum/group.rows;
  }
  return {HP,BARS,hp,bars,concrete,elasticModulus,crackingStress,groupMultiplier};
})();
