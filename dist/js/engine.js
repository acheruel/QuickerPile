'use strict';
// Laterally loaded pile: Euler-Bernoulli beam on nonlinear p-y springs.
// Units: m, kN, kN·m, kPa; E entered in GPa. No access to the page or the network.
globalThis.PileEngine = (() => {
  let language='fr';
  const tr=(fr,en)=>language==='en'?en:fr;
  function setLanguage(value){language=value==='en'?'en':'fr';}
  // An error the load stepping may recover from carries a code; the message is for the user.
  function failure(code,fr,en){const error=Error(tr(fr,en));error.code=code;return error;}
  const COHESIVE=['clay','stiff_clay','iso_clay'],SOIL_LAWS=[...COHESIVE,'sand','reese_sand'],LAYER_TYPES=[...SOIL_LAWS,'weak_rock','linear','user'];
  const PROJECT_KEYS=['schemaVersion','name','author','date','comment','L','free','D','section','E','t','I','water','n','tolerance','maxIterations','steps','regularization','layers','cases','N','mode','kind','layering','sections','momentCurve','curveN','hp','axis','Fy','phi','fc','fy','bars','bar','cover','phiC','phiS','group'];
  const LAYER_KEYS=['name','top','bottom','type','gammaDry','gammaSat','suTop','suBottom','eps50','J','phi','k','multiplier','curves','kind','suAvg','qu','Erm','RQD','krm','ocrTop','ocrBottom','plasticity','gap','teRatio','alphaAvg','su0'];
  function alphaLayers(c){const limit=Math.min(c.L-c.free,20*c.D);return c.layers.filter(l=>l?.top<limit&&l?.bottom>0);}
  function defaults() { return {
    schemaVersion:1,name:tr('Pieu dans argile et sable','Pile in clay and sand'),author:'',date:'',comment:'',
    L:16,free:0,D:.8,section:'solid',E:30,t:.025,I:.02,water:2,n:60,tolerance:1e-7,maxIterations:80,steps:10,regularization:1e-4,
    layers:[{name:tr('Argile molle','Soft clay'),top:0,bottom:6,type:'clay',gammaDry:18,gammaSat:20,suTop:35,suBottom:55,eps50:.01,J:.5,phi:32,k:20000,multiplier:1,curves:[]},
      {name:tr('Sable','Sand'),top:6,bottom:16,type:'sand',gammaDry:18,gammaSat:20,suTop:50,suBottom:70,eps50:.01,J:.5,phi:34,k:30000,multiplier:1,curves:[]}],
    cases:[{name:tr('H, tête libre','H, free head'),H:100,M:0,head:'free'},{name:tr('H, rotation bloquée','H, fixed rotation'),H:100,M:0,head:'fixed'},{name:'H + M',H:100,M:50,head:'free'}]
  }; }
  function validate(c) {
    const errors=[], bad=(fr,en)=>errors.push(tr(fr,en));
    const num=(x,label,min,max,strict=false)=>{
      if(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max&&!(strict&&x===min))return;
      const range=(strict?'> ':'≥ ')+min+', ≤ '+max;
      bad(label+' hors limites ('+range+').',label+' out of range ('+range+').');
    };
    if(!c||typeof c!=='object'||Array.isArray(c))return {ok:false,errors:[tr('Projet : objet JSON attendu.','Project: JSON object expected.')]};
    const keys=(o,allowed,label)=>{for(const k of Object.keys(o))if(!allowed.includes(k))bad(label+' : paramètre non pris en charge « '+k+' ».',label+': unsupported parameter “'+k+'”.');};
    keys(c,PROJECT_KEYS,tr('Projet','Project'));
    for(const k of ['name','author','date','comment']){
      const max=k==='comment'?5000:200;
      if(c[k]!==undefined&&(typeof c[k]!=='string'||c[k].length>max))bad(k+' : texte de '+max+' caractères au plus.',k+': text of at most '+max+' characters.');
    }
    if(typeof c.date==='string'&&c.date!==''){
      const parsed=new Date(c.date+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==c.date)bad('Date : format AAAA-MM-JJ requis.','Date: YYYY-MM-DD required.');
    }
    if(c.schemaVersion!==1)bad('Version de projet non reconnue.','Unknown project version.');
    num(c.L,tr('Longueur','Length'),0,1000,true);num(c.free,tr('Longueur libre','Free length'),0,c.L);
    if(c.free>=c.L)bad('La longueur libre doit être inférieure à L.','The free length must be less than L.');
    num(c.D,tr('Diamètre','Diameter'),0,100,true);num(c.E,tr('Module E','Modulus E'),0,1000,true);num(c.water,tr('Nappe','Water table'),0,10000);
    if(!['solid','tube','custom','hp','concrete'].includes(c.section))bad('Section inconnue.','Unknown section.');
    if(c.section==='tube'){num(c.t,tr('Épaisseur','Thickness'),0,c.D/2,true);if(c.t>=c.D/2)bad('Le tube exige 0 < t < D/2.','A tube needs 0 < t < D/2.');}
    if(c.section==='custom')num(c.I,tr('Inertie I','Inertia I'),0,1e8,true);
    if(c.section==='hp'){
      if(!Object.hasOwn(PileSection.HP,String(c.hp)))bad('Profilé HP inconnu.','Unknown HP shape.');
      if(!['strong','weak'].includes(c.axis))bad('Axe de flexion inconnu.','Unknown bending axis.');
      num(c.Fy,'Fy (MPa)',100,1000);num(c.phi,'φ',.1,1);
    }
    if(c.section==='concrete'){
      num(c.fc,'f′c (MPa)',20,60);num(c.fy,'fy (MPa)',200,600);num(c.phiC,'φc',.1,1);num(c.phiS,'φs',.1,1);
      if(!Object.hasOwn(PileSection.BARS,String(c.bar)))bad('Barre inconnue.','Unknown bar.');
      num(c.bars,tr('Nombre de barres','Number of bars'),6,100);if(!Number.isInteger(c.bars))bad('Le nombre de barres doit être entier.','The number of bars must be an integer.');
      num(c.cover,tr('Enrobage (m)','Cover (m)'),.02,.3);
      if(!errors.length){
        const {radius}=PileSection.bars(c),gap=2*radius*Math.sin(Math.PI/c.bars)-PileSection.BARS[c.bar][0]/1000;
        if(!(radius>c.D/8))bad('Enrobage trop grand pour ce diamètre.','Cover too large for this diameter.');
        else if(gap<.02)bad('Barres trop serrées : moins de 20 mm entre elles.','Bars too close: less than 20 mm between them.');
      }
      if(c.sections!==undefined||c.momentCurve!==undefined)bad('La section en béton armé calcule sa loi M–κ : retirer les tronçons ou la loi saisie.','The reinforced concrete section computes its M–κ law: remove the segments or the entered law.');
    }
    if(c.group!==undefined){
      const g=c.group;
      if(!g||typeof g!=='object'||Array.isArray(g))bad('Groupe de pieux invalide.','Invalid pile group.');
      else {
        keys(g,['spacing','row','rows'],tr('Groupe','Group'));
        num(g.spacing,tr('Entraxe (m)','Spacing (m)'),0,1000,true);
        if(g.spacing<3*c.D*(1-1e-9))bad('Entraxe inférieur à 3 D : hors de la table des multiplicateurs de groupe.','Spacing below 3 D: outside the table of group multipliers.');
        if(!['1','2','3','average'].includes(g.row))bad('Rangée du groupe inconnue.','Unknown group row.');
        num(g.rows,tr('Nombre de rangées','Number of rows'),1,50);if(!Number.isInteger(g.rows))bad('Le nombre de rangées doit être entier.','The number of rows must be an integer.');
      }
    }
    num(c.n,tr('Nombre d’éléments','Number of elements'),4,400);
    if(!Number.isInteger(c.n))bad('Le nombre d’éléments doit être entier.','The number of elements must be an integer.');
    num(c.tolerance,tr('Tolérance','Tolerance'),1e-10,1e-3);num(c.maxIterations,tr('Itérations','Iterations'),1,300);num(c.steps,tr('Paliers','Load steps'),1,100);
    if(!Number.isInteger(c.maxIterations)||!Number.isInteger(c.steps))bad('Itérations et paliers : entiers requis.','Iterations and load steps must be integers.');
    num(c.regularization,tr('Régularisation (fraction de y50)','Regularization (fraction of y50)'),1e-8,.01);
    if(c.N!==undefined)num(c.N,tr('N axial','Axial N'),-1e8,1e8);
    if(c.layering!==undefined&&!['none','georgiadis'].includes(c.layering))bad('Correction multicouche inconnue.','Unknown layering correction.');
    function bending(points,label){
      if(!Array.isArray(points)||points.length<2||points.length>500){bad(label+' : 2 à 500 points [courbure, moment] requis.',label+': 2 to 500 [curvature, moment] points required.');return;}
      let x=-1,m=-1;
      for(const p of points){
        if(!Array.isArray(p)||p.length!==2){bad(label+' : point invalide.',label+': invalid point.');continue;}
        num(p[0],label+tr(', courbure (1/m)',', curvature (1/m)'),0,10);num(p[1],label+tr(', moment (kN·m)',', moment (kN·m)'),0,1e9);
        if(p[0]<=x||p[1]<m)bad(label+' : courbures croissantes et moments non décroissants requis.',label+': increasing curvatures and non-decreasing moments required.');
        x=p[0];m=p[1];
      }
      if(points[0]?.[0]!==0||points[0]?.[1]!==0)bad(label+' : premier point [0, 0] requis.',label+': the first point must be [0, 0].');
      if(!(points[1]?.[1]>0))bad(label+' : première pente positive requise.',label+': the first slope must be positive.');
    }
    if(c.momentCurve!==undefined){bending(c.momentCurve,tr('Loi M–κ','M–κ law'));num(c.curveN,tr('N de la loi M–κ','N of the M–κ law'),-1e8,1e8);}
    if(c.sections!==undefined){
      if(!Array.isArray(c.sections)||!c.sections.length||c.sections.length>30)bad('Rigidité variable : 1 à 30 tronçons requis.','Variable stiffness: 1 to 30 segments required.');
      else {
        let end=0;
        for(const s of c.sections){
          if(!s||typeof s!=='object'){bad('Tronçon invalide.','Invalid segment.');continue;}
          keys(s,['top','bottom','EI','momentCurve','curveN'],tr('Tronçon','Segment'));
          num(s.top,tr('Haut du tronçon','Segment top'),0,c.L);num(s.bottom,tr('Bas du tronçon','Segment bottom'),0,c.L);num(s.EI,tr('EI du tronçon (kN·m²)','Segment EI (kN·m²)'),0,1e14,true);
          if(Math.abs(s.top-end)>1e-8||s.bottom<=s.top)bad('Les tronçons doivent se suivre depuis la tête.','Segments must follow each other from the head.');
          end=s.bottom;
          if(s.momentCurve!==undefined){bending(s.momentCurve,tr('Loi M–κ du tronçon','Segment M–κ law'));num(s.curveN,tr('N de la loi M–κ du tronçon','N of the segment M–κ law'),-1e8,1e8);}
        }
        if(Math.abs(end-c.L)>1e-8)bad('Les tronçons doivent couvrir toute la longueur L.','Segments must cover the whole length L.');
      }
      if(c.momentCurve!==undefined)bad('Avec des tronçons, saisir la loi M–κ dans chaque tronçon.','With segments, enter the M–κ law in each segment.');
    }
    for(const key of ['mode','kind'])if(c[key]!==undefined&&c[key]!=='static')bad('Seul le chargement statique est pris en charge.','Only static loading is supported.');
    if(!Array.isArray(c.layers)||!c.layers.length||c.layers.length>30)bad('Le profil exige 1 à 30 couches.','The profile needs 1 to 30 layers.');
    else {
      let bottom=0;
      c.layers.forEach((l,i)=>{
        const lab=tr('Couche ','Layer ')+(i+1);
        if(!l||typeof l!=='object'){bad(lab+' invalide.',lab+' is invalid.');return;}
        const at=(x,fr,en,...range)=>num(x,lab+', '+tr(fr,en),...range);
        const wrong=(fr,en)=>bad(lab+' : '+fr,lab+': '+en);
        keys(l,LAYER_KEYS,lab);
        if(l.name!==undefined&&(typeof l.name!=='string'||l.name.length>200))wrong('nom de 200 caractères au plus.','name of at most 200 characters.');
        at(l.top,'haut','top',0,10000);at(l.bottom,'bas','bottom',0,10000,true);
        if(Math.abs(l.top-bottom)>1e-8||l.bottom<=l.top)wrong('les couches doivent se suivre depuis le terrain.','layers must follow each other from the ground line.');
        bottom=l.bottom;
        at(l.gammaDry,'γ total','total γ',0,100);at(l.gammaSat,'γ saturé','saturated γ',9.81,100,true);at(l.multiplier,'multiplicateur p','p-multiplier',0,10,true);
        if(!LAYER_TYPES.includes(l.type))wrong('modèle de sol inconnu.','unknown soil model.');
        if(c.layering==='georgiadis'&&!SOIL_LAWS.includes(l.type))wrong('la correction de Georgiadis ne s’applique pas aux roches, aux ressorts linéaires et aux courbes saisies.','the Georgiadis correction does not apply to rock, linear springs or user curves.');
        if(l.kind!==undefined&&l.kind!=='static')wrong('chargement cyclique non pris en charge.','cyclic loading is not supported.');
        if(['clay','stiff_clay'].includes(l.type)){at(l.suTop,'Su haut','Su top',0,10000,true);at(l.suBottom,'Su bas','Su bottom',0,10000,true);at(l.eps50,'ε50','ε50',0,.1,true);if(l.type==='clay')at(l.J,'J','J',.25,.5);}
        if(l.type==='stiff_clay'){
          if(l.suAvg!==undefined)at(l.suAvg,'Su moyen (0 = calculé)','average Su (0 = computed)',0,10000);
          if(!(l.suAvg>0)&&c.layers.slice(0,i).some(a=>!COHESIVE.includes(a?.type)))wrong('Su moyen à saisir sous une couche non cohésive.','enter the average Su below a cohesionless layer.');
        }
        if(['sand','reese_sand'].includes(l.type)){at(l.phi,'φ′','φ′',20,45);at(l.k,'k','k',0,1e9,true);}
        if(l.type==='iso_clay'){
          at(l.suTop,'Su DSS haut','Su DSS top',0,10000,true);at(l.suBottom,'Su DSS bas','Su DSS bottom',0,10000,true);
          at(l.ocrTop,'OCR haut','OCR top',.1,10);at(l.ocrBottom,'OCR bas','OCR bottom',.1,10);at(l.plasticity,'Ip (%)','PI (%)',0,100);
          if(!['yes','no'].includes(l.gap))wrong('choisir avec ou sans décollement.','choose with or without gapping.');
          at(l.teRatio,'Su TE / DSS','Su TE / DSS',.1,1.5);at(l.alphaAvg??0,'α moyen (0 = calculé)','average α (0 = computed)',0,1);at(l.su0??0,'Su DSS au terrain (0 = calculé)','Su DSS at the ground line (0 = computed)',0,10000);
          if(!(l.alphaAvg>0)&&l.top<c.L-c.free&&alphaLayers(c).some(a=>!COHESIVE.includes(a?.type)))wrong('α moyen à saisir pour un profil mixte.','enter the average α for a mixed profile.');
          if(!(l.su0>0)&&!COHESIVE.includes(c.layers[0]?.type))wrong('Su DSS au terrain à saisir sous un sol non cohésif.','enter Su DSS at the ground line below a cohesionless soil.');
        }
        if(l.type==='linear')at(l.k,'K (kN/m²)','K (kN/m²)',0,1e9,true);
        if(l.type==='weak_rock'){
          at(l.qu,'qu','qu',0,1e6,true);at(l.Erm,'Erm','Erm',0,1e9,true);at(l.RQD,'RQD','RQD',0,100);at(l.krm,'krm','krm',.00005,.0005);
          let start=i;while(start>0&&c.layers[start-1]?.type==='weak_rock')start--;
          const xr=Math.min(3*c.D,Math.max(0,Math.min(l.bottom,c.L-c.free)-c.layers[start]?.top));
          const ratio=(1-2*l.RQD/300)*l.qu*c.D*Math.min(1+1.4*xr/c.D,5.2)/(l.Erm*Math.min(100+400*xr/(3*c.D),500));
          if(ratio>16*l.krm*c.D)wrong('Erm trop faible pour qu et krm : la branche élastique dépasse le plateau.','Erm too low for qu and krm: the elastic branch runs past the plateau.');
        }
        if(l.type==='user'){
          if(!Array.isArray(l.curves)||l.curves.length<2||l.curves.length>100)wrong('2 à 100 courbes p-y à des profondeurs distinctes requises.','2 to 100 p-y curves at distinct depths required.');
          else {
            let prev=-Infinity;
            l.curves.forEach(r=>{
              if(!r||typeof r!=='object'){wrong('courbe invalide.','invalid curve.');return;}
              keys(r,['z','points'],lab);
              at(r.z,'profondeur de courbe','curve depth',0,10000);if(r.z<=prev)wrong('profondeurs de courbes croissantes requises.','curve depths must increase.');prev=r.z;
              if(!Array.isArray(r.points)||r.points.length<2||r.points.length>1000){wrong('2 à 1000 points par courbe requis.','2 to 1000 points per curve required.');return;}
              let py=-Infinity,pp=-Infinity;
              r.points.forEach((p,q)=>{
                if(!Array.isArray(p)||p.length!==2){wrong('point [y, p] requis.','[y, p] point required.');return;}
                at(p[0],'y','y',0,100);at(p[1],'p','p',0,1e9);
                if(p[0]<=py||p[1]<pp)wrong('y croissant et p non décroissant requis.','increasing y and non-decreasing p required.');
                if(q===0&&(p[0]!==0||p[1]!==0))wrong('le premier point doit être [0, 0].','the first point must be [0, 0].');
                py=p[0];pp=p[1];
              });
              if(r.points[1]?.[1]===0&&r.points.some(p=>p?.[1]>0))wrong('première pente positive requise, sauf pour une courbe nulle.','the first slope must be positive, except for a zero curve.');
            });
            if(l.curves[0]?.z>l.top||l.curves.at(-1)?.z<Math.min(l.bottom,c.L-c.free))wrong('les courbes doivent couvrir toute la couche.','the curves must cover the whole layer.');
          }
        }
      });
      if(bottom<c.L-c.free-1e-8)bad('Le profil de sol doit couvrir toute la longueur fichée.','The soil profile must cover the whole embedded length.');
    }
    if(!Array.isArray(c.cases)||!c.cases.length||c.cases.length>20)bad('Le projet exige 1 à 20 cas.','The project needs 1 to 20 load cases.');
    else c.cases.forEach((a,i)=>{
      const lab=tr('Cas ','Case ')+(i+1);
      if(!a||typeof a!=='object'){bad(lab+' invalide.',lab+' is invalid.');return;}
      const at=(x,fr,en,...range)=>num(x,lab+', '+tr(fr,en),...range);
      const wrong=(fr,en)=>bad(lab+' : '+fr,lab+': '+en);
      keys(a,['name','H','M','head','N','kind','yHead','thetaHead','distributed','soilMovement'],lab);
      if(a.name!==undefined&&(typeof a.name!=='string'||a.name.length>200))wrong('nom de 200 caractères au plus.','name of at most 200 characters.');
      at(a.H,'H','H',-1e7,1e7);at(a.M,'M','M',-1e8,1e8);
      if(!['free','fixed','displacement','clamped'].includes(a.head))wrong('condition en tête inconnue.','unknown head condition.');
      if(['displacement','clamped'].includes(a.head))at(a.yHead,'déplacement en tête (m)','head displacement (m)',-100,100);
      else if(a.yHead!==undefined&&a.yHead!==0)wrong('un déplacement en tête exige la condition correspondante.','a head displacement needs the matching head condition.');
      if(['fixed','clamped'].includes(a.head))at(a.thetaHead??0,'rotation en tête (rad)','head rotation (rad)',-10,10);
      else if(a.thetaHead!==undefined&&a.thetaHead!==0)wrong('une rotation en tête exige la condition correspondante.','a head rotation needs the matching head condition.');
      if(a.distributed!==undefined){
        if(!Array.isArray(a.distributed)||a.distributed.length>20)wrong('20 charges réparties au plus.','at most 20 distributed loads.');
        else {
          let end=0;
          a.distributed.forEach(q=>{
            if(!q||typeof q!=='object'||Array.isArray(q)){wrong('charge répartie invalide.','invalid distributed load.');return;}
            keys(q,['top','bottom','qTop','qBottom'],lab);
            at(q.top,'haut de la charge','load top',0,c.L);at(q.bottom,'bas de la charge','load bottom',0,c.L);
            at(q.qTop,'q haut (kN/m)','q top (kN/m)',-1e6,1e6);at(q.qBottom,'q bas (kN/m)','q bottom (kN/m)',-1e6,1e6);
            if(q.bottom<=q.top||q.top<end)wrong('charges réparties ordonnées et sans chevauchement requises.','distributed loads must be ordered and must not overlap.');
            end=q.bottom;
          });
        }
      }
      if(a.soilMovement!==undefined){
        if(!Array.isArray(a.soilMovement)||a.soilMovement.length>100||a.soilMovement.length===1)wrong('mouvement du sol : 2 à 100 points requis.','soil movement: 2 to 100 points required.');
        else {
          let prev=-1;
          a.soilMovement.forEach(p=>{
            if(!Array.isArray(p)||p.length!==2){wrong('mouvement du sol : point [profondeur, u] requis.','soil movement: [depth, u] point required.');return;}
            at(p[0],'profondeur du mouvement','movement depth',0,c.L-c.free);at(p[1],'déplacement du sol (m)','soil displacement (m)',-100,100);
            if(p[0]<=prev)wrong('mouvement du sol : profondeurs croissantes requises.','soil movement: depths must increase.');
            prev=p[0];
          });
          if(a.soilMovement.length&&(a.soilMovement[0]?.[0]!==0||Math.abs(a.soilMovement.at(-1)?.[0]-(c.L-c.free))>1e-8))wrong('le mouvement du sol doit aller du terrain à la pointe.','the soil movement must run from the ground line to the toe.');
        }
      }
      if(a.N!==undefined)at(a.N,'N axial','axial N',-1e8,1e8);
      const axial=a.N??c.N??0;
      for(const s of c.sections||[c])if(s?.momentCurve&&s.curveN!==axial)wrong('la loi M–κ doit être établie pour le même N que le cas.','the M–κ law must be established for the same N as the case.');
      if(a.kind!==undefined&&a.kind!=='static')wrong('seul le chargement statique est pris en charge.','only static loading is supported.');
    });
    return {ok:!errors.length,errors};
  }
  function sigma(depth,c){let sig=0;for(const l of c.layers){const b=Math.min(depth,l.bottom),a=l.top;if(b<=a)continue;const dry=Math.max(0,Math.min(b,c.water)-a),wet=(b-a)-dry;sig+=dry*l.gammaDry+wet*(l.gammaSat-9.81);}return sig;}
  function suAverage(depth,c){let total=0;for(const l of c.layers){const h=Math.min(depth,l.bottom)-l.top;if(h<=0)continue;total+=l.suTop*h+.5*(l.suBottom-l.suTop)*h*h/(l.bottom-l.top);}return total/depth;}
  function layerAt(depth,c){return c.layers.find(l=>depth>=l.top-1e-10&&depth<l.bottom-1e-10)||c.layers.at(-1);}
  function rockTop(l,c){let i=c.layers.indexOf(l);while(i>0&&c.layers[i-1].type==='weak_rock')i--;return c.layers[i].top;}
  const isoP=[0,.05,.2,.3,.4,.5,.6,.7,.8,.9,.975,1];
  // y/D at the resistance levels above, for OCR <= 2, 4 and 10 (Jeanjean et al. 2017, ISO 19901-4).
  // First block: Ip > 30; second block: Ip <= 30.
  const isoY=[[[0,.0003,.003,.0053,.009,.014,.022,.032,.05,.082,.15,.25],[0,.0004,.004,.008,.015,.024,.036,.055,.084,.14,.23,.3],[0,.0005,.005,.011,.021,.034,.052,.078,.12,.19,.3,.4]],[[0,.0001,.001,.0018,.003,.0048,.0073,.011,.017,.027,.05,.083],[0,.0002,.002,.004,.0075,.012,.018,.027,.042,.07,.11,.15],[0,.0003,.0033,.0073,.014,.023,.035,.052,.08,.13,.2,.27]]];
  const sandAs=[[0,2.88],[.5,2.497],[1,2.113],[1.5,1.73],[2,1.47],[2.5,1.24],[3,1.05],[3.5,.95],[4,.9],[4.5,.88],[5,.88]];
  // Reese, Cox and Koop (1974), static loading: As above, Bs below, digitized from a reproduction of the curve.
  const sandBs=[[0,2.2],[.25,2.06058],[.5,1.90901],[.75,1.75706],[1,1.6062],[1.25,1.45879],[1.5,1.31352],[1.75,1.19816],[2,1.0946],[2.25,.99472],[2.5,.89609],[2.75,.7974],[3,.71742],[3.25,.65983],[3.5,.61231],[3.75,.56916],[4,.54395],[4.25,.52071],[4.5,.50443],[4.75,.5],[5,.5]];
  function tableValue(x,points){if(x>=points.at(-1)[0])return points.at(-1)[1];let i=1;while(x>points[i][0])i++;return points[i-1][1]+(points[i][1]-points[i-1][1])*(x-points[i-1][0])/(points[i][0]-points[i-1][0]);}
  function strength(depth,l){return l.suTop+(l.suBottom-l.suTop)*Math.max(0,Math.min(1,(depth-l.top)/(l.bottom-l.top)));}
  function isoPoints(depth,l,c,pu){const ocr=l.ocrTop+(l.ocrBottom-l.ocrTop)*Math.max(0,Math.min(1,(depth-l.top)/(l.bottom-l.top))),j=ocr<=4?0:1,t=Math.max(0,Math.min(1,(ocr-(j?4:2))/(j?6:2))),columns=isoY[l.plasticity>30?0:1];return isoP.map((p,i)=>[(columns[j][i]*(1-t)+columns[j+1][i]*t)*c.D,p*pu]);}
  function integral(fn,a,b,n=100){let sum=fn(a)+fn(b);for(let i=1;i<n;i++)sum+=(i%2?4:2)*fn(a+(b-a)*i/n);return sum*(b-a)/(3*n);}
  const soilCache=new WeakMap();
  function prepareSoil(c){
    if(c._soil)return c;
    if(c.layering!=='georgiadis'&&!c.layers.some(l=>l.type==='iso_clay'))return c;
    if(c.layering==='georgiadis'&&c.layers.some(l=>!['clay','stiff_clay','sand','reese_sand','iso_clay'].includes(l.type)))throw failure('input','La correction de Georgiadis ne s’applique pas aux roches, aux ressorts linéaires et aux courbes saisies.','The Georgiadis correction does not apply to rock, linear springs or user curves.');
    const key=JSON.stringify([c.D,c.L,c.free,c.water,c.layering,c.group,c.layers.map(({curves,...l})=>l)]),cached=soilCache.get(c);if(cached?.key===key)return cached.value;
    const context={...c,_soil:{depths:c.layers.map(l=>l.top),alpha:0}};
    if(c.layers.some(l=>l.type==='iso_clay')&&alphaLayers(c).every(l=>['clay','stiff_clay','iso_clay'].includes(l.type))){
      const limit=Math.min(c.L-c.free,20*c.D);let sum=0;
      for(const l of alphaLayers(c)){const b=Math.min(limit,l.bottom);if(b<=l.top)continue;
        sum+=integral(x=>{const sig=sigma(x,c);if(!sig)return 0;const psi=strength(x,l)/sig;return Math.min(1,.5*Math.pow(psi,psi<=1?-.5:-.25));},l.top,b,200);}
      context._soil.alpha=sum/limit;
    }
    if(c.layering==='georgiadis'){
      let force=0;
      for(let i=0;i<c.layers.length;i++){
        const l=c.layers[i];if(i){
          const material={...l,top:0,bottom:10000,suBottom:l.suTop,ocrBottom:l.ocrTop},homogeneous={...context,layers:[material]};
          const sum=h=>integral(x=>rawCurve(0,x,homogeneous,x,material).pu,0,h);
          let high=Math.max(l.top,1);while(sum(high)<force){high*=2;if(high>10000)throw failure('input','Profondeur équivalente de Georgiadis introuvable.','No Georgiadis equivalent depth found.');}
          let low=0;for(let j=0;j<40;j++){const m=(low+high)/2;if(sum(m)<force)low=m;else high=m;}context._soil.depths[i]=(low+high)/2;
        }
        const end=Math.min(l.bottom,c.L-c.free);if(end>l.top)force+=integral(x=>rawCurve(0,x,context,context._soil.depths[i]+x-l.top,l).pu,l.top,end);
      }
    }
    soilCache.set(c,{key,value:context});return context;
  }
  function interpolate(y,points){
    const a=Math.abs(y);if(a>points.at(-1)[0]+1e-12)throw failure('domain','Déplacement au-delà du dernier point d’une courbe saisie : ajouter des points.','Displacement past the last point of a user curve: add points.');
    let j=1;while(j<points.length-1&&a>points[j][0])j++;
    const [x0,p0]=points[j-1],[x1,p1]=points[j],tangent=(p1-p0)/(x1-x0);
    return {p:Math.sign(y)*(p0+tangent*(a-x0)),tangent,pu:points.at(-1)[1]};
  }
  function curve(y,depth,c){
    if(!Number.isFinite(y)||!Number.isFinite(depth))throw failure('input','Déplacement ou profondeur invalide.','Invalid displacement or depth.');
    if(depth<0)return {p:0,tangent:0,pu:0,sigma:0,layer:''};
    if(depth>c.L-c.free+1e-8)throw failure('input','Profondeur sous la pointe du pieu.','Depth below the pile toe.');
    c=prepareSoil(c);const l=layerAt(depth,c),x=(c._soil?.depths[c.layers.indexOf(l)]??l.top)+depth-l.top;
    return rawCurve(y,depth,c,x,l);
  }
  function rawCurve(y,depth,c,x,l){
    const sig=sigma(depth,c),mult=l.multiplier*PileSection.groupMultiplier(c.group,c.D),a=Math.abs(y);let p=0,tangent=0,pu=0,y50,yrm,yA,transitions=[],points;
    const sigEquivalent=depth>0?sig*x/depth:0;
    if(['clay','stiff_clay'].includes(l.type)){
      const su=l.suTop+(l.suBottom-l.suTop)*(depth-l.top)/(l.bottom-l.top);
      const stiff=l.type==='stiff_clay',average=stiff?(l.suAvg>0?l.suAvg:depth>0?suAverage(depth,c):su):su,power=stiff?.25:1/3,limit=stiff?16:8,J=stiff?.5:l.J;
      const corrected=c.layering==='georgiadis';
      pu=Math.min((3+(corrected?sigEquivalent/average:sig/average)+J*x/c.D)*su*c.D,9*su*c.D);y50=2.5*l.eps50*c.D;
      {
        const cut=c.regularization*y50,slope=.5*pu*Math.pow(c.regularization,power)/cut;transitions=[cut,limit*y50];
        if(a<=cut){p=slope*y;tangent=slope;}
        else if(a<limit*y50){p=Math.sign(y)*.5*pu*Math.pow(a/y50,power);tangent=.5*power*pu/y50*Math.pow(a/y50,power-1);}
        else {p=Math.sign(y)*pu;tangent=0;}
      }
    }else if(['sand','reese_sand'].includes(l.type)){
      const r=Math.PI/180,phi=l.phi*r,beta=(45+l.phi/2)*r,b=.4,tb=Math.tan(beta),tm=Math.tan(beta-phi),th=Math.tan(phi/2),ta=Math.tan((45-l.phi/2)*r);
      const C1=b*Math.tan(phi)*Math.sin(beta)/(tm*Math.cos(phi/2))+tb**2*th/tm+b*tb*(Math.tan(phi)*Math.sin(beta)-th);
      const C2=tb/tm-ta**2,C3=b*Math.tan(phi)*tb**4+ta**2*(tb**8-1),ps=Math.min(C3*sig*c.D,(l.type==='reese_sand'?sigEquivalent:sig)*(C1*x+C2*c.D)),K=l.k*x;
      if(l.type==='sand'){
        pu=Math.max(.9,3-.8*x/c.D)*ps;
        if(pu>0){const v=Math.tanh(K*y/pu);p=pu*v;tangent=K*(1-v*v);}
      }else {
        const As=tableValue(x/c.D,sandAs),Bs=tableValue(x/c.D,sandBs),ym=c.D/60,yu=3*c.D/80,pm=Bs*ps;pu=As*ps;
        if(pu>0&&K>0){
          const slope=(pu-pm)/(yu-ym),power=slope*ym/pm,C=pm/Math.pow(ym,power),yk=Math.pow(C/K,1/(1-power));
          transitions=[ym,yu,yk,(pm-slope*ym)/(K-slope),pu/K].filter(v=>Number.isFinite(v)&&v>0&&v<=Math.max(yu,pu/K));
          let envelope,gradient;if(a<ym){envelope=C*Math.pow(a,power);gradient=a?power*envelope/a:Infinity;}else if(a<yu){envelope=pm+slope*(a-ym);gradient=slope;}else {envelope=pu;gradient=0;}
          if(K*a<=envelope){p=K*y;tangent=K;}else {p=Math.sign(y)*envelope;tangent=gradient;}
        }
      }
    }else if(l.type==='iso_clay'){
      const su=strength(depth,l),su0=l.su0>0?l.su0:c.layers[0].suTop,alpha=l.alphaAvg>0?l.alphaAvg:c._soil.alpha,npd=9+3*alpha;
      const slope=depth>0?Math.max(0,(su-su0)/depth):Math.max(0,(l.suBottom-l.suTop)/(l.bottom-l.top)),lambda=slope>0?su0/(slope*c.D):Infinity,d=Math.max(14.5,16.8-2.3*Math.log10(lambda));
      const npo=Math.min(npd,11+alpha-8.78*Math.pow(Math.max(0,1-Math.pow(x/(d*c.D),.6)),1.35)),np=l.gap==='yes'?Math.min(npd,npo+sig/su):Math.min(npd,2*npo);
      const cw=1+(l.teRatio-1)*(npd-np)/(npd-(2.22+alpha)),ncor=l.gap==='yes'&&np<npd?Math.min(npd,cw*npo+sig/su):np;
      pu=ncor*su*c.D;points=isoPoints(depth,l,c,pu);transitions=points.map(p=>p[0]);
      if(a>=points.at(-1)[0]){p=Math.sign(y)*pu;tangent=0;}else {const law=interpolate(y,points);p=law.p;tangent=law.tangent;}
    }else if(l.type==='linear'){
      pu=null;p=l.k*y;tangent=l.k;
    }else if(l.type==='weak_rock'){
      const xr=depth-rockTop(l,c),alpha=1-2*l.RQD/300,Kir=l.Erm*Math.min(100+400*xr/(3*c.D),500);
      pu=alpha*l.qu*c.D*Math.min(1+1.4*xr/c.D,5.2);yrm=l.krm*c.D;yA=Math.pow(pu/(2*Math.pow(yrm,.25)*Kir),4/3);transitions=[yA,16*yrm];
      if(a<=yA){p=Kir*y;tangent=Kir;}
      else if(a<16*yrm){p=Math.sign(y)*.5*pu*Math.pow(a/yrm,.25);tangent=pu/(8*yrm)*Math.pow(a/yrm,-.75);}
      else {p=Math.sign(y)*pu;tangent=0;}
    }else if(l.type==='user'){
      const cs=l.curves;if(depth<cs[0].z-1e-10||depth>cs.at(-1).z+1e-10)throw failure('input','Profondeur non couverte par les courbes saisies.','Depth not covered by the user curves.');
      let j=1;while(j<cs.length-1&&depth>cs[j].z)j++;
      const t=(depth-cs[j-1].z)/(cs[j].z-cs[j-1].z);
      if(t<=1e-12||t>=1-1e-12){const exact=interpolate(y,cs[t<=1e-12?j-1:j].points);p=exact.p;tangent=exact.tangent;pu=exact.pu;}
      else {const lo=interpolate(y,cs[j-1].points),hi=interpolate(y,cs[j].points);p=lo.p+(hi.p-lo.p)*t;tangent=lo.tangent+(hi.tangent-lo.tangent)*t;pu=lo.pu+(hi.pu-lo.pu)*t;}
    }else throw failure('input','Modèle de sol inconnu.','Unknown soil model.');
    return {p:p*mult,tangent:tangent*mult,pu:pu===null?null:pu*mult,y50,yrm,yA,transitions,points,sigma:sig,equivalentDepth:x,layer:l.name||l.type};
  }
  function tableEnergy(value,points){
    const y=Math.abs(value);let sum=0;
    for(let i=1;i<points.length&&y>points[i-1][0];i++){
      const [a,p]=points[i-1],[b,q]=points[i],h=Math.min(y,b)-a;
      sum+=p*h+(q-p)*h*h/(2*(b-a));
    }return sum;
  }
  function soilEnergy(y,depth,c){
    const l=layerAt(depth,c);const mult=l.multiplier*PileSection.groupMultiplier(c.group,c.D);if(l.type==='linear')return .5*l.k*y*y*mult;
    let j=1;while(j<l.curves.length-1&&depth>l.curves[j].z)j++;
    const a=l.curves[j-1],b=l.curves[j],t=(depth-a.z)/(b.z-a.z);
    return ((1-t)*tableEnergy(y,a.points)+t*tableEnergy(y,b.points))*mult;
  }
  function shape(t,h){return [1-3*t*t+2*t**3,h*(t-2*t*t+t**3),3*t*t-2*t**3,h*(-t*t+t**3)];}
  function rotation(t,h){return [(-6*t+6*t*t)/h,1-4*t+3*t*t,(6*t-6*t*t)/h,-2*t+3*t*t];}
  function curvature(t,h){return [(-6+12*t)/h**2,(-4+6*t)/h,(6-12*t)/h**2,(-2+6*t)/h];}
  function sectionAt(z,c,EI){return c.sections?.find(s=>z>=s.top-1e-10&&z<s.bottom-1e-10)||c.sections?.at(-1)||{EI,momentCurve:c.momentCurve,curveN:c.curveN};}
  function bendingLaw(kappa,s){
    if(!s.momentCurve)return {M:s.EI*kappa,tangent:s.EI,EI:s.EI};
    if(Math.abs(kappa)>s.momentCurve.at(-1)[0]+1e-12)throw failure('domain','Courbure au-delà du dernier point de la loi M–κ.','Curvature past the last point of the M–κ law.');
    const law=interpolate(kappa,s.momentCurve);return {M:law.p,tangent:law.tangent,EI:kappa?law.p/kappa:law.tangent};
  }
  function dot(a,b){let x=0;for(let i=0;i<a.length;i++)x+=a[i]*b[i];return x;}
  // Matrices are stored by bands: term (i, j) is in row i at j − i + 3, for |i − j| ≤ 3.
  const band=size=>Array.from({length:size},()=>new Float64Array(7));
  // Cholesky with diagonal scaling. L is stored with its diagonal in column 3.
  function linear(K,f,free){
    const n=free.length,L=Array.from({length:n},()=>new Float64Array(4)),v=new Float64Array(n),u=new Float64Array(f.length),scale=free.map(i=>Math.sqrt(K[i][3]));
    const unstable=()=>failure('unstable','Pieu instable : flambement sous N ou résistance du sol épuisée.','Unstable pile: buckling under N or soil resistance exhausted.');
    if(scale.some(s=>!(s>0)||!Number.isFinite(s)))throw unstable();
    const term=(i,j)=>{const d=free[j]-free[i]+3;return d<0?0:K[free[i]][d]/(scale[i]*scale[j]);};
    for(let i=0;i<n;i++){
      for(let j=Math.max(0,i-3);j<=i;j++){
        let a=term(i,j);for(let k=Math.max(0,i-3,j-3);k<j;k++)a-=L[i][k-i+3]*L[j][k-j+3];
        if(i===j){if(!(a>1e-14)||!Number.isFinite(a))throw unstable();L[i][3]=Math.sqrt(a);}else L[i][j-i+3]=a/L[j][3];
      }
      let a=f[free[i]]/scale[i];for(let k=Math.max(0,i-3);k<i;k++)a-=L[i][k-i+3]*v[k];v[i]=a/L[i][3];
    }
    for(let i=n-1;i>=0;i--){let a=v[i];for(let k=i+1;k<Math.min(n,i+4);k++)a-=L[k][i-k+3]*u[free[k]];u[free[i]]=a/L[i][3];}
    for(let i=0;i<n;i++)u[free[i]]/=scale[i];return u;
  }
  function soilMovement(depth,load){
    const points=load.soilMovement||[];if(depth<0||!points.length)return 0;
    if(depth<points[0][0]-1e-8||depth>points.at(-1)[0]+1e-8)throw failure('input','Profondeur non couverte par le mouvement du sol.','Depth not covered by the soil movement.');
    let i=1;while(i<points.length-1&&depth>points[i][0])i++;
    const [z0,u0]=points[i-1],[z1,u1]=points[i];return u0+(u1-u0)*(depth-z0)/(z1-z0);
  }
  function distributedAt(z,load){const q=(load.distributed||[]).find(q=>z>=q.top&&z<=q.bottom);return q?q.qTop+(q.qBottom-q.qTop)*(z-q.top)/(q.bottom-q.top):0;}
  function distributedIntegral(z,load){
    let force=0,moment=0;for(const q of load.distributed||[]){const h=Math.max(0,Math.min(z,q.bottom)-q.top),s=(q.qBottom-q.qTop)/(q.bottom-q.top),f=q.qTop*h+s*h*h/2;force+=f;moment+=q.top*f+q.qTop*h*h/2+s*h**3/3;}return {force,moment};
  }
  function mesh(c,n,load){
    const physical=[0,c.L,c.free,c.free+c.water].concat(c.layers.flatMap(l=>[c.free+l.top,c.free+l.bottom,...(l.type==='user'?l.curves.map(q=>c.free+q.z):[])]),(c.sections||[]).flatMap(s=>[s.top,s.bottom]),(load.distributed||[]).flatMap(q=>[q.top,q.bottom]),(load.soilMovement||[]).map(p=>c.free+p[0])).filter(a=>a>=0&&a<=c.L).sort((a,b)=>a-b),z=[];
    for(const a of physical){if(z.length&&a-z.at(-1)<=1e-12*c.L)continue;if(z.length&&a-z.at(-1)<1e-7*c.L)throw failure('input','Deux interfaces sont trop proches l’une de l’autre.','Two interfaces are too close to each other.');z.push(a);}
    // Keep physical stations; omit uniform nodes that create slivers beside them.
    for(let i=1;i<n;i++){const a=i*c.L/n;if(!z.some(b=>Math.abs(a-b)<c.L/n/4))z.push(a);}return z.sort((a,b)=>a-b);
  }
  // Axis, stiffness and resistance of the section for one axial force.
  function sectionFor(c,N){
    if(c.section==='concrete'){
      const s=PileSection.concrete(c,N);
      if(!s)throw failure('input','L’effort axial N dépasse ce que la section en béton armé peut porter.','The axial force N exceeds what the reinforced concrete section can carry.');
      return {...s,I:Math.PI*c.D**4/64,limit:'resistance'};
    }
    if(c.section==='hp'){
      const s=PileSection.hp(c.hp,c.axis),EI=c.E*1e6*s.I;
      return {I:s.I,EI,...(c.sections||c.momentCurve?{}:{Mr:Math.max(0,s.S*(c.phi*c.Fy*1000-Math.abs(N)/s.A)),limit:'yield'})};
    }
    const I=c.section==='custom'?c.I:Math.PI*(c.D**4-(c.section==='tube'?(c.D-2*c.t)**4:0))/64;
    return {I,EI:c.E*1e6*I};
  }
  function solve(c,caseIndex=0,nOverride){
    try{return solveCase(c,caseIndex,nOverride);}
    catch(error){
      if(c?.section==='concrete'&&['equilibrium','domain','unstable'].includes(error.code)){
        const wrapped=failure(error.code,'Pas d’équilibre : la section en béton armé ou le sol n’a pas la résistance nécessaire pour ce cas.','No equilibrium: the reinforced concrete section or the soil is not strong enough for this case.');
        wrapped.continuation=error.continuation;throw wrapped;
      }
      throw error;
    }
  }
  function solveCase(c,caseIndex,nOverride){
    if(nOverride!==undefined)c={...c,n:nOverride};const valid=validate(c);if(!valid.ok){const error=Error(valid.errors.join('\n'));error.code='input';throw error;};
    if(!Number.isInteger(caseIndex)||!c.cases[caseIndex])throw failure('input','Cas de charge inconnu.','Unknown load case.');
    const input=c;c=prepareSoil(c);
    const load=c.cases[caseIndex],section=sectionFor(c,load.N??c.N??0);
    if(section.curve)c={...c,momentCurve:section.curve,curveN:load.N??c.N??0};
    const z=mesh(c,c.n,load),count=z.length,size=2*count;
    if(count-1>600)throw failure('input','Maillage trop grand : '+(count-1)+' éléments, limite 600. Réduire n ou le nombre d’interfaces.','Mesh too large: '+(count-1)+' elements, limit 600. Reduce n or the number of interfaces.');
    const {I,EI}=section;
    const prescribed=new Map();if(['displacement','clamped'].includes(load.head))prescribed.set(0,load.yHead);if(['fixed','clamped'].includes(load.head))prescribed.set(1,load.thetaHead??0);
    const K=band(size),G=K.map(r=>r.slice()),elements=[],springs=[],u=new Float64Array(size),external=new Float64Array(size),free=Array.from({length:size},(_,i)=>i).filter(i=>!prescribed.has(i)),N=load.N??c.N??0,nonlinear=!!c.momentCurve||c.sections?.some(s=>s.momentCurve);
    external[0]=load.H;external[1]=-load.M;
    for(let e=0;e<count-1;e++){
      const h=z[e+1]-z[e],b=[[12,6*h,-12,6*h],[6*h,4*h*h,-6*h,2*h*h],[-12,-6*h,12,-6*h],[6*h,2*h*h,-6*h,4*h*h]];
      const section=sectionAt((z[e]+z[e+1])/2,c,EI);elements.push({e,h,section});
      for(let i=0;i<4;i++)for(let j=0;j<4;j++)K[2*e+i][j-i+3]+=section.EI/h**3*b[i][j];
      // Consistent geometric stiffness -N integral N'^T N' dz, compression N>0.
      if(N)for(const [xi,w] of [[-Math.sqrt(3/5),5/9],[0,8/9],[Math.sqrt(3/5),5/9]]){const B=rotation((xi+1)/2,h);for(let i=0;i<4;i++)for(let j=0;j<4;j++)G[2*e+i][j-i+3]-=N*h*w/2*B[i]*B[j];}
      if(load.distributed?.length)for(const [xi,weight] of [[-Math.sqrt(3/5),5/9],[0,8/9],[Math.sqrt(3/5),5/9]]){
        const t=(xi+1)/2,B=shape(t,h),q=distributedAt(z[e]+t*h,load);for(let i=0;i<4;i++)external[2*e+i]+=weight*h/2*q*B[i];
      }
      if(z[e+1]<=c.free+1e-10)continue;
      // Two Gauss points on each half element; soil interfaces are nodes.
      for(let side=0;side<2;side++)for(const xi of [-1/Math.sqrt(3),1/Math.sqrt(3)]){
        const t=side*.5+.25+.25*xi,depth=z[e]+t*h-c.free;
        springs.push({node:e+side,e,z:z[e]+t*h,soilDepth:depth,w:h/4,B:shape(t,h),law:curve(0,depth,c)});
      }
    }
    const qMagnitude=(load.distributed||[]).reduce((a,q)=>a+Math.max(Math.abs(q.qTop),Math.abs(q.qBottom))*(q.bottom-q.top),0),qTotal=distributedIntegral(c.L,load);
    const fscale=Math.max(1,Math.abs(load.H),Math.abs(load.M)/c.L,qMagnitude),mscale=Math.max(1,Math.abs(load.M),Math.abs(load.H)*c.L,qMagnitude*c.L);
    const energyMode=nonlinear&&c.layers.filter(l=>l.top<c.L-c.free).every(l=>['user','linear'].includes(l.type));
    function state(v,ratio,tangent=false){
      const r=new Float64Array(size),A=tangent?(nonlinear?G.map(row=>row.slice()):K.map((row,i)=>Float64Array.from(row,(x,j)=>x+G[i][j]))):null;
      for(let i=0;i<size;i++)for(let j=Math.max(0,i-3);j<Math.min(size,i+4);j++)r[i]+=(nonlinear?G[i][j-i+3]:K[i][j-i+3]+G[i][j-i+3])*v[j];
      let energy=energyMode ? .5*dot(v,r)-ratio*dot(v,external) : 0;
      if(nonlinear)for(const {e,h,section} of elements){
        const uv=v.subarray(2*e,2*e+4),a=dot(curvature(0,h),uv),b=dot(curvature(1,h),uv),cuts=[0,1];
        bendingLaw(a,section);bendingLaw(b,section);
        // Exact piecewise-linear M(kappa) integration: split at curvature knots.
        if(section.momentCurve&&Math.abs(b-a)>1e-15)for(const [k] of section.momentCurve)for(const sign of [-1,1]){const t=(sign*k-a)/(b-a);if(t>1e-12&&t<1-1e-12)cuts.push(t);}
        cuts.sort((a,b)=>a-b);
        for(let j=1;j<cuts.length;j++){const lo=cuts[j-1],hi=cuts[j];if(hi-lo<1e-12)continue;for(const xi of [-1/Math.sqrt(3),1/Math.sqrt(3)]){const t=(lo+hi)/2+(hi-lo)*xi/2,B=curvature(t,h),law=bendingLaw(dot(B,uv),section),w=h*(hi-lo)/2;
          if(energyMode)energy+=w*(section.momentCurve?tableEnergy(dot(B,uv),section.momentCurve):.5*section.EI*dot(B,uv)**2);
          for(let k=0;k<4;k++){r[2*e+k]+=w*law.M*B[k];if(A)for(let q=0;q<4;q++)A[2*e+k][q-k+3]+=w*law.tangent*B[k]*B[q];}
        }}
      }
      // Sign convention: the internal moment at a free head equals the applied M.
      for(let i=0;i<size;i++)r[i]-=external[i]*ratio;
      for(const s of springs){const uv=v.subarray(2*s.e,2*s.e+4),law=curve(dot(s.B,uv)-ratio*soilMovement(s.soilDepth,load),s.soilDepth,c);
        if(energyMode)energy+=s.w*soilEnergy(dot(s.B,uv)-ratio*soilMovement(s.soilDepth,load),s.soilDepth,c);
        for(let i=0;i<4;i++){r[2*s.e+i]+=s.w*law.p*s.B[i];if(A)for(let j=0;j<4;j++)A[2*s.e+i][j-i+3]+=s.w*law.tangent*s.B[i]*s.B[j];}
      }
      let norm=0;for(const i of free)norm=Math.max(norm,Math.abs(r[i])/(i%2?mscale:fscale));return {r,A,norm,energy};
    }
    let iterations=0,increment=0;
    const continuation={strategy:nonlinear?'bisect_on_failure':'fixed',lineSearch:energyMode?'potential_energy':nonlinear?'residual_work':'residual_norm',nominalSteps:c.steps,attempts:0,acceptedSteps:0,rejectedSteps:0,minStepRatio:1,completedRatio:0};
    function attemptStep(ratio){
      // Carry imposed increments by rigid translation/rotation: no artificial
      // curvature spike confined to the first element before the Newton solve.
      const dy=prescribed.has(0)?ratio*prescribed.get(0)-u[0]:0,dt=prescribed.has(1)?ratio*prescribed.get(1)-u[1]:0;
      if(dy||dt)for(let i=0;i<count;i++){u[2*i]+=dy+dt*z[i];u[2*i+1]+=dt;}
      for(const [i,value] of prescribed)u[i]=ratio*value;let ok=false,lastResidual=Infinity;increment=Infinity;
      for(let it=0;it<c.maxIterations;it++){
        iterations++;const s=state(u,ratio,true);lastResidual=s.norm;
        if(s.norm<=c.tolerance&&(increment<=c.tolerance||s.norm===0)){ok=true;break;}
        const du=linear(s.A,Float64Array.from(s.r,x=>-x),free);
        let move=0,scale=Math.max(1e-6,...u.filter((_,i)=>i%2===0).map(Math.abs));
        for(const i of free)move=Math.max(move,Math.abs(du[i])*(i%2?c.L:1));
        if(s.norm<=c.tolerance&&move/scale<=c.tolerance){increment=move/scale;ok=true;break;}
        const along=nonlinear&&!energyMode,slope0=along?dot(s.r,du):0;let accepted=false,low=0,domain=Infinity,lowSlope=slope0,high=0,highSlope=0,alpha=1;
        for(let trials=0;alpha>=(nonlinear?2**-32:1/65536)&&trials<60;trials++){
          const trial=Float64Array.from(u,(v,i)=>v+alpha*du[i]);let test;
          try{test=state(trial,ratio);}catch(err){if(err.code==='domain'){domain=alpha;alpha/=2;continue;}throw err;}
          // Work of the residual along the step: it changes sign at the best length. The search
          // stays between a length too short and a length too long.
          const slope=along?dot(test.r,du):0;
          if((energyMode?test.energy<=s.energy+1e-4*alpha*dot(s.r,du):along?slope0<0&&(Math.abs(slope)<=.3*Math.abs(slope0)||(slope<0&&alpha===1)):test.norm<s.norm)||test.norm<=c.tolerance){u.set(trial);increment=alpha*move/scale;accepted=true;break;}
          if(!along){alpha/=2;continue;}
          if(!(slope0<0))break;
          if(slope<0){low=alpha;lowSlope=slope;}else {high=alpha;highSlope=slope;}
          if(!high){alpha=Math.min(1,2*alpha);if(alpha===low||alpha>=domain){alpha=low;u.set(trial);increment=alpha*move/scale;accepted=true;break;}continue;}
          const secant=low+(high-low)*lowSlope/(lowSlope-highSlope),margin=.1*(high-low);
          alpha=Math.max(low+margin,Math.min(high-margin,secant));
        }
        if(!accepted)break;
      }
      if(!ok)throw failure('equilibrium','Équilibre non atteint à '+(100*ratio).toFixed(1)+' % de la charge (résidu '+lastResidual.toExponential(1)+'). Réduire la charge ou vérifier le sol et la section.','No equilibrium at '+(100*ratio).toFixed(1)+' % of the load (residual '+lastResidual.toExponential(1)+'). Reduce the load or check the soil and the section.');
    }
    function advance(from,to,depth=0){
      const previous=u.slice();continuation.attempts++;
      try{attemptStep(to);}catch(error){
        u.set(previous);continuation.rejectedSteps++;
        if(!nonlinear||depth>=10||continuation.attempts>=c.steps+256||!['equilibrium','domain','unstable'].includes(error.code)){
          error.continuation={...continuation};throw error;
        }
        // Retry from the last equilibrium; failed Newton iterates are never reused.
        const middle=(from+to)/2;advance(from,middle,depth+1);advance(middle,to,depth+1);return;
      }
      continuation.acceptedSteps++;continuation.completedRatio=to;continuation.minStepRatio=Math.min(continuation.minStepRatio,to-from);
    }
    for(let step=1;step<=c.steps;step++)advance((step-1)/c.steps,step/c.steps);
    const final=state(u,1,true);linear(final.A,new Float64Array(size),free); // Also detect instability in a zero-load case.
    const headReaction=prescribed.has(1)?-final.r[1]:0,reactionH=prescribed.has(0)?final.r[0]:0,totalH=load.H+reactionH,totalM=load.M+headReaction;
    const rows=springs.map(s=>{const y=dot(s.B,u.subarray(2*s.e,2*s.e+4)),ySoil=soilMovement(s.soilDepth,load),yRelative=y-ySoil,law=curve(yRelative,s.soilDepth,c);return {node:s.node,z:s.z,soilDepth:s.soilDepth,y,ySoil,yRelative,p:law.p,F:law.p*s.w,w:s.w,sigma:law.sigma,layer:law.layer,pu:law.pu,tangent:law.tangent};});
    // Linear reaction on each half-element preserves both Gauss force and moment.
    // Its partial integral makes V continuous and reproduces constant p exactly.
    const reactionSegments=[];
    for(let i=0;i<rows.length;i+=2){const a=rows[i],b=rows[i+1],slope=(b.p-a.p)/(b.z-a.z),top=(a.z+b.z)/2-a.w,bottom=top+2*a.w;reactionSegments.push({top,bottom,p0:a.p+slope*(top-a.z),slope});}
    function sample(depth){
      let e=0;while(e<count-2&&depth>z[e+1]+1e-10)e++;const h=z[e+1]-z[e],t=(depth-z[e])/h,uv=u.subarray(2*e,2*e+4),y=dot(shape(t,h),uv),theta=dot(rotation(t,h),uv),ySoil=soilMovement(depth-c.free,load),yRelative=y-ySoil,law=curve(yRelative,depth-c.free,c),q=distributedIntegral(depth,load);
      let V=totalH+q.force,M=totalM+totalH*depth+depth*q.force-q.moment+N*(u[0]-y);
      for(const s of reactionSegments){const h=Math.max(0,Math.min(depth,s.bottom)-s.top);if(!h)continue;const F=s.p0*h+s.slope*h*h/2,first=s.top*F+s.p0*h*h/2+s.slope*h*h*h/3;V-=F;M-=depth*F-first;}
      const kappa=dot(curvature(t,h),uv),section=elements[e].section,bending=bendingLaw(kappa,section);
      return {z:depth,soilDepth:depth-c.free,y,ySoil,yRelative,theta,kappa,EI:bending.EI,sectionMoment:bending.M,M,V,p:law.p,pu:law.pu,sigma:law.sigma,equivalentDepth:law.equivalentDepth,layer:law.layer};
    }
    const nodal=new Float64Array(size);springs.forEach((s,q)=>{for(let i=0;i<4;i++)nodal[2*s.e+i]+=rows[q].F*s.B[i];});
    const nodes=z.map((depth,i)=>({...sample(depth),w:rows.filter(s=>s.node===i).reduce((a,s)=>a+s.w,0),force:rows.filter(s=>s.node===i).reduce((a,s)=>a+s.F,0),nodalForce:nodal[2*i],nodalMoment:nodal[2*i+1]}));
    const samples=z.concat(rows.map(s=>s.z));for(let e=0;e<count-1;e++)for(let j=1;j<4;j++)samples.push(z[e]+j*(z[e+1]-z[e])/4);
    samples.sort((a,b)=>a-b);const profile=samples.filter((a,i)=>i===0||a-samples[i-1]>1e-10).map(sample);
    const maxM=profile.reduce((a,p)=>Math.abs(p.M)>Math.abs(a.value)?{value:p.M,z:p.z}:a,{value:0,z:0}),maxV=profile.reduce((a,p)=>Math.abs(p.V)>Math.abs(a.value)?{value:p.V,z:p.z}:a,{value:0,z:0});
    const sumF=rows.reduce((a,s)=>a+s.F,0),sumM=rows.reduce((a,s)=>a+s.F*s.z,0),forceError=Math.abs(sumF-totalH-qTotal.force)/Math.max(fscale,Math.abs(totalH)),momentError=Math.abs(sumM+totalM-qTotal.moment+N*(u[0]-u[size-2]))/Math.max(mscale,Math.abs(totalM));
    if(!Number.isFinite(final.norm)||forceError>Math.max(1e-5,100*c.tolerance)||momentError>Math.max(1e-5,100*c.tolerance))throw failure('equilibrium','L’équilibre global du pieu n’est pas vérifié.','The global equilibrium of the pile is not satisfied.');
    return {c:JSON.parse(JSON.stringify(input)),caseIndex,nodes,profile,springs:rows,EI,I,N,section:section.limit?{limit:section.limit,Mr:section.Mr,Mcr:section.Mcr,Mn:section.Mn,brittle:section.brittle}:null,groupMultiplier:PileSection.groupMultiplier(c.group,c.D),equivalentLayerTops:c._soil?.depths,isoAlpha:c._soil?.alpha,y0:u[0],theta0:u[1],maxM,maxV,iterations,residual:final.norm,increment,continuation,forceError,momentError,headReaction,reactionH,totalH,totalM,distributedResultant:qTotal.force,distributedMoment:qTotal.moment,converged:true,mesh:{requested:c.n,elements:count-1,nodes:count,weights:rows.reduce((a,s)=>a+s.w,0)}};
  }
  function springRows(c,caseIndex=0){return (c.springs?c:solve(c,caseIndex)).springs.map(s=>({...s}));}
  return {setLanguage,sectionFor,defaults,validate,curve,solve,springRows,soilMovement,bendingLaw,tableEnergy,soilEnergy};
})();

// Loaded as a Web Worker, the engine answers one request per message.
if(typeof WorkerGlobalScope!=='undefined'&&globalThis instanceof WorkerGlobalScope)self.onmessage=({data})=>{
  PileEngine.setLanguage(data.language);
  try{self.postMessage({id:data.id,result:PileEngine.solve(data.project,data.caseIndex,data.n)});}
  catch(error){self.postMessage({id:data.id,error:error.message});}
};
