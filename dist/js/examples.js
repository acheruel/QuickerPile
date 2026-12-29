"use strict";
// Values a section needs when it is chosen for the first time.
const SECTION_DEFAULTS={
  hp:{hp:'HP310x110',axis:'strong',Fy:350,phi:.95},
  concrete:{fc:35,fy:400,bars:12,bar:'25M',cover:.09,phiC:.75,phiS:.9},
};
// Example projects. Names follow the language of the page; the numbers are illustrative.

function example(name,edit){
  const p={...PileEngine.defaults(),...REINFORCED()};p.name=name;p.cases=[{name:L('Cas 1','Case 1'),H:100,M:0,head:'free'}];
  edit(p,p.cases[0]);return p;
}
const REINFORCED=()=>({section:'concrete',...SECTION_DEFAULTS.concrete});
const HP_PILE=()=>({section:'hp',...SECTION_DEFAULTS.hp,D:PileSection.hp(SECTION_DEFAULTS.hp.hp,SECTION_DEFAULTS.hp.axis).width,E:200});
const defaultEI=p=>p.E*1e6*Math.PI/64*p.D**4;
const EXAMPLES=[
  {id:'default',panel:'pile',title:()=>L('Argile et sable','Clay and sand'),sub:()=>L('Pieu en béton armé, trois cas','Reinforced concrete pile, three cases'),
    build:()=>({...PileEngine.defaults(),...REINFORCED()})},
  {id:'tube',panel:'soil',title:()=>L('Tube d’acier ancré au rocher','Steel tube socketed in rock'),sub:()=>L('Longueur libre, argile raide, roche faible','Free length, stiff clay, weak rock'),
    build(){return example(this.title(),(p,c)=>{
      const [clay]=p.layers;Object.assign(p,{L:14,free:2,D:.61,section:'tube',E:200,t:.0127,water:3});
      p.layers=[{...clay,name:L('Argile raide','Stiff clay'),bottom:8,type:'stiff_clay',suTop:80,suBottom:120,eps50:.006,suAvg:0},
        {...clay,name:L('Roche faible','Weak rock'),top:8,bottom:12,type:'weak_rock',gammaDry:22,gammaSat:23,qu:3000,Erm:500000,RQD:40,krm:.0002}];
      Object.assign(c,{H:120,M:60,N:600});
    });}},
  {id:'hp',panel:'pile',title:()=>L('Pieu HP de culée intégrale','Integral abutment HP pile'),sub:()=>L('Rangée de pieux, déplacement thermique imposé','Row of piles, imposed thermal displacement'),
    build(){return example(this.title(),p=>{
      Object.assign(p,HP_PILE(),{group:{spacing:1.2,row:'1',rows:1}});
      p.cases=[{name:L('Contraction','Contraction'),H:0,M:0,N:600,head:'clamped',yHead:.01,thetaHead:0},{name:L('Dilatation','Expansion'),H:0,M:0,N:600,head:'clamped',yHead:-.008,thetaHead:0}];
    });}},
  {id:'iso',panel:'soil',title:()=>L('Argile ISO (essais DSS)','ISO clay (DSS tests)'),sub:()=>L('OCR variable, avec décollement','Variable OCR, with gapping'),
    build(){return example(this.title(),p=>{p.layers=[{...p.layers[0],name:L('Argile','Clay'),type:'iso_clay',bottom:16,ocrTop:10,ocrBottom:4,plasticity:20,gap:'yes',teRatio:.9,alphaAvg:0,su0:0}];});}},
  {id:'reese',panel:'soil',title:()=>L('Sable de Reese','Reese sand'),sub:()=>'φ′ = 34°, k = 30 000 kN/m³',
    build(){return example(this.title(),p=>{p.layers=[{...p.layers[1],type:'reese_sand',top:0}];});}},
  {id:'georgiadis',panel:'soil',title:()=>L('Profil multicouche','Layered profile'),sub:()=>L('Profondeurs équivalentes de Georgiadis','Georgiadis equivalent depths'),
    build(){return example(this.title(),p=>{p.layering='georgiadis';});}},
  {id:'sections',panel:'pile',title:()=>L('Rigidité variable et effort axial','Variable stiffness and axial load'),sub:()=>L('Deux tronçons, N = 1000 kN, second ordre','Two segments, N = 1000 kN, second order'),
    build(){return example(this.title(),(p,c)=>{p.section='solid';const EI=Math.round(defaultEI(p));p.sections=[{top:0,bottom:4,EI},{top:4,bottom:16,EI:Math.round(.4*EI)}];c.N=1000;});}},
  {id:'cracked',panel:'pile',title:()=>L('Section fissurée','Cracked section'),sub:()=>L('Loi moment-courbure saisie','User moment-curvature law'),
    build(){return example(this.title(),(p,c)=>{p.section='solid';p.momentCurve=defaultMomentCurve(defaultEI(p));p.curveN=0;c.N=0;c.H=200;});}},
  {id:'head',panel:'cases',title:()=>L('Déplacement imposé en tête','Imposed head displacement'),sub:()=>L('5 mm, rotation bloquée','5 mm, fixed rotation'),
    build(){return example(this.title(),(p,c)=>{Object.assign(c,{H:0,head:'clamped',yHead:.005,thetaHead:0});});}},
  {id:'distributed',panel:'cases',title:()=>L('Charge répartie triangulaire','Triangular distributed load'),sub:()=>L('40 à 0 kN/m sur 8 m','40 to 0 kN/m over 8 m'),
    build(){return example(this.title(),(p,c)=>{c.H=0;c.distributed=[{top:0,bottom:8,qTop:40,qBottom:0}];});}},
  {id:'motion',panel:'cases',title:()=>L('Mouvement du sol','Soil movement'),sub:()=>L('20 mm au terrain, 0 à la pointe','20 mm at the ground line, 0 at the toe'),
    build(){return example(this.title(),(p,c)=>{c.H=30;c.soilMovement=[[0,.02],[6,.01],[16,0]];});}},
];
// Cracked concrete shape: uncracked slope, cracked slope, plateau.
function defaultMomentCurve(EI){return [[0,0],[1e-4,EI*1e-4],[.002,EI*4.8e-4],[.02,EI*4.08e-3]].map(([k,m])=>[k,Math.round(m*10)/10]);}
