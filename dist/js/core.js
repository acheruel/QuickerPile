"use strict";
// Language, number formats, number inputs and menus. Same behaviour as QuickerBridge.

const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const clone=value=>JSON.parse(JSON.stringify(value));
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// A saved choice first, else the browser languages, else French.
function initialLanguage(){
  let saved=null;try{saved=localStorage.getItem('qp-language');}catch{/* storage blocked */}
  if(saved==='fr'||saved==='en')return saved;
  const list=(navigator.languages?.length?navigator.languages:[navigator.language||'']).map(l=>String(l).toLowerCase().slice(0,2));
  return list.find(l=>l==='fr'||l==='en')||'fr';
}
let lang=initialLanguage();
const L=(fr,en)=>lang==='fr'?fr:en;
const locale=()=>lang==='fr'?'fr-CA':'en-CA';

function fmt(value,digits=2){
  if(!Number.isFinite(value))return '–';
  const n=Math.abs(value)<.5*10**-digits?0:value;
  return n.toLocaleString(locale(),{minimumFractionDigits:digits,maximumFractionDigits:digits}).replace(/^-/,'−');
}
// Three to four significant digits, without trailing noise on large values.
function fmtAuto(value){
  const a=Math.abs(value);
  if(!Number.isFinite(value))return '–';
  if(a<1e-9)return '0';
  if(a<.01)return sci(value);
  return fmt(value,a<10?2:a<1000?1:0);
}
const SUPERSCRIPT={'-':'⁻','0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'};
function sci(value,digits=2){
  if(!Number.isFinite(value))return '–';
  if(value===0)return '0';
  const [m,e]=value.toExponential(digits).split('e');
  return `${fmt(Number(m),digits)} × 10${[...String(Number(e))].map(c=>SUPERSCRIPT[c]).join('')}`;
}

// A typed number or calculation: "2*17,4", "(3+4)/2", "1,2e3". null when empty, NaN when invalid.
function parseNumber(raw){
  let s=String(raw??'').trim();if(!s)return null;
  s=s.replace(/[\s   ']/g,'').replace(/[−–]/g,'-').replace(/[×x·]/gi,'*').replace(/÷/g,'/').replace(/\*\*/g,'^');
  s=lang==='fr'?s.replace(/,/g,'.'):s.replace(/,/g,'');
  let i=0;const peek=()=>s[i];
  const number=()=>{const m=/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));if(!m)throw 0;i+=m[0].length;return parseFloat(m[0]);};
  const primary=()=>{
    if(peek()==='('){i++;const v=expression();if(peek()!==')')throw 0;i++;return v;}
    if(/^pi/i.test(s.slice(i))){i+=2;return Math.PI;}
    if(peek()==='π'){i++;return Math.PI;}
    return number();
  };
  const power=()=>{const b=primary();if(peek()==='^'){i++;return b**unary();}return b;};
  const unary=()=>peek()==='-'?(i++,-unary()):peek()==='+'?(i++,unary()):power();
  const term=()=>{let v=unary();while(peek()==='*'||peek()==='/'){const op=s[i++],r=unary();v=op==='*'?v*r:v/r;}return v;};
  const expression=()=>{let v=term();while(peek()==='+'||peek()==='-'){const op=s[i++],r=term();v=op==='+'?v+r:v-r;}return v;};
  try{const v=expression();return i===s.length&&Number.isFinite(v)?v:NaN;}catch{return NaN;}
}
function inputText(value){
  if(value===null||value===undefined||!Number.isFinite(value))return '';
  const n=Number(value.toPrecision(12)),a=Math.abs(n);
  if(a&&(a>=1e15||a<1e-6))return n.toExponential().replace('.',lang==='fr'?',':'.');
  return n.toLocaleString(locale(),{maximumFractionDigits:10,useGrouping:a>=1e4}).replace(/^-/,'−');
}
function checkInput(el){
  const value=parseNumber(el.value),min=el.dataset.min===undefined?-Infinity:Number(el.dataset.min),max=el.dataset.max===undefined?Infinity:Number(el.dataset.max);
  const invalid=value===null||Number.isNaN(value),bad=invalid||value<min||value>max;
  el.classList.toggle('num-err',bad);el.setAttribute('aria-invalid',String(bad));
  el.title=!bad?'':invalid?L('Nombre ou calcul attendu, par exemple 2*17,4','Number or calculation expected, for example 2*17.4')
    :`${L('Valeur permise','Allowed value')} : ${min===-Infinity?'−∞':inputText(min)} … ${max===Infinity?'∞':inputText(max)}`;
  return invalid?NaN:value;
}

// Two columns of numbers, one point per line; accepts a paste from a spreadsheet.
function pairsText(points,scale=[1,1]){return (points||[]).map(p=>p.map((v,i)=>inputText(v*scale[i]).replace(/\s/g,'')).join('\t')).join('\n');}
function parsePairs(text,scale=[1,1]){
  const lines=text.split(/\r?\n/).filter(line=>line.trim());
  return lines.map((line,i)=>{
    const cells=line.trim().split(/[\t;]\s*|\s+/),values=cells.map(parseNumber);
    if(cells.length!==2||values.some(v=>!Number.isFinite(v)))throw Error(L(`ligne ${i+1} : deux nombres attendus`,`line ${i+1}: two numbers expected`));
    return values.map((v,j)=>Number((v/scale[j]).toPrecision(12)));
  });
}

function closeMenus(except=null){$$('.qb-menu.open').forEach(menu=>{if(menu===except)return;menu.classList.remove('open');menu.querySelector('.menu-button').setAttribute('aria-expanded','false');});}
function menuItems(menu){return [...menu.querySelectorAll('[role="menuitem"]')].filter(item=>!item.disabled);}
function toggleMenu(menu,focus=false){
  closeMenus(menu);
  const open=menu.classList.toggle('open');menu.querySelector('.menu-button').setAttribute('aria-expanded',String(open));
  if(open&&focus)menuItems(menu)[0]?.focus();
}

function download(name,body,type){
  const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
