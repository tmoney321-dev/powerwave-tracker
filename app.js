'use strict';
/* Powerwave Services tracker - simple lists (4-7 key columns), everything else in a tap-to-open detail panel. Data shape: see build_data.py. */
let D=null;const app=document.getElementById('app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TODAY=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const pd=s=>{let m=/^(\d{4})-(\d\d)-(\d\d)/.exec(s||'');if(m)return new Date(+m[1],m[2]-1,+m[3]);m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s||'');return m?new Date(+m[3],m[1]-1,+m[2]):null};
const days=(a,b)=>Math.round((b-a)/864e5);
const blank=v=>v==null||(typeof v==='number'&&isNaN(v))||(Array.isArray(v)&&!v.length)||/^\s*(nan|none|null|—|-|n\/a)?\s*$/i.test(String(v));
const usd=n=>n==null||isNaN(n)?'':'$'+Math.round(n).toLocaleString('en-US');
const usd2=n=>n==null||isNaN(n)?'':'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const fD=s=>{if(blank(s))return '';const d=pd(String(s));return d&&/^\d{4}-\d\d-\d\d$|^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(s).trim())?d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):String(s)};
const TAGC={JAN:'jan',MAY:'may',SEP:'sep'};
const tagHTML=t=>t?`<span class="ctag ${TAGC[t]||''}">${t==='JAN'?'JAN · red':t==='MAY'?'MAY · blue':'SEP · green'}</span>`:'';
const ORD=/\b(O[RSE]\d{6}|SRV\d{5}|RSR\d{5}|SR\d{6}|RS\d{6})\b/g;
const ROLE_LABEL={admin:'Admin',user:'Tech',software_access:'Software Access',pending:'Pending'};
const roleLabel=r=>ROLE_LABEL[r]||r||'';
const ROLES=['admin','user','software_access','pending'];
const isSoftware=()=>!!(Auth.live&&Auth.role==='software_access');
const oLink=no=>!no?'':(isSoftware()?esc(no):`<a href="#order=${esc(no)}" class="ord" data-o="${esc(no)}">${esc(no)}</a>`);
const linkOrders=t=>esc(t).replace(ORD,m=>oLink(m));
const typ=no=>({OR:'Rental',OE:'Exchange',OS:'Sale',SR:'Service',RS:'Service (RSR)'})[String(no).slice(0,2)]||'';
/* Person colors: deterministic hash into a curated palette (no pure red/amber/green, which mean status). Admin overrides: edit PERSON_COLORS (UPPERCASE name -> hex). */
const PERSON_COLORS={};
const PAL=['#5e35b1','#00838f','#6d4c41','#3949ab','#ad1457','#00695c','#7b1fa2','#0277bd','#4e342e','#c2185b','#455a64','#1e88e5','#8e24aa','#00897b','#5d4037','#283593','#d81b60','#006064','#546e7a','#6a1b9a'];
const pKey=n=>String(n||'').trim().toUpperCase().replace(/\s+/g,' ');
const NOPERSON=/^(|MISSING|\(NONE\)|\(UNKNOWN\)|NONE|UNASSIGNED|-)$/;
/* Admin-edited colors + aliases come from Supabase table person_colors (Admin tab); PERSON_COLORS stays the fallback default. */
let PC_DB={},PC_ALIAS={},PC_ROWS=[];
/* Seed = same rows as the person_colors table was pre-filled with; used offline / before the table loads. */
const PC_SEED=[['Allister Moreno','ALLISTER'],['Corey Palmer'],['Didier UsCan','DIDIER|Didier UsCan / PowerWave Svc'],['Jet Garza','JET'],['Joe Garza','JOE'],['Kaleb Luttrell','KALEB'],['Kyle Shircliffe','KYLE'],['Laura Shircliffe'],['Matt Bellott'],['Matt Castro'],['Mike Gallagher'],['Nitashanta Hagans','NIT'],['Olivia Hennig','OLIVIA'],['Patrick Arreaga','PATRICK'],['Scott Butler','SCOTT'],['Tristen Jacobs','TRISTEN|Tristan Jacobs|Tristen Jacobs / PowerWave Svcs']].map(([name,a])=>({name,color:null,aliases:a?a.split('|'):[]}));
function setPersonColors(rows){PC_ROWS=rows||[];PC_DB={};PC_ALIAS={};PC_ROWS.forEach(r=>{const k=pKey(r.name);if(r.color)PC_DB[k]=r.color;(r.aliases||[]).forEach(a=>{PC_ALIAS[pKey(a)]=k})})}
setPersonColors(PC_SEED);
const pCanon=n=>{const k=pKey(n);return PC_ALIAS[k]||k};
const pColor=n=>{const k=pCanon(n);if(NOPERSON.test(k))return '';if(PC_DB[k])return PC_DB[k];if(/^(OFFICE|AT OFFICE|LEASE|DAMAGED)\b/.test(k))return '';if(PERSON_COLORS[k])return PERSON_COLORS[k];let h=0;for(const c of k)h=(h*31+c.charCodeAt(0))>>>0;return PAL[h%PAL.length]};
const placeLabel=n=>{const s=String(n||''),k=pKey(s);if(/^AT OFFICE\b/.test(k))return s.replace(/^AT OFFICE/i,'At office');if(/^OFFICE\b/.test(k))return /^OFFICE(?:\s*\/\s*SPARE)?$/.test(k)?'At office':s.replace(/^OFFICE(?:\s*\/\s*spare)?/i,'At office');return s};
const atIntellirent=e=>/^At Intellirent for cal/i.test(String(e&&e.Status||''));
let SITE_CONF={}, SITE_CONF_T={};
const eqKey=e=>`${(e&&e.Unit)||''}|${(e&&e.Serial)||''}`;
const confOf=e=>SITE_CONF[eqKey(e)]||null;
let siteConfirmed=e=>(confOf(e)||{}).status==='confirmed';
let markedNotMine=e=>(confOf(e)||{}).status==='not_mine';
let awaitingConfirm=e=>!!(e&&e._unconfirmed)&&!siteConfirmed(e)&&!markedNotMine(e);
async function refreshConfirmations(){
  SITE_CONF={};SITE_CONF_T={};
  if(!Auth.live||!Auth.listConfirmations)return;
  const rows=await Auth.listConfirmations();
  SITE_CONF_T={};
  (rows||[]).forEach(r=>{SITE_CONF[`${r.unit||''}|${r.serial||''}`]=r;SITE_CONF_T[`${r.unit||''}|${r.serial||''}|${r.tech_name||''}`]=r});
}
const statusTone=e=>{
  if(siteConfirmed(e))return 'green';
  if(markedNotMine(e)||awaitingConfirm(e)||e.Status==='NOT CONFIRMED'||atIntellirent(e))return 'amber';
  return e.Status==='MISSING'?'red':'green';
};
const statusLabel=e=>{
  if(siteConfirmed(e))return 'Confirmed on site';
  if(markedNotMine(e))return 'Marked as not mine';
  if(atIntellirent(e))return e.Status;
  const lab=e['Status label']||'';
  if(/^AT OFFICE\b/i.test(lab))return lab.replace(/^AT OFFICE/i,'At office');
  return e.Status!=='CONFIRMED'&&lab?lab:(e.Status==='MISSING'?'Missing':e.Status==='NOT CONFIRMED'?'Not confirmed':'Confirmed');
};
const who=n=>{const label=placeLabel(n),c=pColor(n);return c?`<span class="who" style="--pc:${c}">${esc(label)}</span>`:esc(label||'')};
/* Cal tag: tracker field first; else nearest Jan/May/Sep cycle from the cal date month (marked est.) */
const TAGM={1:'JAN',2:'JAN',12:'JAN',11:'JAN',4:'MAY',5:'MAY',6:'MAY',3:'MAY',8:'SEP',9:'SEP',10:'SEP',7:'SEP'};
const tagOf=e=>{if(e['Cal tag'])return {t:e['Cal tag'],est:false};const m=+String(e['Cal date']||'').slice(5,7);return m?{t:TAGM[m],est:true}:{t:'',est:false}};
const TAGN={JAN:'Red',MAY:'Blue',SEP:'Green'};
const tagDot=e=>{const g=tagOf(e);return g.t?`<span class="tdot ${TAGC[g.t]}" title="${g.t} cycle · ${TAGN[g.t]} tag${g.est?' (estimated from cal date)':''}"></span>${TAGN[g.t]}${g.est?'<small class="s"> est.</small>':''}`:'<span class="s">—</span>'};
const legend=(people)=>{const d=document.createElement('div');d.className='legend';
 d.innerHTML=`<span class="s">Tag:</span> <span><span class="tdot jan"></span>Red = Jan</span> <span><span class="tdot may"></span>Blue = May</span> <span><span class="tdot sep"></span>Green = Sep</span>${people&&people.length?` <span class="s">· People:</span> ${(()=>{const m={};people.filter(n=>pColor(n)).forEach(n=>{const k=pCanon(n);const row=PC_ROWS.find(r=>pKey(r.name)===k);m[k]=m[k]||(row?row.name:n)});return Object.values(m).sort()})().map(who).join(' ')}`:''}`;return d};
const pill=(t,c)=>t?`<span class="pill ${c}">${esc(t)}</span>`:'';
const isOn=r=>String(r.Status).startsWith('ON RENT');
const stPill=r=>pill(isOn(r)?'On rent':r.Status==='RETURNED'?'Returned':/LIKELY/.test(r.Status)?'Likely returned':r.Status,isOn(r)?'red':r.Status==='RETURNED'?'green':'amber');
const narrow=()=>window.matchMedia('(max-width:900px)').matches;

/* ---------- rental math (live from today) ---------- */
function rentalCalc(r){const out=pd(r['Out date']);const end=pd(r['Return/close date'])||(isOn(r)?TODAY():null);
 const d=out&&end?Math.max(1,days(out,end)):null;let spent=null,basis=r['Price basis'];
 if(r.Invoiced!=null)spent=r.Invoiced;
 else if(r['Net daily']!=null&&d!=null){const dl=r['Net daily'],mo=r['Net monthly']||dl*20;spent=Math.floor(d/28)*mo+Math.min((d%28)*dl,mo)}
 else if(r['Net daily']!=null)basis='rate known, return date unknown';
 return {days:d,spent,basis,est:r['Spend kind']!=='actual'}}
let ONRENT=null;   // admin-only on-rent list rates from admin_spend.on_rent_rates (never in site_data)
async function loadOnRentRates(){if(!Auth.isAdmin){ONRENT=null;return}try{const S=await Auth.adminSpend();ONRENT=(S&&S.on_rent_rates)||null}catch(e){ONRENT=null}}
/* Money lock (2026-12-29): site_data carries no dollar amounts. Admins get them from admin_spend.site_money (admin-only RLS)
   and put them back in the same places before anything renders, so admin screens look exactly as before. */
const MONEY_RID=r=>['Order','Barcode','Serial','Item'].map(k=>String(r[k]??'')).join('\u0001');
function mergeSiteMoney(M){if(!M||!D)return;
 const R0=D.rentals||[],O0=D.orders||[];
 const rIdx=new Map();R0.forEach((r,i)=>{const k=MONEY_RID(r);if(!rIdx.has(k))rIdx.set(k,i)});
 (M.rentals||[]).forEach(e=>{let r=R0[e.i];const id=(e.id||[]).map(v=>String(v??'')).join('\u0001');
  if(!r||MONEY_RID(r)!==id){const j=rIdx.get(id);r=j==null?null:R0[j]}if(r)Object.assign(r,e.f||{})});
 const oIdx=new Map();O0.forEach((o,i)=>{if(!oIdx.has(o.Order))oIdx.set(o.Order,i)});
 const ord=e=>{let o=O0[e.i];if(!o||o.Order!==e.id){const j=oIdx.get(e.id);o=j==null?null:O0[j]}return o};
 (M.orders||[]).forEach(e=>{const o=ord(e);if(o)Object.assign(o,e.f||{})});
 (M.order_notes||[]).forEach(e=>{const o=ord(e);if(o)o.Note=e.note});
 if(Array.isArray(M.quotes))D.quotes=M.quotes;
 if(Array.isArray(M.gaps))D.gaps=M.gaps;
 (M.extra||[]).forEach(e=>{let t=D;const p=e.p||[];for(let n=0;n<p.length-1&&t!=null;n++)t=t[p[n]];if(t!=null&&p.length)t[p[p.length-1]]=e.v})}
async function loadAdminMoney(){if(!Auth.isAdmin){ONRENT=null;return}let S=null;try{S=await Auth.adminSpend()}catch(e){S=null}
 ONRENT=(S&&S.on_rent_rates)||null;if(S&&S.site_money)mergeSiteMoney(S.site_money)}
const onRentRate=(no,bc)=>ONRENT&&bc?(ONRENT.rows||[]).find(x=>x.Order===String(no||'').toUpperCase()&&x.Barcode===String(bc).toUpperCase()&&x['Rate kind']==='list'):null;
const listRateText=q=>[q['List daily']!=null&&'list '+usd2(q['List daily'])+'/day',q['List monthly']!=null&&'list '+usd2(q['List monthly'])+'/mo'].filter(Boolean).join(' · ')+(q['Net daily']==null?' (net unknown)':'');
let R=[],OI={},PDFX=null,PDFALL=null;   // PDFX: live bucket listing (order no -> [file names]) or null offline   // rentals with calc; order index
function prep(){R=(D.rentals||[]).map((r,i)=>({...r,_i:i,_c:rentalCalc(r)}));OI={};
 const get=no=>OI[no]||(OI[no]={no,o:null,lines:[]});
 (D.orders||[]).forEach(o=>get(o.Order).o=o);R.forEach(r=>get(r.Order).lines.push(r));
 Object.values(OI).forEach(x=>{const o=x.o||{},L=x.lines;const f=k=>L.map(r=>r[k]).find(v=>!blank(v)&&v!=='(unknown)');
  x.type=o.Type||f('Type')||typ(x.no);x.who=(!blank(o['Ordered by'])&&o['Ordered by'])||f('Placed by')||f('Who (ordered by)')||'';
  x.where=[f('Job'),f('Ship to')||o['Ship to']||f('Where (ship to / job)')].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · ')||(o['Intellirent facility']?'Intellirent '+o['Intellirent facility']:'');
  x.date=o['Order date']||o['Ship date']||L.map(r=>r['Out date']).filter(Boolean).sort()[0]||'';
  x.actual=L.filter(r=>!r._c.est&&r._c.spent!=null).reduce((a,r)=>a+r._c.spent,0);x.estimate=L.filter(r=>r._c.est&&r._c.spent!=null).reduce((a,r)=>a+r._c.spent,0);
  x.total=L.some(r=>r._c.spent!=null)?x.actual+x.estimate:(o['Invoice total']??o['Sale/misc total']??null);
  // Live bucket listing is source of truth when available (uploaded.json can be stale).
  x.pdfs=PDFX?[...((PDFX[x.no])||[])]:[...(o['PDF files']||[])];
  // Other-vendor PDFs: also show files the order lists in 'PDF files' (any name), when they are in the bucket. Admins only (PDFALL is null otherwise).
  if(PDFALL&&Auth.isAdmin)for(const f of (o['PDF files']||[]))if(PDFALL.has(f)&&!x.pdfs.includes(f))x.pdfs.push(f);
  x.status=L.some(isOn)?'On rent':o.Status||(L.length&&L.every(r=>r.Status==='RETURNED')?'Returned':o.Board||'');})}

/* ---------- simple list: search + <=3 filters (+ More filters), table on desktop, cards on phones ---------- */
const state={};
function listView(key,rows,cfg){
 const st=state[key]||(state[key]={q:'',f:{},sort:cfg.sort||null,dir:cfg.dir||1,n:100,more:false});
 const wrap=document.createElement('section');wrap.className='tv';const fv=(r,c)=>c.v?c.v(r):r[c.k];
 const sel=c=>{const vals=[...new Set(rows.map(r=>String(fv(r,c)??'')).filter(v=>!blank(v)))].sort(Combo.numCmp);
  return `<label class="fl"><span>${esc(c.label||c.k)}</span><select data-f="${esc(c.label||c.k)}"><option value="">All</option>${vals.map(v=>`<option ${st.f[c.label||c.k]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`};
 const F=[...(cfg.filters||[]),...(cfg.more||[])];
 wrap.innerHTML=`${cfg.title?`<h2>${esc(cfg.title)}</h2>`:''}<div class="bar"><input type="search" class="q" placeholder="Search ${esc(cfg.what||'')}…" value="${esc(st.q)}">${(cfg.filters||[]).map(sel).join('')}
  ${cfg.more&&cfg.more.length?`<button class="sec sm mf">${st.more?'Fewer filters':'More filters'}</button>`:''}<span class="cnt"></span></div>
  ${cfg.more&&cfg.more.length?`<div class="bar moref" ${st.more?'':'hidden'}>${cfg.more.map(sel).join('')}<button class="sec sm csv">Export CSV</button></div>`:''}<div class="tw"></div>`;
 const tw=wrap.querySelector('.tw'),cnt=wrap.querySelector('.cnt');
 function cur(){const terms=st.q.toLowerCase().split(/\s+/).filter(Boolean);
  let r=rows.filter(x=>F.every(c=>{const v=st.f[c.label||c.k];return !v||String(fv(x,c)??'')===v}));
  if(terms.length)r=r.filter(x=>{const t=(cfg.cols.map(c=>fv(x,c)).join(' ')+' '+JSON.stringify(x)).toLowerCase();return terms.every(w=>t.includes(w))});
  if(st.sort){const c=cfg.cols.find(c=>(c.label||c.k)===st.sort)||{k:st.sort};const sv=c.s||c.v||(x=>x[c.k]);r=[...r].sort((a,b)=>{const A=sv(a),B=sv(b);if(A===B)return 0;if(blank(A))return 1;if(blank(B))return -1;
   return (typeof A==='number'&&typeof B==='number'?A-B:Combo.numCmp(String(A),String(B)))*st.dir})}
  if(cfg.pre)r=cfg.pre(r);return r}
 const cell=(x,c)=>{const v=c.html?c.html(x):esc(fD(fv(x,c))??'');return blank(v)?'':v};
 function draw(){const r=cur(),show=r.slice(0,st.n);const prob=(cfg.problem&&window.Field&&Field.canUse())?cfg.problem:null;const probBtn=x=>prob&&prob(x)?'<button type="button" class="fl-report-btn fl-list-prob-btn">Report a problem</button>':'';cnt.textContent=`${r.length} of ${rows.length}`;
  if(narrow())tw.innerHTML=`<div class="cards">${show.map((x,i)=>{const [a,...rest]=cfg.cols;const meta=rest.map(c=>{const v=cell(x,c);return v?`<span><em>${esc(c.label||c.k)}</em> ${v}</span>`:''}).join('');
   return `<div class="crd ${cfg.rowClass?cfg.rowClass(x):''}" data-i="${i}" tabindex="0"><div class="ct">${cell(x,a)}</div><div class="cm">${meta}</div>${probBtn(x)?'<div class="fl-list-prob">'+probBtn(x)+'</div>':''}</div>`}).join('')||'<p class="s">No matches</p>'}</div>`;
  else tw.innerHTML=`<table><thead><tr>${cfg.cols.map(c=>`<th data-k="${esc(c.label||c.k)}" class="${st.sort===(c.label||c.k)?(st.dir>0?'asc':'desc'):''}">${esc(c.label||c.k)}</th>`).join('')}${prob?'<th>Problems</th>':''}</tr></thead>
   <tbody>${show.map((x,i)=>`<tr data-i="${i}" class="${cfg.rowClass?cfg.rowClass(x):''}" tabindex="0">${cfg.cols.map(c=>`<td>${cell(x,c)}</td>`).join('')}${prob?'<td>'+probBtn(x)+'</td>':''}</tr>`).join('')||`<tr><td colspan="${cfg.cols.length+(prob?1:0)}" class="s">No matches</td></tr>`}</tbody></table>`;
  if(r.length>st.n)tw.insertAdjacentHTML('beforeend',`<div class="more"><button class="sec sm" data-more>Show more (${r.length-st.n} left)</button></div>`);
  if(prob)tw.querySelectorAll('.fl-list-prob-btn').forEach(b=>b.onclick=ev=>{ev.preventDefault();ev.stopPropagation();const info=prob(show[+b.closest('[data-i]').dataset.i]);if(info)Field.openProblemForm(info)});
  tw.querySelectorAll('th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;if(st.sort===k)st.dir*=-1;else{st.sort=k;st.dir=1}draw()});
  tw.querySelectorAll('[data-i]').forEach(el=>{const open=e=>{if(e.target.closest('a.ord')||e.target.closest('.fl-list-prob-btn')||e.target.closest('.unit-cal-cert'))return;cfg.open&&cfg.open(show[+el.dataset.i])};el.onclick=open;el.onkeydown=e=>{if(e.key==='Enter')open(e)}});
  const m=tw.querySelector('[data-more]');if(m)m.onclick=()=>{st.n+=200;draw()}}
 wrap.querySelector('.q').oninput=e=>{st.q=e.target.value;st.n=100;draw()};
 wrap.querySelectorAll('select[data-f]').forEach(s=>s.onchange=()=>{st.f[s.dataset.f]=s.value;st.n=100;draw()});
 const mf=wrap.querySelector('.mf');if(mf)mf.onclick=()=>{st.more=!st.more;wrap.querySelector('.moref').hidden=!st.more;mf.textContent=st.more?'Fewer filters':'More filters';Combo.scan()};
 const cv=wrap.querySelector('.csv');if(cv)cv.onclick=()=>csv(key,cur(),cfg.cols);
 draw();return wrap}
function csv(name,rows,cols){const q=v=>{v=v==null?'':Array.isArray(v)?v.join(' | '):String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const t=[cols.map(c=>q(c.label||c.k)).join(','),...rows.map(r=>cols.map(c=>q(c.v?c.v(r):r[c.k])).join(','))].join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'}));a.download=`powerwave_${name}_${new Date().toISOString().slice(0,10)}.csv`;a.click()}
const canExportData=()=>!!(Auth.isAdmin||isSoftware());
const isoDate=s=>{const d=pd(s);return d?d.toISOString().slice(0,10):'';};
const csvPlain=s=>{s=s==null?'':Array.isArray(s)?s.join(' | '):String(s);s=s.replace(/[\u2010-\u2015\u2212]/g,'-').replace(/\u00a0/g,' ');s=s.replace(/\$\s?\d[\d,]*(?:\.\d+)?/g,'[redacted]');return s.trim();};
const csvCell=v=>{v=csvPlain(v);return /[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
const downloadCsv=(name,headers,rows)=>{
  const body=[headers.join(','),...rows.map(r=>headers.map(h=>csvCell(r[h])).join(','))].join('\r\n')+'\r\n';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));a.download=name;a.click();
};
const splitUnitIds=e=>{
  const unit=String(e.Unit||e['Unit ID']||'').trim();
  const asset=String(e.Asset||'').trim();
  const pws=[unit,asset].map(v=>(String(v).match(/^(PWS\d+)/i)||[])[1]).find(Boolean);
  const rental=[unit,asset].map(v=>(String(v).match(/^(R\d+|I\d+)/i)||[])[1]).find(Boolean);
  return {unit,pws_id:pws?pws.toUpperCase():'',rental_no:rental?rental.toUpperCase():''};
};
const noCalRequired=e=>{
  if(noCal(e))return 'Yes';
  const t=[e.Model,e.Description,e['Make / Model'],e['Item / note']].filter(Boolean).join(' ');
  return (/TR-3170/i.test(t)||/SG Ultra Max/i.test(t))?'Yes':'No';
};
const confirmedVal=e=>{
  const st=String(e.Status||'');
  if(st==='MISSING'||st==='NOT CONFIRMED')return 'No';
  if(st==='CONFIRMED'||/^At Intellirent for cal/i.test(st))return 'Yes';
  const blob=String(e['Status label']||e.Confirmation||'');
  if(/^CONFIRMED/i.test(blob))return 'Yes';
  if(/NOT CONFIRMED|MISSING/i.test(blob))return 'No';
  return '';
};
function dataExportBar(onCsv){
  if(!canExportData())return;
  const bar=document.createElement('div');
  bar.className='export-bar';
  bar.innerHTML='<button type="button" class="sec" id="ex_csv">Export CSV</button> <a class="sec" href="jose_axis_data_spec.md" download="jose_axis_data_spec.md">Data spec</a>';
  bar.querySelector('#ex_csv').onclick=onCsv;
  app.append(bar);
}
function exportEquipmentCsv(){
  const headers=['pws_id','rental_no','unit','description','make_model','serial','holder','status','confirmed','cal_date','cal_due','cert_number','cal_vendor','has_cert','cert_path','airtag','notes','cal_tag','confirmation','intellirent_facility','intellirent_last_order','no_cal_required'];
  const rows=(D.equipment||[]).map(e=>{
    const ids=splitUnitIds(e);
    const cert=String(e['Cert PDF']||'').trim();
    return {
      pws_id:ids.pws_id,rental_no:ids.rental_no,unit:ids.unit,
      description:e.Description||'',make_model:e.Model||'',serial:e.Serial||'',
      holder:e.Holder||'',status:e.Status||'',confirmed:confirmedVal(e),
      cal_date:isoDate(e['Cal date']),cal_due:isoDate(e['Due date']),
      cert_number:'',cal_vendor:'',
      has_cert:cert?'Yes':'No',cert_path:cert,airtag:e.AirTag||'',notes:e.Notes||'',
      cal_tag:e['Cal tag']||'',confirmation:e.Confirmation||e['Status label']||'',
      intellirent_facility:e['Intellirent facility']||'',
      intellirent_last_order:e['Intellirent last order']||'',
      no_cal_required:noCalRequired(e)
    };
  });
  downloadCsv('powerwave_equipment_'+new Date().toISOString().slice(0,10)+'.csv',headers,rows);
}
function exportCertsNeededCsv(){
  const byUnit={};(D.equipment||[]).forEach(e=>{if(e.Unit)byUnit[e.Unit]=e});
  const headers=['unit_id','pws_id','rental_no','description','make_model','serial','who_has_it','category','tracker_cal','tracker_due','what_is_needed','has_cert','cert_path'];
  const rows=(D.certs_needed||[]).map(e=>{
    const ids=splitUnitIds(e);
    const eq=byUnit[e['Unit ID']||'']||byUnit[e.Asset||'']||null;
    const cert=String((eq&&eq['Cert PDF'])||e['Cert PDF']||'').trim();
    return {
      unit_id:e['Unit ID']||ids.unit,pws_id:ids.pws_id,rental_no:ids.rental_no,
      description:e.Description||'',make_model:e['Make / Model']||e.Model||'',
      serial:e.Serial||'',who_has_it:e['Who has it']||'',
      category:String(e.Category||'').replace(/^\d+\.\s*/,''),
      tracker_cal:isoDate(e['Tracker cal']||e['Tracker Cal']),
      tracker_due:isoDate(e['Tracker due (10-14, newer)']||e['Tracker due']||e['Tracker Due']),
      what_is_needed:e['What is needed']||'',has_cert:cert?'Yes':'No',cert_path:cert
    };
  });
  downloadCsv('powerwave_certs_needed_'+new Date().toISOString().slice(0,10)+'.csv',headers,rows);
}
const fold=(title,el,open)=>{const d=document.createElement('details');d.className='fold';d.open=!!open;d.innerHTML=`<summary>${esc(title)}</summary>`;d.append(el);return d};
const sortedUnique=a=>[...new Set((a||[]).filter(Boolean))].sort(Combo.numCmp);

/* ---------- detail panel (full-screen sheet on phones, side panel on desktop) ---------- */
const HIDE=/^(_|Sources?$|Source$|Email source|ConversationID|Conversation ID|PDF$|PDF files|Date basis|Tracker check|Price basis|Spend kind|Sources)/i;

/* Shared cal cert button. Auth.certUrl enforces the existing per-user certificate access on the server. */
const calCertPath=e=>String((e&&e['Cert PDF'])||'').trim();
function calCertBtn(path,small=false){path=String(path||'').trim();return path?'<button type="button" class="btn sec '+(small?'sm ':'')+'unit-cal-cert" data-cert="'+esc(path)+'">Cal cert</button>':''}
function rentalCalCert(r){
 const own=calCertPath(r);if(own||!r)return own;
 const serial=String(r.Serial||'').trim();if(!serial||/^n\/?a$/i.test(serial))return '';
 const paths=r.Certs||[];
 const found=[...new Set(((D&&D.equipment)||[]).filter(e=>e.Serial===r.Serial&&calCertPath(e)&&(e.Certs||[]).some(p=>paths.includes(p))).map(calCertPath))];
 return found.length===1?found[0]:'';
}
function rowCalCert(r){
 if(!r||typeof r!=='object')return '';
 const own=calCertPath(r);if(own)return own;
 const E=(D&&D.equipment)||[];
 let e=null;
 if(Object.prototype.hasOwnProperty.call(r,'_eq'))e=r._eq;
 else if(r.Technician!==undefined&&r.Unit!==undefined)e=E.find(x=>x.Unit&&x.Unit===r.Unit)||E.find(x=>r.Unit&&x.Serial&&x.Serial===r.Unit);
 else if('What is needed' in r)e=E.find(x=>x.Unit&&x.Unit===r['Unit ID'])||E.find(x=>x.Unit&&x.Unit===r.Asset);
 return calCertPath(e);
}
function calCertSection(path,files,empty=''){
 const list=Array.isArray(files)?files:(files?[files]:[]);
 const spans=list.map(p=>'<span class="path">'+esc(p)+'</span>');
 if(path)return '<div class="cal-cert-block">'+calCertBtn(path)+'</div>'+(list.length?'<details class="cal-cert-files"><summary>Dropbox file location'+(list.length>1?'s':'')+'</summary>'+spans.join('<br>')+'</details>':'');
 return list.length?'<h3>Cert file(s)</h3>'+spans.join(''):empty;
}
function calCertError(err){
 const m=String((err&&err.message)||err||'');
 if(/not allowed|not approved|denied|forbidden|unauthorized|permission|row.level|not signed in|invalid session|\b(401|403)\b/i.test(m))return 'This cal cert is not available to your account. Ask an admin if you need access.';
 if(/not found|404/i.test(m))return 'Cal cert: this certificate file could not be found.';
 return 'Could not open the cal cert. Please try again.';
}
async function openCalCert(path){
 if(!path){toast('Cert not on file');return}
 if(!Auth.live||!Auth.certUrl){toast('Open the live site while signed in to view certs.');return}
 try{const u=await Auth.certUrl(path);const w=window.open(u,'_blank','noopener');if(!w)location.href=u}
 catch(err){toast(calCertError(err))}
}
document.addEventListener('click',ev=>{
 const b=ev.target&&ev.target.closest?ev.target.closest('.unit-cal-cert'):null;
 if(!b)return;
 ev.preventDefault();ev.stopPropagation();
 openCalCert(b.dataset.cert);
},true);

function kv(obj,skip=[]){return `<dl class="kv">${Object.entries(obj).filter(([k,v])=>!HIDE.test(k)&&!skip.includes(k)&&!blank(v)).map(([k,v])=>{
 const val=Array.isArray(v)?v.map(x=>esc(x)).join('<br>'):typeof v==='number'&&/rate|daily|monthly|invoic|total|price|spent/i.test(k)?usd2(v):linkOrders(fD(v));
 return `<dt>${esc(k)}</dt><dd>${val}</dd>`}).join('')}</dl>`}
let lastHash='';
function openPanel(title,html,hash){const p=document.getElementById('panel');p.innerHTML=`<div class="pbg"></div><aside class="pbox" role="dialog" aria-modal="true" aria-label="${esc(title)}">
 <div class="ph"><h2>${esc(title)}</h2><button class="sec sm px" aria-label="Close">✕</button></div><div class="pb">${html}</div></aside>`;p.hidden=false;document.body.classList.add('noscroll');
 p.querySelector('.px').onclick=closePanel;p.querySelector('.pbg').onclick=closePanel;p.querySelector('.px').focus();
 if(hash&&location.hash!=='#'+hash){lastHash=location.hash||'#'+tab;history.pushState(null,'','#'+hash)}return p}
function closePanel(){const p=document.getElementById('panel');if(p.hidden)return;p.hidden=true;p.innerHTML='';document.body.classList.remove('noscroll');
 if(/^#(order|unit|rental|job)=/.test(location.hash))history.pushState(null,'',lastHash&&!/=/.test(lastHash)?lastHash:'#'+tab)}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePanel()});
document.addEventListener('click',e=>{const a=e.target.closest('a.ord');if(a){e.preventDefault();e.stopPropagation();openOrder(a.dataset.o)}});

function openOrder(no){if(isSoftware()){toast('Order details are not available for Software Access.');return}no=String(no||'').toUpperCase();const x=OI[no];if(!x){toast('No data for '+no);return}
 const o=x.o||{},L=x.lines,adm=!!Auth.isAdmin;
 const hdr={'Order':no,'Type':x.type,'Status':x.status,'Order date':o['Order date']||x.date,'Ship date':o['Ship date']||L.map(r=>r['Out date']).filter(Boolean).sort()[0],
  'Returned':L.some(isOn)?(L.some(r=>!isOn(r)&&r['Return/close date'])?'partly - '+L.filter(isOn).length+' item(s) still on rent':''):L.map(r=>r['Return/close date']).filter(Boolean).sort().slice(-1)[0],'Billed through':L.map(r=>r['Billed through']).filter(Boolean).sort().slice(-1)[0],
  'Placed by':x.who,'PO':L.map(r=>r.PO).find(v=>!blank(v)),'Job':L.map(r=>r.Job).find(v=>!blank(v)),'Ship to':L.map(r=>r['Ship to']).find(v=>!blank(v))||o['Ship to']||L.map(r=>r['Where (ship to / job)']).find(v=>!blank(v)),
  'Intellirent facility':o['Intellirent facility']||L.map(r=>r['Intellirent facility']).find(v=>!blank(v)),'Board':o.Board,'Assets':o.Assets,'Note':o.Note};
 const lines=L.map(r=>{const c=r._c;const certs=[...(r.Certs||[]),...((D.equipment||[]).filter(e=>e.Serial&&(e.Serial===r.Serial)).flatMap(e=>e.Certs||[]))];
  const money=adm?`<div class="lm">${[r['Net daily']!=null&&usd2(r['Net daily'])+'/day',r['Net monthly']!=null&&usd2(r['Net monthly'])+'/mo',r['List daily']&&r['Net daily']==null&&'list '+usd2(r['List daily'])+'/day',(()=>{const q=r['List daily']==null&&r['Net daily']==null&&onRentRate(r.Order,r.Barcode);return q&&listRateText(q)})()].filter(Boolean).join(' · ')}</div>
  <div class="lm">${c.spent!=null?`<b>${usd2(c.spent)}</b> ${c.est?pill('estimate','amber'):pill('actual invoiced','green')}`:'<span class="unk">price unknown</span>'}${r['History scope']==='Carried over'?' <span class="s">carried over, may be partial</span>':''}</div>`:'';
  const calBits=[r['Cal date']&&('cal '+fD(r['Cal date'])),noCal(r)?(r['Cal status']||'No cal required'):(r['Cal exp']&&('due '+fD(r['Cal exp'])))].filter(Boolean).join(' · ');
  const orderCerts=[...new Set((D.equipment||[]).filter(e=>e.Serial&&e.Serial===r.Serial&&calCertPath(e)).map(calCertPath))];
  const certBtn=calCertBtn(rentalCalCert(r)||(orderCerts.length===1?orderCerts[0]:''));
  const certPaths=certs.length?certs.map(p=>`<span class="path">${esc(p)}</span>`).join(' '):'';
  return `<div class="line ${isOn(r)?'r-on':''}"><div class="lt"><b>${esc(r.Item)}</b> ${stPill(r)}</div>
  <div class="lm">${[r.Barcode&&'Barcode '+esc(r.Barcode),r.Serial&&'S/N '+esc(r.Serial),c.days!=null&&c.days+' days',r['Out date']&&'out '+fD(r['Out date']),r['Return/close date']&&'back '+fD(r['Return/close date']),r['Billed through']&&'billed thru '+fD(r['Billed through'])].filter(Boolean).join(' · ')}</div>
  ${money}
  ${calBits||certBtn||certPaths?`<div class="lm cert-row">Cal cert: ${esc(calBits)||''} ${certBtn} ${certPaths}</div>`:''}</div>`}).join('');
 const quotes=(D.quotes||[]).filter(q=>(q.Source||'').includes(no)||q.Quote===no);
 const pdfs=x.pdfs||[];
 const moneyBlock=adm?`<div class="tots"><div><b>${usd2(x.actual)}</b><span>actual invoiced</span></div><div><b>${usd2(x.estimate)}</b><span>estimated</span></div><div><b>${L.length}</b><span>line(s)</span></div></div>`:`<div class="tots"><div><b>${L.length}</b><span>line(s)</span></div></div>`;
 const quoteBlock=adm&&quotes.length?`<h3>Quote lines</h3>${quotes.map(q=>`<div class="line"><b>${esc(q.Item)}</b> ${esc(q.Description||'')}<div class="lm">${esc(q.Quote)} · qty ${esc(q.Qty)} · ${esc(q['Line total']||q['Unit price'])}</div></div>`).join('')}`:'';
 // Order PDFs contain prices — admin only. Bucket listing (PDFX) decides "on file".
 const pdfSection=adm?`<h3>Original order PDF</h3><div class="pdfs">${
   !Auth.live||!Auth.pdfUrl?'<p class="s">PDF not available offline — open the live site while signed in as admin.</p>':
   !pdfs.length?'<p class="s">No PDF on file for this order.</p>':
   pdfs.map(n=>`<div class="pdf" data-n="${esc(n)}"><p class="s">Loading ${esc(n)}…</p></div>`).join('')
 }</div>`:'';
 const html=`${kv(hdr)}
  ${moneyBlock}
  <h3>Line items</h3>${lines||(o.Items?`<p>${esc(o.Items)}</p>`:'<p class="s">No line items on file.</p>')}
  ${o['Email lines']?`<h3>Order email lines</h3><p class="s">${esc(o['Email lines'])}</p>`:''}
  ${quoteBlock}
  ${pdfSection}`;
 const p=openPanel('Order '+no,html,'order='+no);
 if(adm){
  p.querySelectorAll('.pdf').forEach(el=>renderOrderPdf(el));
 }
}
const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
async function renderOrderPdf(el){
 const name=el.dataset.n;
 try{
  const u=await Auth.pdfUrl(name);
  // iOS Safari often cannot render PDFs in iframes — open signed URL in a new tab.
  if(isIOS){
   el.innerHTML=`<div class="pdf-actions"><button type="button" class="btn pdf-open">View PDF</button>
    <a class="btn sec" href="${esc(u)}" target="_blank" rel="noopener">Open in new tab</a>
    <span class="s">${esc(name)} · link expires in 10 min</span></div>
    <p class="s">On iPhone, PDFs open in a new tab (Safari can’t show them inside this panel).</p>`;
   el.querySelector('.pdf-open').onclick=()=>{const w=window.open(u,'_blank','noopener');if(!w) location.href=u};
  }else{
   el.innerHTML=`<div class="pdf-actions"><button type="button" class="btn pdf-open">View PDF</button>
    <a class="btn sec" href="${esc(u)}" target="_blank" rel="noopener">Open in new tab</a>
    <span class="s">${esc(name)} · link expires in 10 min</span></div>
    <div class="pdf-frame"><iframe src="${esc(u)}#toolbar=1" title="${esc(name)}" loading="lazy"></iframe></div>`;
   el.querySelector('.pdf-open').onclick=()=>{const fr=el.querySelector('.pdf-frame');if(fr) fr.scrollIntoView({behavior:'smooth',block:'nearest'}); else window.open(u,'_blank','noopener')};
  }
 }catch(e){
  const msg=String(e.message||e);
  el.innerHTML=`<p class="s">${/not found|404|Object not found/i.test(msg)?'No PDF on file for this order.':('Could not load PDF: '+esc(msg))}</p>`;
 }
}
function openRental(r){openRentalDetails(r);if(!isSoftware())addPanelProblemButton(rentalProblemInfo(r))}
function openRentalDetails(r){if(isSoftware()){toast('Rental details are not available for Software Access.');return}const c=r._c;openPanel(r.Item,`<p>${stPill(r)} ${oLink(r.Order)}</p>
 <div class="tots"><div><b>${c.spent!=null?usd2(c.spent):'?'}</b><span>${c.spent==null?'price unknown':c.est?'estimate':'actual invoiced'}</span></div><div><b>${c.days??''}</b><span>days</span></div></div>
 ${calCertSection(rentalCalCert(r),r.Certs)}${kv({...r,'Days out':c.days},['Item','Status','Order','Who (ordered by)','Where (ship to / job)','Cert PDF','Certs'])}${(Auth.isAdmin&&c.spent==null&&r['List daily']==null&&onRentRate(r.Order,r.Barcode))?`<p class="s">${esc(listRateText(onRentRate(r.Order,r.Barcode)))}</p>`:''}<p class="s">${esc(c.basis||'')}</p>`,'rental='+r._i)}
const descOf=e=>(e&&(e.Description||e.Model||e.Item||e['Make / Model']||'')).trim();
const assetOf=e=>{for(const v of [e&&e.Asset,e&&e.Unit,e&&e['Unit ID'],e&&e.Barcode]){const u=String(v||'').trim();if(/^(PWS|R|I)\d+/i.test(u))return u.replace(/^pws/i,'PWS').replace(/^r/i,'R').replace(/^i/i,'I')}return ''};
const serialOf=e=>{const s=String((e&&e.Serial)||'').trim();return(!s||/^n\/?a$/i.test(s))?'':s};
const idLine=e=>{const a=assetOf(e),s=serialOf(e);return [a,s?('S/N '+s):''].filter(Boolean).join(' · ')};

function openUnit(e){openUnitDetails(e);addPanelProblemButton(unitProblemInfo(e))}
function openUnitDetails(e){const d=dueInfo(e);openPanel(descOf(e)||(e.Unit+' · '+e.Model),`<p>${pill(statusLabel(e),statusTone(e))} ${recalBadge(e)} <span class="due ${d.k}">${esc(d.t)}</span> ${leftHTML(d)} ${tagDot(e)} ${who(e.Holder)}</p>
 <p class="me-ids">${esc(idLine(e)||'')}</p>
 ${e['Cert note']?`<p class="me-cert-note">${esc(e['Cert note'])}</p>`:''}
 ${calCertPath(e)?calCertSection(calCertPath(e),e.Certs):''}${kv(e,['Certs','Notes','Cert PDF'])}${e.Notes?`<h3>Notes</h3><p class="note">${linkOrders(e.Notes)}</p>`:''}${calCertPath(e)?'':calCertSection('',e.Certs,'<p class="s">No cert file found.</p>')}`,'unit='+encodeURIComponent(e.Unit+'|'+e.Serial))}
function unitProblemInfo(e){
 if(!e)return null;
 const unit=String(e.Unit||'').trim();
 if(!unit)return null;
 return {kind:e._rental?'rental':'owned',unit,serial:String(e.Serial||''),own_item_id:null,item_label:descOf(e)||e.Model||unit,model:String(e.Model||descOf(e)||'')};
}
function rentalProblemInfo(r){return r?unitProblemInfo(rentalAsUnit(r)):null}
function mappedProblemInfo(r){
 if(!r)return null;
 if(r._eq)return unitProblemInfo(r._eq);
 const unit=String(r.Unit||r['Unit ID']||r.Asset||'').trim();
 const serial=String(r.Serial||'').trim();
 const match=(D.equipment||[]).find(x=>unit&&String(x.Unit||'')===unit&&(!serial||String(x.Serial||'')===serial))
   ||(serial?(D.equipment||[]).find(x=>String(x.Serial||'')===serial):null);
 if(match)return unitProblemInfo(match);
 if(!unit)return null;
 return {kind:'owned',unit,serial,own_item_id:null,item_label:descOf(r)||unit,model:String(r.Model||r['Make / Model']||descOf(r)||'')};
}
function addPanelProblemButton(info){
 if(!info||!window.Field||!Field.canUse())return;
 const p=document.querySelector('#panel .pb');if(!p)return;
 const d=document.createElement('div');d.className='fl-list-prob';
 d.innerHTML='<button type="button" class="fl-report-btn">Report a problem</button>';
 d.querySelector('button').onclick=()=>Field.openProblemForm(info);
 p.prepend(d);
}
const openRow=(title,r,info)=>{const cert=r?rowCalCert(r):'';const hasFiles=!!(r&&r.Certs&&r.Certs.length);openPanel(title,(cert||hasFiles)?calCertSection(cert,r.Certs)+kv(r,['Cert PDF','Certs']):kv(r));if(info)addPanelProblemButton(info)};
/* Estimates for this job: admins only (hidden here, and RLS on public.estimates allows only role admin). */
async function jobEst(name){const el=document.getElementById('jobest');if(!el||!Auth.isAdmin||!Auth.live||!Auth.est||name==='Unassigned')return;
 let L=[];try{L=await Auth.est.forJob(name)}catch(e){el.innerHTML='';return}
 el.innerHTML=`<h3>Estimates (${L.length}) <span class="s">admins only</span></h3>${L.map(q=>`<div class="line"><div class="lt"><b>${esc(q.name)}</b> ${q.status==='final'?pill('final','green'):''} <span class="s">${n2((q.totals||{}).total||0)} hours</span></div>
  <div class="lm">Last edited by ${esc(q.last_edited_name||'')}, ${esc(fmtT(q.updated_at))}</div><div class="row"><button type="button" class="sec sm je_open" data-id="${q.id}">Open estimate</button></div></div>`).join('')||'<p class="s">No estimates for this job yet.</p>'}
  <div class="row"><button type="button" class="sec sm" id="je_new">New estimate for this job</button></div>`;
 const go=async f=>{try{await f();closePanel();tab='estimates';location.hash='estimates';render()}catch(e){toast('Failed: '+e.message)}};
 el.querySelectorAll('.je_open').forEach(b=>b.onclick=()=>go(()=>Estimates.open(b.dataset.id)));
 el.querySelector('#je_new').onclick=()=>go(async()=>Estimates.startFor(name))}
function openJob(j){
 if(!j){toast('No job');return}
 const name=j.Job||'';
 const hdr={
  'Job':name,
  ...(j['Job number']?{'Job number':j['Job number']}:{}),
  'Rentals':j.Rentals,
  'Models':j.Models,
  'Date range':(j.From&&j.To)?(j.From===j.To?j.From:j.From+' → '+j.To):(j.From||j.To||''),
  'On rent now':j['On rent'],
  'Who ordered':j['Ordered by summary']||(j['Ordered by']||[]).join(', '),
  'Ship to':j['Ship to summary']||(j['Ship to']||[]).join('; ')
 };
 const orders=j.Orders||[];
 const ordHtml=orders.map(o=>{
  const items=(o.Items||[]).map(it=>`<div class="line ${it.Status==='ON RENT'?'r-on':''}"><div class="lt"><b>${esc(it.Model||'')}</b> ${pill(it.Status,it.Status==='ON RENT'?'green':it.Status==='Returned'?'':'amber')}</div>
   <div class="lm">${[it.Serial&&('S/N '+esc(it.Serial)),it.Barcode&&('Barcode '+esc(it.Barcode)),it['Ship date']&&('out '+fD(it['Ship date'])),it['Return date']&&('back '+fD(it['Return date']))].filter(Boolean).join(' · ')}</div></div>`).join('');
  return `<div class="job-ord"><div class="lt">${oLink(o.Order)} <span class="s">${esc(o.Date||'')}</span> ${who(o['Ordered by'])} ${o['On rent']?pill(o['On rent']+' on rent','green'):''}</div>
   <div class="lm">${esc(o['Ship to']||'')}</div>${items}</div>`}).join('')||'<p class="s">No orders</p>';
 const pw=j['Powerwave equipment']||[];
 const pwHtml=pw.length?`<h3>Powerwave-owned equipment on this job</h3>${pw.map(e=>`<div class="line"><div class="lt"><b>${esc(descOf(e)||e.Model||'')}</b> ${pill(statusLabel(e),statusTone(e))}</div>
  <div class="lm">${[idLine(e),e.Holder&&who(e.Holder)].filter(Boolean).join(' · ')}</div></div>`).join('')}`:'';
 const html=`${Auth.isAdmin?'<div id="jobcost"><p class="s">Loading job cost…</p></div><div id="jobest"></div>':''}${kv(hdr)}
  <h3>Orders (${orders.length})</h3>${ordHtml}${pwHtml}`;
 openPanel(name==='Unassigned'?'Unassigned orders':('Job · '+name),html,'job='+encodeURIComponent(name));
 if(Auth.isAdmin){jobCost(j);jobEst(name)}
}

const n2=v=>(Math.round((+v||0)*100)/100).toString();
function todayYmd(){const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate())}
function daysBetween(a,b){if(!a||!b)return null;return Math.round((b-a)/86400000)}
function billedDays(ship,ret,histDays){if(histDays!=null&&histDays!=='')return +histDays;const a=pd(ship),b=pd(ret);if(!a||!b)return null;return daysBetween(a,b)}
function daysSoFar(ship){const a=pd(ship);if(!a)return null;return Math.max(1,daysBetween(a,todayYmd())+1)}
function matchSpend(lines,it,order){
 const pool=(lines||[]).filter(x=>!order||x.Order===order);
 const b=(it.Barcode||it.Asset||'').trim(),s=(it.Serial||'').trim(),m=(it.Model||'').trim();
 let hits=b?pool.filter(x=>x.Barcode===b):[];
 if(!hits.length&&s)hits=pool.filter(x=>x.Serial===s);
 if(!hits.length&&m&&order)hits=pool.filter(x=>x.Model===m);
 return hits.length?hits[0]:null}
async function jobCost(j){
 const box=document.getElementById('jobcost');if(!box||!Auth.isAdmin)return;
 const name=j&&j.Job||'';
 let S=null,H=[];try{[S,H]=await Promise.all([Auth.adminSpend(),Auth.hrList()])}catch(e){box.innerHTML=`<p class="warn">Could not load job cost: ${esc(e.message)}</p>`;return}
 const lines=((S&&S.job_items)||[]).filter(x=>x.Job===name);
 const ords=((S&&S.orders)||[]).filter(o=>o.Job===name).sort((a,b)=>String(b.Date).localeCompare(String(a.Date)));
 const tot=ords.reduce((s,o)=>s+(+o.Spend||0),0);
 const eq=[];
 (j.Orders||[]).forEach(o=>{const order=o.Order||'';(o.Items||[]).forEach(it=>{
  const rec=matchSpend(lines,it,order);const ship=it['Ship date']||(rec&&rec['Ship date'])||'';const ret=it['Return date']||(rec&&rec['Return date'])||'';
  const on=String(it.Status||'')==='ON RENT'||(!ret&&String(it.Status||'').toUpperCase().includes('ON RENT'));
  eq.push({kind:'rental',asset:it.Barcode||'',model:it.Model||'',serial:it.Serial||'',order,ship,ret,on,status:it.Status||'',histDays:rec&&rec.Days,spend:rec?rec.Spend:undefined})})});
 const seen=new Set(eq.map(r=>r.order+'|'+(r.asset||r.serial||r.model)));
 lines.forEach(rec=>{const k=rec.Order+'|'+(rec.Barcode||rec.Serial||rec.Model);if(seen.has(k))return;seen.add(k);
  eq.push({kind:'rental',asset:rec.Barcode||'',model:rec.Model||'',serial:rec.Serial||'',order:rec.Order||'',ship:rec['Ship date']||'',ret:rec['Return date']||'',on:!rec['Return date'],status:rec['Return date']?'Returned':'',histDays:rec.Days,spend:rec.Spend})});
 (j['Powerwave equipment']||[]).forEach(e=>{
  eq.push({kind:'owned',asset:e.Unit||'',model:e.Model||e.Description||'',serial:e.Serial||'',order:'',ship:'',ret:'',on:false,status:e.Status||'',holder:e.Holder||'',spend:null,owned:true})});
 eq.sort((a,b)=>String(a.ship||'~').localeCompare(String(b.ship||'~'))||String(a.model).localeCompare(String(b.model)));
 const notInv=eq.filter(r=>r.kind==='rental'&&(r.spend==null||r.spend===undefined)).length;
 const hs=H.filter(r=>r.job_name===name);const per={};
 hs.forEach(r=>{const x=per[r.person_name]||(per[r.person_name]={reg:0,ot:0,tr:0,d:new Set()});x.reg+=+r.regular_hours;x.ot+=+r.overtime_hours;x.tr+=+r.travel_hours;x.d.add(r.work_date)});
 const ppl=Object.keys(per).sort().map(k=>{const x=per[k],dates=[...x.d].sort();return {name:k,first:dates[0]||'',last:dates[dates.length-1]||'',days:x.d.size,reg:x.reg,ot:x.ot,tr:x.tr}});
 const T=ppl.reduce((t,x)=>({reg:t.reg+x.reg,ot:t.ot+x.ot,tr:t.tr+x.tr}),{reg:0,ot:0,tr:0});
 const starts=[j.From, ...eq.map(r=>r.ship), ...ppl.map(p=>p.first)].map(pd).filter(Boolean);
 const ends=[j.To, ...eq.filter(r=>!r.on&&r.ret).map(r=>r.ret), ...ppl.map(p=>p.last)].map(pd).filter(Boolean);
 const still=eq.some(r=>r.on);
 const range=(!starts.length&&!ends.length)?'unknown':(fD(starts.sort((a,b)=>a-b)[0]||'')+' to '+(still?'still on job':fD((ends.sort((a,b)=>a-b).pop())||'')||'unknown'));
 const offCell=r=>{if(r.owned)return 'owned unit'+(r.holder?' ('+esc(r.holder)+')':'')+'; dates unknown';
  if(r.on){const n=daysSoFar(r.ship);return n==null?'still on job, start date unknown':`still on job (${n} days so far)`}
  return r.ret?esc(fD(r.ret)):'unknown'};
 const daysCell=r=>{if(r.owned)return 'unknown';if(r.on){const n=daysSoFar(r.ship);return n==null?'unknown':String(n)}const n=billedDays(r.ship,r.ret,r.histDays);return n==null?'unknown':String(n)};
 const dolCell=r=>{if(r.owned)return 'no rental cost';if(r.spend==null||r.spend===undefined)return 'not invoiced yet';return usd2(r.spend)};
 const eqRows=eq.length?`<div class="tw"><table><thead><tr><th>Asset</th><th>Model</th><th>Serial</th><th>Order</th><th>On rent</th><th>Off rent / return</th><th>Days on job</th><th>Dollars</th></tr></thead><tbody>${eq.map(r=>`<tr>
  <td data-l="Asset">${esc(r.asset||'')}</td><td data-l="Model">${esc(r.model||'')}</td><td data-l="Serial">${esc(r.serial||'')}</td>
  <td data-l="Order">${r.order?oLink(r.order):''}</td><td data-l="On rent">${r.ship?esc(fD(r.ship)):'unknown'}</td>
  <td data-l="Off rent">${offCell(r)}</td><td data-l="Days">${daysCell(r)}</td><td data-l="Dollars">${dolCell(r)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="s">No equipment tied to this job.</p>';
 const pplRows=ppl.length?`<div class="tw"><table><thead><tr><th>Person</th><th>First day</th><th>Last day</th><th>Days on site</th><th>Regular</th><th>Overtime</th><th>Travel</th></tr></thead><tbody>${ppl.map(p=>`<tr>
  <td data-l="Person">${esc(p.name)}</td><td data-l="First day">${esc(fD(p.first))}</td><td data-l="Last day">${esc(fD(p.last))}</td>
  <td data-l="Days">${p.days}</td><td data-l="Regular">${n2(p.reg)}</td><td data-l="Overtime">${n2(p.ot)}</td><td data-l="Travel">${n2(p.tr)}</td></tr>`).join('')}
  <tr style="font-weight:700"><td data-l="Person">TOTAL</td><td></td><td></td><td></td><td data-l="Regular">${n2(T.reg)}</td><td data-l="Overtime">${n2(T.ot)}</td><td data-l="Travel">${n2(T.tr)}</td></tr></tbody></table></div>`:'<p class="s">No hours logged yet (HR tab).</p>';
 box.innerHTML=`<h3>Job cost (admin only)</h3><div class="kpis">
  <div class="kpi"><b>${usd2(tot)}</b><span>rental spend invoiced (${ords.length} orders${notInv?`, ${notInv} items not invoiced yet`:''})</span></div>
  <div class="kpi"><b>${n2(T.reg+T.ot+T.tr)}</b><span>man hours (${n2(T.reg)} reg, ${n2(T.ot)} OT, ${n2(T.tr)} travel)</span></div>
  <div class="kpi"><b>${ppl.length}</b><span>people on site</span></div>
  <div class="kpi"><b>${esc(range)}</b><span>job date range</span></div></div>
  <h4>Equipment</h4>${eqRows}
  <h4>People</h4>${pplRows}
  <p class="s">Rental dollars are invoiced amounts only (no estimates). Owned Powerwave units have no rental cost. Labor is hours only, totaled by job site (no weekly breakdown); no pay rates are stored. Unknown dates are shown as unknown, never guessed.</p>`}
async function hrView(){
 head('HR');if(!Auth.hasHr()){app.insertAdjacentHTML('beforeend','<p>Not available.</p>');return}
 if(!Auth.live){app.insertAdjacentHTML('beforeend','<p class="warn">Needs the live site (Supabase).</p>');return}
 const box=document.createElement('div');box.className='hrbox';box.innerHTML='<p class="s">Loading…</p>';app.append(box);
 let rows;try{rows=await Auth.hrList()}catch(e){box.innerHTML=`<p class="warn">Could not load HR hours: ${esc(e.message)}</p>`;return}
 if(Auth.canIntakeHr){const ib=document.createElement('details');ib.className='fold hrintake';ib.open=true;ib.innerHTML='<summary>Drop hours files</summary>';box.before(ib);Intake.mount(ib,{mode:'hr',D:()=>D,known:()=>intakeKnown(rows),hrRows:rows,onDone:async()=>render()})}
 const today=new Date().toISOString().slice(0,10);let jobName=null,showForm=false,showEdits=false,editId=null;
 const CAP=50;
 const opt=a=>a.map(x=>`<option value="${esc(x)}">`).join('');
 const peopleOf=()=>[...new Set([...PC_SEED.map(r=>r.name||r[0]),...rows.map(r=>r.person_name)])].filter(Boolean).sort();
 const jobsOf=()=>[...new Set([...((D.job_board&&D.job_board.jobs)||[]).map(j=>j.Job).filter(j=>j&&j!=='Unassigned'),...rows.map(r=>r.job_name)])].sort();
 const jobStats=()=>{const m={};rows.forEach(r=>{const j=m[r.job_name]||(m[r.job_name]={name:r.job_name,reg:0,ot:0,tr:0,last:'',days:new Set(),ppl:{}});
  j.reg+=+r.regular_hours;j.ot+=+r.overtime_hours;j.tr+=+r.travel_hours;j.days.add(r.work_date);if(r.work_date>j.last)j.last=r.work_date;
  const p=j.ppl[r.person_name]||(j.ppl[r.person_name]={reg:0,ot:0,tr:0,days:new Set()});p.reg+=+r.regular_hours;p.ot+=+r.overtime_hours;p.tr+=+r.travel_hours;p.days.add(r.work_date)});
  return Object.values(m).map(j=>({...j,hrs:j.reg+j.ot+j.tr,days:j.days.size})).sort((a,b)=>String(b.last).localeCompare(String(a.last))||a.name.localeCompare(b.name))};
 const formHtml=(preJob)=>{const e=editId&&rows.find(r=>r.id===editId)||{};
  return `<datalist id="hr_p">${opt(peopleOf())}</datalist><datalist id="hr_j">${opt(jobsOf())}</datalist>
   <h2>${editId?'Edit entry':'Add hours'}</h2><div class="bar">
   <label class="fl"><span>Person</span><input id="hr_person" list="hr_p" value="${esc(e.person_name||'')}" placeholder="Pick or type"></label>
   <label class="fl"><span>Job</span><input id="hr_job" list="hr_j" value="${esc(e.job_name||preJob||'')}" placeholder="Pick or type"></label>
   <label class="fl"><span>Date</span><input id="hr_date" type="date" value="${esc(e.work_date||today)}"></label>
   <label class="fl"><span>Regular hrs</span><input id="hr_reg" type="number" min="0" max="24" step="0.25" inputmode="decimal" value="${e.regular_hours??''}"></label>
   <label class="fl"><span>Overtime hrs</span><input id="hr_ot" type="number" min="0" max="24" step="0.25" inputmode="decimal" value="${e.overtime_hours??''}"></label>
   <label class="fl"><span>Travel hrs</span><input id="hr_tr" type="number" min="0" max="24" step="0.25" inputmode="decimal" value="${e.travel_hours??''}"></label>
   <label class="fl q"><span>Notes</span><input id="hr_notes" value="${esc(e.notes||'')}"></label>
   <button type="button" id="hr_save">${editId?'Save changes':'Add entry'}</button><button type="button" class="sec" id="hr_cancel">Cancel</button></div>`};
 const bindForm=()=>{const v=id=>box.querySelector('#'+id);
  if(!v('hr_save'))return;
  v('hr_save').onclick=async()=>{const person=v('hr_person').value.trim(),job=v('hr_job').value.trim(),date=v('hr_date').value;const reg=+v('hr_reg').value||0,ot=+v('hr_ot').value||0,tr=+v('hr_tr').value||0;
   if(!person||!job||!date)return toast('Person, job and date are required');if([reg,ot,tr].some(x=>x<0||x>24))return toast('Hours must be 0 to 24');if(reg+ot+tr===0)return toast('Enter some hours');
   try{await Auth.hrSave({id:editId||undefined,person_name:person,job_name:job,work_date:date,regular_hours:reg,overtime_hours:ot,travel_hours:tr,notes:v('hr_notes').value.trim()});
    rows=await Auth.hrList();editId=null;showForm=false;if(jobName)jobName=job;toast('Saved');draw()}catch(x){toast('Failed: '+x.message)}};
  v('hr_cancel').onclick=()=>{editId=null;showForm=false;draw()}};
 const draw=()=>{
  const list=jobStats();const grand=list.reduce((s,j)=>s+j.hrs,0);
  if(jobName){
   const j=list.find(x=>x.name===jobName);
   if(!j){jobName=null;showEdits=false;draw();return}
   const ppl=Object.keys(j.ppl).sort().map(n=>{const p=j.ppl[n];return {name:n,reg:p.reg,ot:p.ot,tr:p.tr,days:p.days.size,hrs:p.reg+p.ot+p.tr}});
   const f=rows.filter(r=>r.job_name===jobName).slice().sort((a,b)=>String(b.work_date).localeCompare(String(a.work_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
   const shown=f.slice(0,CAP);
   const editBlock=!f.length?'<p class="s">No entries for this job.</p>':`<p class="s">Showing the ${shown.length} newest entr${shown.length===1?'y':'ies'}${f.length>CAP?` of ${f.length}.`:'.'}</p>
    <div class="tw"><table><thead><tr><th>Date</th><th>Person</th><th>Reg</th><th>OT</th><th>Travel</th><th>Notes</th><th></th></tr></thead><tbody>${shown.map(r=>`<tr data-id="${r.id}"><td data-l="Date">${esc(r.work_date)}</td><td data-l="Person">${esc(r.person_name)}</td><td data-l="Reg">${n2(r.regular_hours)}</td><td data-l="OT">${n2(r.overtime_hours)}</td><td data-l="Travel">${n2(r.travel_hours)}</td><td data-l="Notes">${esc(r.notes||'')}</td><td><span class="row"><button type="button" class="sec sm hr_e">Edit</button><button type="button" class="sec sm danger hr_d">Delete</button></span></td></tr>`).join('')}</tbody></table></div>`;
   box.innerHTML=`<div class="hr-tools"><button type="button" class="sec" id="hr_back">Back to jobs</button>
    <button type="button" class="sec sm" id="hr_add">Add hours</button>
    <button type="button" class="sec sm" id="hr_edits">${showEdits?'Hide entries':'Edit entries'}</button>
    <button type="button" class="sec sm" id="hr_csv">Export CSV</button></div>
    ${showForm?formHtml(jobName):''}
    <h2>${esc(j.name)}</h2>
    <div class="kpis"><div class="kpi"><b>${n2(j.reg)}</b><span>regular</span></div><div class="kpi"><b>${n2(j.ot)}</b><span>overtime</span></div><div class="kpi"><b>${n2(j.tr)}</b><span>travel</span></div><div class="kpi"><b>${j.days}</b><span>days on site</span></div></div>
    <div class="hr-people">${ppl.map(p=>`<div class="hr-person"><b>${esc(p.name)}</b><div class="hr-pnums"><span><b>${n2(p.reg)}</b> regular</span><span><b>${n2(p.ot)}</b> OT</span><span><b>${n2(p.tr)}</b> travel</span><span><b>${p.days}</b> days</span></div></div>`).join('')||'<p class="s">No people on this job.</p>'}</div>
    ${showEdits?editBlock:''}`;
   box.querySelector('#hr_back').onclick=()=>{jobName=null;showForm=false;showEdits=false;editId=null;draw();window.scrollTo(0,0)};
   box.querySelector('#hr_add').onclick=()=>{showForm=true;editId=null;draw();const el=box.querySelector('#hr_person');if(el)el.focus()};
   box.querySelector('#hr_edits').onclick=()=>{showEdits=!showEdits;draw()};
   box.querySelector('#hr_csv').onclick=()=>downloadCsv('powerwave_hr_'+j.name.replace(/[^a-zA-Z0-9]+/g,'_')+'_'+today+'.csv',['Job','Person','Regular hours','Overtime hours','Travel hours','Days on site'],ppl.map(p=>[j.name,p.name,n2(p.reg),n2(p.ot),n2(p.tr),p.days]));
   bindForm();
   box.querySelectorAll('tr[data-id]').forEach(tr=>{const id=tr.dataset.id;tr.querySelector('.hr_e').onclick=()=>{editId=id;showForm=true;draw();window.scrollTo(0,0)};
    tr.querySelector('.hr_d').onclick=async()=>{if(!confirm('Delete this entry?'))return;try{await Auth.hrDel(id);rows=rows.filter(r=>r.id!==id);draw()}catch(x){toast('Failed: '+x.message)}}});
   return}
  box.innerHTML=`<div class="hr-grand"><b>${n2(grand)}</b><span>total hours across ${list.length} job${list.length===1?'':'s'}</span></div>
   <div class="hr-tools"><button type="button" class="sec sm" id="hr_add">Add hours</button></div>
   ${showForm?formHtml(''):''}
   ${list.length?`<div class="hr-jobs">${list.map(j=>`<button type="button" class="hr-job" data-job="${esc(j.name)}"><span class="hn">${esc(j.name)}</span><span class="ht">${n2(j.hrs)}<span class="hu">hours</span></span></button>`).join('')}</div>`:'<p class="s">No hours logged yet.</p>'}`;
  const add=box.querySelector('#hr_add');if(add)add.onclick=()=>{showForm=true;editId=null;draw();const el=box.querySelector('#hr_person');if(el)el.focus()};
  bindForm();
  box.querySelectorAll('.hr-job').forEach(b=>b.onclick=()=>{jobName=b.dataset.job;showForm=false;showEdits=false;editId=null;draw();window.scrollTo(0,0)});
 };
 draw()}
function fromHash(){const h=decodeURIComponent(location.hash.slice(1));let m;
 if((m=/^order=(.+)$/.exec(h))){if(isSoftware())return true;return openOrder(m[1]),true;}
 if((m=/^job=(.+)$/.exec(h))){const name=m[1];const jb=(D.job_board&&D.job_board.jobs||[]).find(j=>j.Job===name);if(jb){if(tab!=='jobs'){tab='jobs';render()}return openJob(jb),true}toast('Job not found');return true}
 if((m=/^rental=(\d+)$/.exec(h))&&R[+m[1]]){if(isSoftware())return true;return openRental(R[+m[1]]),true;}
 if((m=/^unit=(.*)\|(.*)$/.exec(h))){const e=D.equipment.find(e=>e.Unit===m[1]&&e.Serial===m[2]);if(e)return openUnit(e),true}
 return false}

/* ---------- Service tab (Tristen only; data from public.tristen_service, RLS tjacobs@ only) ---------- */
let SVC=null;
function renderService(box,S){SVC=S;
 if(!S){box.innerHTML='<p class="warn">No service list published yet.</p>';return}
 const rows=(S.rows||[]).slice().sort((a,b)=>(a.state==='ready'?0:1)-(b.state==='ready'?0:1)||String(a.went_in||'9999').localeCompare(String(b.went_in||'9999'))||String(a.unit).localeCompare(String(b.unit)));
 const n=rows.length, ready=rows.filter(r=>r.state==='ready').length, shop=n-ready;
 const today=new Date();const days=r=>{if(!r.went_in)return null;const d=Math.round((Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())-Date.parse(r.went_in+'T00:00:00Z'))/864e5);return d};
 const unitLbl=r=>r.unit==='PENDING'?`PENDING <span class="s">(no PWS # yet)</span>`:esc(r.unit);
 const stHTML=r=>r.state==='ready'?pill('Ready','green')+(r.ready_reason?` <span class="s">${esc(r.ready_reason)}</span>`:''):pill('In the shop','amber');
 const ordHTML=r=>r.service_order?`${oLink(r.service_order)}${r.order_status?` <span class="s">${esc(r.order_status)}</span>`:''}`:'<span class="s">not in portal yet</span>';
 const mmHTML=r=>r.mismatch?`<div class="svc-mm">⚠ ${esc(r.mismatch)}</div>`:'';
 const certHTML=r=>r.cert?`<button type="button" class="sec sm svc-cert" data-cert="${esc(r.cert)}">Open cal cert</button>`:'<span class="s">no new cert yet</span>';
 const daysHTML=r=>{const d=days(r);return d==null?'':` <span class="s">(${d} day${d===1?'':'s'})</span>`};
 const k=`<div class="kpis svc-kpis"><div class="kpi"><b>${n}</b><span>at Intellirent</span></div><div class="kpi svc-ready"><b>${ready}</b><span>ready</span></div><div class="kpi svc-shop"><b>${shop}</b><span>in the shop</span></div></div>`;
 const note=`<p class="s svc-note">${n} at Intellirent, ${ready} ready. Ready is listed first, then the longest time in the shop. Equipment at cal stays under the person who had it and goes back to them. Based on the Intellirent portal exports${S.sources&&S.sources.rental_history?` (${esc(S.sources.rental_history)})`:''}; ⚠ marks where the portal and the site disagree (the portal is used).</p>`+(Array.isArray(S.portal_notes)&&S.portal_notes.length?`<div class="svc-notes">${S.portal_notes.map(n=>`<div class="svc-mm">⚠ ${esc(n)}</div>`).join('')}</div>`:'');
 const table=`<div class="tw svc-tw"><table class="svc-table"><thead><tr><th>Status</th><th>Unit</th><th>Model</th><th>Serial</th><th>Whose</th><th>Went in</th><th>Service order</th><th>Facility</th><th>New cal exp</th><th>Cert</th><th>Portal vs site</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.state==='ready'?'svc-r-ready':''}"><td>${stHTML(r)}</td><td><b>${unitLbl(r)}</b>${r.kind==='Repair'?' '+pill('Repair','amber'):''}</td><td>${esc(r.model)}</td><td>${esc(r.serial)}</td><td>${r.holder?who(r.holder):'<span class="s">no holder</span>'}</td><td>${r.went_in?fD(r.went_in):'<span class="s">unknown</span>'}${daysHTML(r)}</td><td>${ordHTML(r)}</td><td>${esc(r.facility)||'<span class="s">unknown</span>'}</td><td>${r.new_cal_exp?fD(r.new_cal_exp):''}</td><td>${certHTML(r)}</td><td>${r.mismatch?`<span class="svc-mm">⚠ ${esc(r.mismatch)}</span>`:'<span class="s">match</span>'}</td></tr>`).join('')||'<tr><td colspan="11" class="s">Nothing is at Intellirent right now.</td></tr>'}</tbody></table></div>`;
 const cards=`<div class="cards svc-cards">${rows.map(r=>`<div class="crd svc-card ${r.state==='ready'?'svc-r-ready':''}"><div class="ct"><b>${unitLbl(r)}</b> ${esc(r.model)} ${stHTML(r)}</div><div class="cm">
   <span><em>Serial</em> ${esc(r.serial)}</span><span><em>Whose</em> ${r.holder?who(r.holder):'no holder'}</span>
   <span><em>Went in</em> ${r.went_in?fD(r.went_in):'unknown'}${daysHTML(r)}</span><span><em>Service order</em> ${ordHTML(r)}</span>
   <span><em>Facility</em> ${esc(r.facility)||'unknown'}</span>${r.new_cal_exp?`<span><em>New cal exp</em> ${fD(r.new_cal_exp)}</span>`:''}${r.kind==='Repair'?'<span><em>Type</em> Repair</span>':''}</div>
   ${mmHTML(r)}<div class="svc-cert-row">${certHTML(r)}</div></div>`).join('')||'<p class="s">Nothing is at Intellirent right now.</p>'}</div>`;
 box.innerHTML=k+note+table+cards+(S.built?`<p class="s">Service list built ${fmtT(S.built)}</p>`:'');
 box.querySelectorAll('.svc-cert').forEach(b=>b.onclick=async ev=>{ev.preventDefault();ev.stopPropagation();
  if(!Auth.live||!Auth.certUrl){toast('Open the live site while signed in to view certs.');return}
  try{const u=await Auth.certUrl(b.dataset.cert);const w=window.open(u,'_blank','noopener');if(!w)location.href=u}catch(e){toast('Cal cert: '+(e.message||e))}});
}
/* ---------- tabs ---------- */
const TABS=[['myeq','My Equipment'],['problems','Problems'],['rentals','Live Rentals'],['equipment','Equipment'],['tech','Tech Assignments'],['certsneeded','Certs Needed'],
 ['orders','Intellirent Orders'],['orderlist','Order List'],['jobs','Jobs'],['reports','Reports'],['spend','Rental Spend'],['expiredcals','Expired Cal Sheets'],['estimates','Estimates'],['hr','HR'],['service','Service'],['admin','Admin'],['account','Account']];
const isTristen=()=>!Auth.live||String(Auth.email||'').trim().toLowerCase()==='tjacobs@powerwaveserv.com';
const techOnly=()=>!!(Auth.live&&Auth.role==='user'&&!Auth.isAdmin);
const myTechName=()=>{const em=String(Auth.email||'').trim().toLowerCase();return (D&&D.tech_emails&&D.tech_emails[em])||null};
let tab=(location.hash||'#myeq').slice(1);if(/=/.test(tab))tab='myeq';if(tab==='users')tab='admin';if(tab==='rentals'&&!(location.hash||'').slice(1))tab='myeq';
function nav(){const tabs=TABS.filter(([k])=>{
  if(k==='problems')return !!(window.Field&&(Field.canUse()||Field.canManageProblems()));
  if(k==='account')return !!Auth.live;
  if(k==='service')return isTristen();
  if(k==='hr')return Auth.hasHr();
  if(k==='reports')return !!(Auth.live&&(Auth.isAdmin||(Auth.role==='user'&&myTechName())));
  if(techOnly())return k==='myeq'||k==='jobs';
  if(isSoftware())return k==='myeq'||k==='equipment'||k==='tech'||k==='certsneeded'||k==='jobs'||k==='search';
  if(k==='admin'||k==='spend'||k==='estimates'||k==='expiredcals')return !!Auth.isAdmin;
  return true});
 if(tab==='problems'&&!(window.Field&&(Field.canUse()||Field.canManageProblems())))tab='myeq';
 if(tab==='duesoon')tab='myeq';
 if(tab==='service'&&!isTristen())tab='myeq';
 if(tab==='hr'&&!Auth.hasHr())tab='myeq';
 if(tab==='estimates'&&!Auth.isAdmin)tab='myeq';
 if(tab==='expiredcals'&&!Auth.isAdmin)tab='myeq';
 if(tab==='reports'&&!(Auth.live&&(Auth.isAdmin||(Auth.role==='user'&&myTechName()))))tab='myeq';
 if(techOnly()&&tab!=='myeq'&&tab!=='account'&&tab!=='jobs'&&tab!=='hr'&&tab!=='reports'&&tab!=='problems')tab='myeq';
 if(isSoftware()&&!(['myeq','equipment','tech','certsneeded','jobs','search','account','hr'].includes(tab)))tab='myeq';
 document.body.classList.toggle('tech-only',techOnly());
 document.getElementById('tabs').innerHTML=tabs.map(([k,l])=>`<button role="tab" class="${k===tab?'on':''}" data-t="${k}">${l}</button>`).join('');
 document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.t;location.hash=tab;render()})}
function render(){nav();app.innerHTML='';(V[tab]||V.rentals)();Combo.scan();window.scrollTo(0,0)}
const fmtT=t=>t?new Date(t).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})+' CT':'';
const head=h=>{const d=document.createElement('div');d.className='hd';d.innerHTML=`<h1>${h}</h1><span class="s">Data as of ${fmtT(D.built)}</span>`;app.append(d)};
const noCal=e=>!!(e&&(e._no_cal||e['Cal required']===false||/no cal required/i.test(e['Cal status']||'')));
const needsRecal=e=>!!(e&&(e._recal||e['Needs recal']));
const recalBadge=e=>needsRecal(e)?`<span class="recal-badge" title="Send in for cal">Needs recal</span>`:'';
const dueInfo=e=>{if(noCal(e))return {k:'nocal',t:'No cal required',n:null};
 if(needsRecal(e))return {k:'recal',t:'Needs recal',n:-99999};
 const d=pd(e&&e['Due date']);if(!d)return {k:'nodate',t:'no due date',n:null};const n=days(TODAY(),d);
 return n<0?{k:'over',t:`overdue ${-n}d`,n}:n<=30?{k:'soon',t:`due in ${n}d`,n}:{k:'ok',t:`${n}d left`,n}};
/* My Equipment countdown: only when cal expires in 30 days or less (or already expired). No-cal models are excluded. Days are computed from today so the countdown updates daily. */
const soonInfo=e=>{if(noCal(e))return null;const d=pd(e&&e['Due date']);if(!d)return null;const n=days(TODAY(),d);if(n>30)return null;
 if(n<0)return {k:'expired',t:'EXPIRED',n};
 if(n===0)return {k:'urgent',t:'Due today',n};
 if(n<=14)return {k:'urgent',t:`${n} day${n===1?'':'s'} left`,n};
 return {k:'warn',t:`${n} days left`,n}};
const soonHTML=s=>`<span class="cdown ${s.k}">${esc(s.t)}</span>`;
const leftTxt=d=>d.k==='nocal'?'No cal required':d.k==='recal'?'Needs recal':d.n==null?'—':d.n<0?`Overdue ${-d.n} day${d.n===-1?'':'s'}`:d.n===0?'Due today':`${d.n} day${d.n===1?'':'s'}`;
const leftHTML=d=>`<span class="left ${d.k}"${d.k==='recal'?' title="Send in for cal"':''}>${leftTxt(d)}</span>`;
const dueWin=d=>d.k==='nocal'?'No cal required':d.k==='recal'||(d.n!=null&&d.n<0)?'Overdue':d.n==null?'No date':d.n<=30?'Due in 30 days':'Later';
const leftCol={k:'_left',label:'Days left',s:x=>x._d.n,v:x=>leftTxt(x._d),html:x=>leftHTML(x._d)};
const quickDue=(key,E)=>{const st=state[key]||(state[key]={q:'',f:{},sort:'Days left',dir:1,n:100,more:false});const cur=st.f['Due window']||'';
 const b=document.createElement('div');b.className='qf';b.innerHTML=['','Overdue','Due in 30 days'].map(v=>`<button class="${cur===v?'on':''}" data-v="${v}">${v||'All'} <small>${v?E.filter(e=>dueWin(e._d)===v||(v==='Due in 30 days'&&e._d.k==='soon')).length:E.length}</small></button>`).join('');
 b.querySelectorAll('button').forEach(x=>x.onclick=()=>{st.f['Due window']=x.dataset.v;render()});return b};
const kpis=items=>{const k=document.createElement('div');k.className='kpis';k.innerHTML=items.map(([v,l,w])=>`<div class="kpi ${w?'warnk':''}"><b>${v}</b><span>${l}</span></div>`).join('');app.append(k)};
const groupOrders=(title,L)=>{const nos=[...new Set(L.map(r=>r.Order))].map(n=>OI[n]).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 openPanel(title,`<p class="s">${nos.length} orders · tap one for detail</p>${nos.map(x=>`<div class="line"><div class="lt">${oLink(x.no)} <span class="s">${fD(x.date)}</span> <b style="float:right">${usd(x.total)}</b></div><div class="lm">${esc(x.who)} · ${esc(x.where)}</div></div>`).join('')}`)};


/* ---------- Equipment transfers (live, table equipment_transfers). Site-only; never touches the tracker xlsx or Dropbox. ---------- */
let XFER_LATEST=[], XFER_BASE=null, XBASE_EQ=null;
const xferCanUse=()=>!!(Auth.live&&Auth.listTransferLatest&&myTechName()&&(Auth.isAdmin||Auth.role==='user'));
const xferRoster=()=>[...new Set(Object.values((D&&D.tech_emails)||{}))].sort((a,b)=>a.localeCompare(b));
const rentalUnitKey=r=>{const bc=String(r.Barcode||'').trim();return bc?{unit:bc,serial:String(r.Serial||'').trim()}:{unit:String(r.Order||'').trim(),serial:String(r.Serial||'').trim()}};
const xferKey=(kind,unit,serial)=>`${kind}|${unit||''}|${serial||''}`;
function xferLatestMap(){const m={};XFER_LATEST.forEach(t=>{m[xferKey(t.kind,t.unit,t.serial)]=t});return m}
function xferBase(){
  if(!XFER_BASE||XFER_BASE.D!==D){
    XFER_BASE={D,people:JSON.parse(JSON.stringify(D.people_equipment||[]))};
    XBASE_EQ=new Map((D.equipment||[]).map(e=>[e,{Holder:e.Holder,'Tech name':e['Tech name']}]));
  }
  return XFER_BASE;
}
const XFER_PLACES=['Office','Job Trailer'];
function rentalAsUnit(r){
  const k=rentalUnitKey(r);
  return {Unit:k.unit,Serial:k.serial,Asset:String(r.Barcode||'').trim(),Model:r.Item||r.Description||'',Description:r.Description||r.Item||'',
    'Cal date':'','Due date':r['Cal exp']||'','Cert PDF':'','Holder':'','Status':'ON RENT',_rental:true,_order:r.Order,_no_cal:r._no_cal,'Cal status':r['Cal status']};
}
function applyTransfers(){
  if(!D)return;
  const base=xferBase();
  D.people_equipment=JSON.parse(JSON.stringify(base.people));
  (D.equipment||[]).forEach(e=>{const b=XBASE_EQ.get(e);if(b){e.Holder=b.Holder;e['Tech name']=b['Tech name'];delete e._xfer}});
  D._xferAway={};
  if(!XFER_LATEST.length)return;
  const people=D.people_equipment;
  const findPerson=n=>people.find(p=>p.name===n&&(n==='Job Trailer'?p.location:!p.location))||people.find(p=>p.name===n);
  const eqBy={};(D.equipment||[]).forEach(e=>{eqBy[`${e.Unit||''}|${e.Serial||''}`]=e});
  const rentBy={};(D.rentals||[]).forEach(r=>{if(String(r.Status).startsWith('ON RENT')){const k=rentalUnitKey(r);rentBy[`${k.unit}|${k.serial}`]=r}});
  XFER_LATEST.forEach(t=>{
    const uk=`${t.unit||''}|${t.serial||''}`;
    let item=null, fromList=null;
    if(t.kind==='owned'){
      for(const p of people){const i=(p.units||[]).findIndex(u=>`${u.Unit||''}|${u.Serial||''}`===uk);if(i>=0){item=p.units.splice(i,1)[0];fromList=p.name;break}}
      const eq=eqBy[uk];
      if(!item&&eq)item={Unit:eq.Unit,Model:eq.Model,Serial:eq.Serial,Description:eq.Description||'','Asset':eq.Asset||'','Cal date':eq['Cal date'],'Due date':eq['Due date'],
        'Cal tag':eq['Cal tag'],'Cal status':eq['Cal status'],_no_cal:eq._no_cal,_recal:eq._recal,'Needs recal':eq['Needs recal']||'','Cert note':eq['Cert note']||'','Cert PDF':eq['Cert PDF']||'',
        Holder:eq.Holder,Status:eq.Status,'Status label':eq['Status label'],'Tech name':eq['Tech name']||''};
      if(eq){eq._xfer=t;eq['Tech name']=xferRoster().includes(t.to_holder)||XFER_PLACES.includes(t.to_holder)?t.to_holder:'';
        eq.Holder=t.to_holder==='Office'?'OFFICE':t.to_holder==='Other'?('Other'+(t.note?': '+t.note:'')):t.to_holder}
    }else{
      const r=rentBy[uk];if(!r)return; // rental no longer on rent: transfer no longer applies
      item=rentalAsUnit(r);fromList='Intellirent';
    }
    if(!item)return;
    item._xfer=t;item._xferFrom=t.from_holder||fromList||'';
    const to=t.to_holder;
    if(xferRoster().includes(to)||XFER_PLACES.includes(to)){
      let p=findPerson(to);
      if(!p){p={name:to,location:XFER_PLACES.includes(to),units:[]};people.push(p)}
      p.units=p.units||[];p.units.push(item);
    }else{
      D._xferAway[xferKey(t.kind,t.unit,t.serial)]={item,t};
    }
  });
}
async function refreshTransfers(){
  XFER_LATEST=[];
  if(!Auth.live||!Auth.listTransferLatest)return;
  try{XFER_LATEST=await Auth.listTransferLatest()||[]}catch(e){XFER_LATEST=[]}
  applyTransfers();
}
// Confirmation state that respects transfers.
const xferOf=e=>e&&e._xfer||null;
const _siteConfirmed0=siteConfirmed, _markedNotMine0=markedNotMine, _awaitingConfirm0=awaitingConfirm;
siteConfirmed=function(e){
  const t=xferOf(e);if(!t)return _siteConfirmed0(e);
  if(t.action==='claim')return true;            // a tech adding a unit to their own list counts as confirmed by them
  const c=SITE_CONF_T[`${e.Unit||''}|${e.Serial||''}|${t.to_holder}`];
  return !!(c&&c.status==='confirmed'&&c.tech_name===t.to_holder&&new Date(c.confirmed_at)>=new Date(t.transferred_at));
};
markedNotMine=function(e){
  const t=xferOf(e);if(!t)return _markedNotMine0(e);
  const c=SITE_CONF_T[`${e.Unit||''}|${e.Serial||''}|${t.to_holder}`];
  return !!(c&&c.status==='not_mine'&&c.tech_name===t.to_holder&&new Date(c.confirmed_at)>=new Date(t.transferred_at));
};
awaitingConfirm=function(e){
  const t=xferOf(e);if(!t)return _awaitingConfirm0(e);
  if(t.action==='claim')return false;
  if(!xferRoster().includes(t.to_holder))return false;
  return !siteConfirmed(e)&&!markedNotMine(e);
};
function xferAwaySection(p){
  // Units this person sent to Intellirent or to "Other": shown under their own list so they can see where it went.
  if(!D||!D._xferAway||p.location)return;
  const rows=Object.values(D._xferAway).filter(x=>x.t.from_holder===p.name||(x.t.kind==='rental'&&x.t.actor_name===p.name&&x.t.from_holder==='Intellirent'));
  if(!rows.length)return;
  const d=document.createElement('div');d.className='xf-away';
  d.innerHTML=`<h3>Moved off this list</h3>`+rows.map(({item,t})=>`<div class="xf-away-row"><b>${esc(descOf(item)||item.Unit||'')}</b> <span class="s">${esc(assetOf(item)||item.Unit||'')}${serialOf(item)?` &middot; S/N ${esc(serialOf(item))}`:''}</span><div class="s">${t.to_holder==='Intellirent'?'Back to Intellirent':'Other: '+esc(t.note||'')} &middot; ${esc(fmtT(t.transferred_at))}</div>${xferLocationsHTML(t)}</div>`).join('');
  app.append(d);
}
const xferHolderLabel=h=>h==='Office'?'Office':h==='Intellirent'?'Intellirent':h==='MISSING'?'no one (missing)':(h||'');
const xferLocationInputs='<label class="xf-l">Coming from (required)<input type="text" id="xf_from" required maxlength="200" autocomplete="off" placeholder="Truck, job site, person or place"></label>'+
  '<label class="xf-l">Going to (required)<input type="text" id="xf_to" required maxlength="200" autocomplete="off" placeholder="Truck, job site, person or place"></label>';
const xferLocationsHTML=t=>(t.coming_from||t.going_to)?'<div class="me-site-note">Coming from: '+esc(t.coming_from||'')+' &middot; Going to: '+esc(t.going_to||'')+'</div>':'';
function xferReadLocations(p,msg){
  const f=p.querySelector('#xf_from'), t=p.querySelector('#xf_to');
  const coming_from=f.value.trim(), going_to=t.value.trim();
  if(!coming_from&&!going_to){msg('Transfer blocked: say where it is coming from and where it is going.');f.focus();return null}
  if(!coming_from){msg('Transfer blocked: say where it is coming from.');f.focus();return null}
  if(!going_to){msg('Transfer blocked: say where it is going.');t.focus();return null}
  return {coming_from,going_to};
}
function xferClearLocationMsg(p,msg){
  p.querySelectorAll('#xf_from,#xf_to').forEach(i=>i.oninput=()=>{
    if(p.querySelector('#xf_from').value.trim()&&p.querySelector('#xf_to').value.trim())msg('');
  });
}
function xferNoteHTML(e){
  const t=xferOf(e);if(!t)return '';
  const when=fmtT(t.transferred_at);
  if(t.action==='claim')return `<div class="me-site-note">Added by ${esc(t.actor_name||t.to_holder)} ${esc(when)}${t.from_holder?` (from ${esc(xferHolderLabel(t.from_holder))})`:''}</div>` + xferLocationsHTML(t);
  return `<div class="me-site-note">Transferred from ${esc(xferHolderLabel(t.from_holder))} by ${esc(t.actor_name||'')} ${esc(when)}${t.note?`. Note: ${esc(t.note)}`:''}</div>` + xferLocationsHTML(t);
}
function xferCatalog(){
  const out=[], m=xferLatestMap(), base=xferBase();
  const snap={};
  base.people.forEach(p=>(p.units||[]).forEach(u=>{snap[`${u.Unit||''}|${u.Serial||''}`]=p.name}));
  (D.equipment||[]).forEach(e=>{
    const uk=`${e.Unit||''}|${e.Serial||''}`, t=m[xferKey('owned',e.Unit,e.Serial)];
    out.push({kind:'owned',unit:e.Unit||'',serial:e.Serial||'',label:descOf(e)||e.Model||e.Unit||'',asset:assetOf(e),holder:t?t.to_holder:(snap[uk]||'MISSING'),model:e.Model||''});
  });
  (D.rentals||[]).forEach(r=>{
    if(!String(r.Status).startsWith('ON RENT'))return;
    const k=rentalUnitKey(r), t=m[xferKey('rental',k.unit,k.serial)];
    out.push({kind:'rental',unit:k.unit,serial:k.serial,label:(r.Description||r.Item||'')+' (rental '+r.Order+')',asset:r.Barcode||'',holder:t?t.to_holder:'Intellirent',model:r.Item||'',barcode:r.Barcode||'',order:r.Order});
  });
  return out;
}
function xferErr(err){const m=String(err&&err.message||err||'');
  if(/row-level security/i.test(m))return 'Not allowed: you can only move units on your own list.';
  return m||'Could not save transfer'}
function openTransferOut(e,holderName){
  const mine=myTechName(), isAdmin=!!Auth.isAdmin;
  const kind=e._rental?'rental':'owned';
  const roster=xferRoster().filter(n=>n!==holderName);
  const p=openPanel('Transfer '+(descOf(e)||e.Unit||'unit'),`<div class="xf">
    <p class="s">${esc(assetOf(e))}${serialOf(e)?` &middot; S/N ${esc(serialOf(e))}`:''}${e._rental?` &middot; rental ${esc(e._order||'')}`:''}<br>Currently on: <b>${esc(holderName)}</b></p>
    ${xferLocationInputs}
    <label class="xf-l">Who is getting it? (required)</label>
    <div class="xf-opts">
      <label><input type="radio" name="xfto" value="tech"> Another tech</label>
      ${kind==='rental'?`<label><input type="radio" name="xfto" value="intellirent"> Back to Intellirent</label>`:''}
      <label><input type="radio" name="xfto" value="other"> Other (note required)</label>
    </div>
    <label class="xf-l" id="xftechl" hidden>Which tech?<select id="xftech"><option value="">Choose a tech</option>${roster.map(n=>`<option>${esc(n)}</option>`).join('')}</select></label>
    <label class="xf-l">Note <span class="s" id="xfnotereq">(optional)</span><textarea id="xfnote" rows="2" maxlength="500" placeholder="Anything the office should know"></textarea></label>
    <p class="warn" id="xfmsg" hidden></p>
    <div class="me-actions"><button type="button" id="xfgo">Transfer</button><button type="button" class="sec" id="xfcancel">Cancel</button></div>
  </div>`);
  const msg=t=>{const m=p.querySelector('#xfmsg');m.hidden=!t;m.textContent=t||''};
  p.querySelectorAll('input[name=xfto]').forEach(r=>r.onchange=()=>{
    p.querySelector('#xftechl').hidden=r.value!=='tech';
    p.querySelector('#xfnotereq').textContent=r.value==='other'?'(required)':'(optional)';
  });
  xferClearLocationMsg(p,msg);
  p.querySelector('#xfcancel').onclick=closePanel;
  p.querySelector('#xfgo').onclick=async()=>{
    const sel=p.querySelector('input[name=xfto]:checked');
    const locations=xferReadLocations(p,msg);if(!locations)return;
    const note=p.querySelector('#xfnote').value.trim();
    if(!sel)return msg('Choose who is getting it.');
    let to='', dt=sel.value;
    if(dt==='tech'){to=p.querySelector('#xftech').value;if(!to)return msg('Choose which tech it is going to.')}
    else if(dt==='intellirent')to='Intellirent';
    else {to='Other';if(!note)return msg('Add a note saying where it is going.')}
    const btn=p.querySelector('#xfgo');btn.disabled=true;
    try{
      await Auth.addTransfer({action:isAdmin&&holderName!==mine?'admin_move':'transfer_out',kind,unit:e.Unit||'',serial:e.Serial||'',
        barcode:kind==='rental'?(e.Asset||null):null,rental_order:kind==='rental'?(e._order||null):null,
        item_label:descOf(e)||'',to_holder:to,dest_type:dt,note:note||null,...locations});
      closePanel();await refreshTransfers();render();toast('Transferred to '+xferHolderLabel(to));
    }catch(err){btn.disabled=false;msg(xferErr(err))}
  };
}
function openAddToList(prefill){
  const mine=myTechName();
  const cat=xferCatalog().filter(x=>x.holder!==mine);
  const roster=xferRoster().filter(n=>n!==mine);
  let picked=null;
  const p=openPanel('Add equipment to my list',`<div class="xf">
    <label class="xf-l">Find the unit (unit, serial, or model)<input type="search" id="xfq" placeholder="e.g. PWS00036, 18184, Fluke" autocomplete="off" value="${esc(typeof prefill==='string'?prefill:'')}"></label>
    <div class="xf-results" id="xfres"></div>
    <div id="xfpicked" class="xf-picked" hidden></div>
    <div id="xfsrcbox" hidden>
      <label class="xf-l">Where did you get it? (required)</label>
      <div class="xf-opts">
        <label><input type="radio" name="xfsrc" value="tech"> From another tech</label>
        <label><input type="radio" name="xfsrc" value="intellirent"> Intellirent pickup</label>
        <label><input type="radio" name="xfsrc" value="other"> Other (note required)</label>
      </div>
      <label class="xf-l" id="xfsrcdl" hidden>Which tech?<select id="xfsrcd"><option value="">Choose a tech</option>${roster.map(n=>`<option>${esc(n)}</option>`).join('')}</select></label>
      ${xferLocationInputs}
      <label class="xf-l">Note <span class="s" id="xfnotereq">(optional)</span><textarea id="xfnote" rows="2" maxlength="500"></textarea></label>
      <div class="me-actions"><button type="button" id="xfgo">Add to my list</button><button type="button" class="sec" id="xfcancel">Cancel</button></div>
    </div>
    <p class="warn" id="xfmsg" hidden></p>
  </div>`);
  const msg=t=>{const m=p.querySelector('#xfmsg');m.hidden=!t;m.textContent=t||''};
  const draw=()=>{
    const q=p.querySelector('#xfq').value.trim().toLowerCase();
    const box=p.querySelector('#xfres');
    if(picked){box.innerHTML='';return}
    if(!q){box.innerHTML='<p class="s">Type to search owned equipment and current rentals.</p>';return}
    const terms=q.split(/\s+/);
    const hits=cat.filter(x=>{const s=`${x.unit} ${x.serial} ${x.label} ${x.model} ${x.asset} ${x.order||''}`.toLowerCase();return terms.every(t=>s.includes(t))}).slice(0,30);
    box.innerHTML=hits.length?hits.map((x,i)=>`<button type="button" class="xf-hit" data-i="${i}"><b>${esc(x.label)}</b><div class="s">${esc(x.asset||x.unit)}${x.serial?` &middot; S/N ${esc(x.serial)}`:''} &middot; now: ${esc(xferHolderLabel(x.holder))}</div></button>`).join(''):'<p class="s">No match.</p>';
    box.querySelectorAll('.xf-hit').forEach(b=>b.onclick=()=>{
      picked=hits[+b.dataset.i];
      const pk=p.querySelector('#xfpicked');pk.hidden=false;
      pk.innerHTML=`<b>${esc(picked.label)}</b><div class="s">${esc(picked.asset||picked.unit)}${picked.serial?` &middot; S/N ${esc(picked.serial)}`:''} &middot; now: ${esc(xferHolderLabel(picked.holder))}</div><button type="button" class="sec sm" id="xfunpick">Choose a different unit</button>`;
      p.querySelector('#xfsrcbox').hidden=false;p.querySelector('#xfq').closest('label').hidden=true;draw();
      pk.querySelector('#xfunpick').onclick=()=>{picked=null;pk.hidden=true;p.querySelector('#xfsrcbox').hidden=true;p.querySelector('#xfq').closest('label').hidden=false;draw()};
    });
  };
  p.querySelector('#xfq').oninput=draw;draw();
  p.querySelectorAll('input[name=xfsrc]').forEach(r=>r.onchange=()=>{
    p.querySelector('#xfsrcdl').hidden=r.value!=='tech';
    p.querySelector('#xfnotereq').textContent=r.value==='other'?'(required)':'(optional)';
  });
  xferClearLocationMsg(p,msg);
  p.querySelector('#xfcancel').onclick=closePanel;
  p.querySelector('#xfgo').onclick=async()=>{
    if(!picked)return msg('Pick a unit first.');
    const sel=p.querySelector('input[name=xfsrc]:checked');
    const note=p.querySelector('#xfnote').value.trim();
    if(!sel)return msg('Say where you got it.');
    let sd=null;
    if(sel.value==='tech'){sd=p.querySelector('#xfsrcd').value;if(!sd)return msg('Choose which tech it came from.')}
    if(sel.value==='other'&&!note)return msg('Add a note saying where you got it.');
    const locations=xferReadLocations(p,msg);if(!locations)return;
    const btn=p.querySelector('#xfgo');btn.disabled=true;
    try{
      await Auth.addTransfer({action:'claim',kind:picked.kind,unit:picked.unit,serial:picked.serial,
        barcode:picked.kind==='rental'?(picked.barcode||null):null,rental_order:picked.kind==='rental'?(picked.order||null):null,
        item_label:picked.label,to_holder:mine,dest_type:'tech',source_type:sel.value,source_detail:sd,note:note||null,...locations});
      closePanel();await refreshTransfers();if(state.myeq)state.myeq.person=mine;render();toast('Added to your list');
    }catch(err){btn.disabled=false;msg(xferErr(err))}
  };
}

const V={
 expiredcals(){head('Expired Cal Sheets');if(!Auth.isAdmin){app.insertAdjacentHTML('beforeend','<p class="warn">Admins only.</p>');return}
  const box=document.createElement('div');box.innerHTML='<p class="s">Loading expired cal sheets…</p>';app.append(box);
  (async()=>{
   let S=null;try{S=await Auth.adminSpend()}catch(e){box.innerHTML=`<p class="warn">Could not load: ${esc(e.message)}</p>`;return}
   const X=S&&S.expired_cal_sheets;
   if(!X){box.innerHTML='<p class="warn">No expired cal sheet list published yet.</p>';return}
   const rows=X.rows||[];
   box.innerHTML=`<div class="xc-bar" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0 10px">
     <input id="xc_q" type="search" placeholder="Search unit, serial, model, file…" autocomplete="off" style="flex:1 1 260px;max-width:460px;padding:8px 10px;border:1px solid #c5cdd9;border-radius:8px;font-size:14px">
     <span id="xc_count" class="s"></span></div>
    <p class="s">Most recently expired first. PowerWave Cal Sheets only (Expired folder and past dated folders).</p>
    <div class="tw"><table><thead><tr><th>Unit</th><th>Serial</th><th>Make / model</th><th>Due</th><th>Folder</th><th>File</th><th>Sheet</th></tr></thead><tbody id="xc_body"></tbody></table></div>`;
   const hay=r=>[r.unit,r.serial,r.model,r.due,r.folder,r.file].map(v=>String(v||'').toLowerCase()).join(' ');
   const draw=()=>{
    const q=(document.getElementById('xc_q').value||'').trim().toLowerCase();
    const terms=q.split(/\s+/).filter(Boolean);
    const shown=rows.map((r,i)=>[r,i]).filter(([r])=>terms.every(t=>hay(r).includes(t)));
    document.getElementById('xc_count').textContent=terms.length?`${shown.length} of ${rows.length} expired PowerWave cal sheets`:`${rows.length} expired PowerWave cal sheet${rows.length===1?'':'s'}`;
    document.getElementById('xc_body').innerHTML=shown.length?shown.map(([r,i])=>`<tr><td>${esc(r.unit)}</td><td>${esc(r.serial)}</td><td>${esc(r.model)}</td><td>${esc(r.due||'')}</td><td>${esc(r.folder)}</td><td>${esc(r.file)}</td><td><button type="button" class="btn sec xc-open" data-i="${i}">Open sheet</button></td></tr>`).join(''):'<tr><td colspan="7" class="s">No expired cal sheets match.</td></tr>';
    box.querySelectorAll('.xc-open').forEach(b=>b.onclick=async()=>{
     const r=rows[+b.dataset.i];
     if(!r||!r.storage){toast('Sheet not uploaded');return}
     try{const u=await Auth.pdfUrl(r.storage);const w=window.open(u,'_blank','noopener');if(!w)location.href=u}
     catch(e){toast('Cal sheet: '+(e.message||e))}
    });
   };
   document.getElementById('xc_q').oninput=draw;
   draw();
  })()},
 estimates(){if(!Auth.isAdmin){app.innerHTML='<p class="warn">Admins only.</p>';return}const d=document.createElement('div');d.className='hd';d.innerHTML='<h1>Estimates</h1><span class="s">Estimates (admin only)</span>';app.append(d);
  Estimates.setJobs(()=>[...new Set(((D.job_board&&D.job_board.jobs)||[]).map(j=>j.Job).filter(j=>j&&j!=='Unassigned'))].sort());Estimates.view(app)},
 rentals(){head('Live Rentals');
  const on=R.filter(isOn),now=TODAY(),yr=String(now.getFullYear()),ym=yr+'-'+String(now.getMonth()+1).padStart(2,'0');
  const tot=f=>{let a=0,e=0;R.forEach(r=>{if(!f(r)||r._c.spent==null)return;a+=r._c.spent;if(r._c.est)e+=r._c.spent});return [usd(a),e?`incl. ${usd(e)} est.`:'actual']};
  const all=tot(()=>true),y=tot(r=>String(r['Out date']).startsWith(yr)),m=tot(r=>String(r['Out date']).startsWith(ym));
  const accr=on.reduce((a,r)=>a+(r._c.spent||0),0),unk=on.filter(r=>r._c.spent==null).length;
  kpis([[all[0],'spent all-time · '+all[1]],[y[0],'spent in '+yr+' · '+y[1]],[m[0],'this month · '+m[1]],[on.length,`on rent now · ${usd(accr)} accrued (est.)${unk?` · ${unk} price unknown`:''}`,unk]]);
  const st=state.rentals||(state.rentals={q:'',f:{},sort:null,dir:-1,n:100,more:false});
  app.append(listView('rentals',R,{problem:rentalProblemInfo,what:'item, order, person, serial',open:openRental,rowClass:r=>isOn(r)?'r-on':'',
   pre:r=>state.rentals.sort?r:[...r].sort((a,b)=>(isOn(b)-isOn(a))||String(b['Out date']).localeCompare(String(a['Out date']))),
   cols:[{k:'Item',label:'Equipment',html:r=>`<b>${esc(r.Description||r.Item||'')}</b>${idLine(r)?`<div class="s">${esc(idLine(r))}</div>`:''}`},{k:'Order',html:r=>oLink(r.Order)},{k:'Who',html:r=>who(r['Placed by']&&r['Placed by']!=='(unknown)'?r['Placed by']:(r['Who (ordered by)']!=='(unknown)'?r['Who (ordered by)']:'')),v:r=>r['Placed by']&&r['Placed by']!=='(unknown)'?r['Placed by']:(r['Who (ordered by)']!=='(unknown)'?r['Who (ordered by)']:'')},
    {k:'Where',v:r=>r.Job||r['Ship to']||r['Where (ship to / job)']||''},{k:'Days out',v:r=>r._c.days},
    {k:'$ spent',v:r=>r._c.spent,html:r=>r._c.spent!=null?`${usd(r._c.spent)}${r._c.est?' <small class="est">est.</small>':''}`:'<span class="unk">?</span>'},
    {k:'Status',v:r=>isOn(r)?'On rent':r.Status==='RETURNED'?'Returned':'Likely returned',html:stPill}],
   filters:[{k:'Status',v:r=>isOn(r)?'On rent':r.Status==='RETURNED'?'Returned':'Likely returned'},{k:'Who',v:r=>r['Placed by']||r['Who (ordered by)']},{k:'Year',v:r=>String(r['Out date']||'').slice(0,4)}],
   more:[{k:'Job'},{k:'Type'},{k:'Spend',v:r=>r._c.spent==null?'Price unknown':r._c.est?'Estimate':'Actual'},{k:'Intellirent facility',label:'IR facility'}]}));
  if(D.quotes&&D.quotes.length)app.append(fold('Quotes (not spend)',listView('quotes',D.quotes,{what:'quotes',open:q=>openRow('Quote '+q.Quote,q),cols:[{k:'Quote'},{k:'Item'},{k:'Line total'},{k:'Received',v:q=>fD(String(q.Received).slice(0,10))}]})));
  app.append(fold('How on-rent spend is estimated',Object.assign(document.createElement('p'),{className:'s',innerHTML:'Running totals for actual rental spend (by year, model, person, and job) live on the admin-only <b>Rental Spend</b> tab. Here, items still on rent without an invoiced amount are <b>estimates</b> from order rates (never invented). No rate on file = price unknown.'})));
 },

 service(){head('Service');if(!isTristen()){app.insertAdjacentHTML('beforeend','<p class="warn">Not available.</p>');return}
  const box=document.createElement('div');box.id='svc';box.innerHTML='<p class="s">Loading…</p>';app.append(box);
  Auth.serviceData().then(S=>renderService(box,S)).catch(e=>{box.innerHTML=`<p class="warn">Could not load the service list: ${esc(e.message||e)}</p>`})},
 problems(){head('Problems');if(window.Field&&(Field.canUse()||Field.canManageProblems()))Field.renderProblemsTab(app)},
 reports(){head('Reports');if(window.Field)Field.renderReportsTab(app)},
 myeq(){head('My Equipment');
  applyTransfers();
  const people=(D.people_equipment||[]).map(p=>({...p,units:(p.units||[]).map(e=>({...e,_d:dueInfo(e)}))}));
  const mine=myTechName();
  const isTrailer=p=>!!(p.location&&p.name==='Job Trailer');
  // Signed-in techs (and admins like Kyle) get a personal section even with 0 confirmed units.
  if(mine&&!people.some(p=>p.name===mine&&!p.location)){
    people.push({name:mine,location:false,units:[]});
  }
  let visible;
  if(techOnly()){
    // Own gear plus the Job Trailer location. Never Office, never other techs.
    visible=people.filter(p=>(p.name===mine&&!p.location)||isTrailer(p));
    if(!visible.length){
      app.insertAdjacentHTML('beforeend', mine
        ? `<p>No confirmed equipment is assigned to <b>${esc(mine)}</b> right now.</p>`
        : `<p>Your account is not linked to a technician name. Ask an admin to check the email mapping.</p>`);
      return;
    }
  }else{
    visible=people;
    if(!visible.length){app.insertAdjacentHTML('beforeend','<p>No confirmed equipment is assigned to anyone right now.</p>');return}
  }
  const defaultPerson=mine&&visible.some(p=>p.name===mine)?mine:visible[0].name;
  const st=state.myeq||(state.myeq={person:defaultPerson});
  if(!visible.some(p=>p.name===st.person))st.person=defaultPerson;
  if(visible.length>1){
    const sw=document.createElement('div');sw.className='me-people';
    sw.innerHTML=visible.map(p=>{
      const unc=p.units.filter(awaitingConfirm).length;
      const badge=(Auth.isAdmin&&unc)?`<span class="me-unc">Unconfirmed ${unc}</span>`:'';
      return `<button type="button" class="${p.name===st.person?'on':''}" data-p="${esc(p.name)}">${esc(p.name)} <small>${p.units.length}</small>${badge}</button>`;
    }).join('');
    sw.querySelectorAll('button').forEach(b=>b.onclick=()=>{state.myeq.person=b.dataset.p;render()});
    app.append(sw);
  }
  visible=visible.filter(p=>p.name===st.person);
  const p=visible[0];
  const isMineOwn=!!(p.name===mine&&!p.location);
  if(window.Field&&Field.canUse()&&isMineOwn){
    Field.maybeRenderGearPrompt(app,p.units);
  }
  if((xferCanUse()||(window.Field&&Field.canUse()))&&isMineOwn){
    const ab=document.createElement('div');ab.className='me-actions xf-addbar';
    let btns='';
    if(xferCanUse())btns+='<button type="button" class="sec" id="xf_add">+ Add equipment to my list</button>';
    if(window.PWScan&&PWScan.canScan())btns+='<button type="button" id="scan_open">Take a picture</button>';
    if(window.Field&&Field.canUse()){
      btns+='<button type="button" class="sec" id="fl_add_own">+ Add my own item</button>';
      btns+='<button type="button" class="sec" id="fl_verify">Verify my gear</button>';
      if(Field.inspEnabled())btns+='<button type="button" class="sec" id="fl_insp">Daily truck inspection</button>';
    }
    ab.innerHTML=btns;
    app.append(ab);
    if(ab.querySelector('#xf_add'))ab.querySelector('#xf_add').onclick=()=>openAddToList();
    if(ab.querySelector('#scan_open'))ab.querySelector('#scan_open').onclick=()=>PWScan.openScan();
    if(ab.querySelector('#fl_add_own'))ab.querySelector('#fl_add_own').onclick=()=>Field.openOwnItemForm();
    if(ab.querySelector('#fl_verify'))ab.querySelector('#fl_verify').onclick=()=>Field.openGearCheck(p.units);
    if(ab.querySelector('#fl_insp'))ab.querySelector('#fl_insp').onclick=()=>Field.openInspection();
  }
  if(!p.units.length){
    app.insertAdjacentHTML('beforeend', `<p>No confirmed equipment is assigned to <b>${esc(p.name)}</b> right now.</p>`);
    if(window.Field)Field.renderOwnItemsSection(app,p.name,isMineOwn);
    xferAwaySection(p);
    return;
  }
  p.units=[...p.units].sort((a,b)=>(a._d.n??9e9)-(b._d.n??9e9));
  const n=p.units.length, missing=p.units.filter(e=>!e['Cert PDF']).length, recals=p.units.filter(needsRecal).length, unc=p.units.filter(awaitingConfirm).length;
  kpis([[n,'unit'+(n===1?'':'s'),false],[unc,'unconfirmed',!!unc],[missing,'cert not on file',!!missing],[recals,'needs recal',!!recals]]);
  if(Auth.isAdmin&&unc){
    app.insertAdjacentHTML('beforeend', `<p class="s"><span class="me-unc">Unconfirmed</span> ${unc} unit${unc===1?'':'s'} on this list still need a confirmation.</p>`);
  }
  const canAct=!!(myTechName()&&p.name===myTechName()&&!p.location);
  const canXfer=!!(xferCanUse()&&((!p.location&&p.name===mine)||(Auth.isAdmin&&p.name!=='Job Trailer')));
  const list=document.createElement('div');list.className='me-list';
  list.innerHTML=p.units.map((e,i)=>{
    const d=e._d, s=soonInfo(e), tag=tagHTML(tagOf(e).t)||tagDot(e);
    const pending=awaitingConfirm(e), notMine=markedNotMine(e);
    const typo=e['Cert note']?`<div class="me-cert-note">${esc(e['Cert note'])}</div>`:'';
    const dueCls=s?(s.n<=14?'over':'soon'):d.k;
    const atCal=atIntellirent(e)?`<div class="me-status">${esc(e.Status)}</div>`:'';
    const siteNote=siteConfirmed(e)?`<div class="me-site-note">Confirmed on site</div>`:notMine?`<div class="me-site-note">Marked as not mine</div>`:'';
    const cert=e['Cert PDF']
      ?(pending||notMine?`<div class="me-cert"><button type="button" class="sec sm me-open-cert" data-i="${i}">Open cal cert</button></div>`:`<div class="me-cert">Tap to open current cal cert</div>`)
      :`<div class="me-cert missing">Cert not on file</div>`;
    let actions='';
    if(canAct&&(pending||notMine)){
      actions=`<button type="button" class="sec me-confirm" data-i="${i}" data-act="confirmed">Confirm I have this</button>`
        +(notMine&&!pending?'':`<button type="button" class="sec me-confirm" data-i="${i}" data-act="not_mine">I don't have this</button>`);
    }
    if(canXfer)actions+=`<button type="button" class="sec me-xfer" data-i="${i}">Transfer</button>`;
    if(window.Field&&Field.canUse()&&String(e.Unit||'').trim())actions+=`<button type="button" class="fl-report-btn me-prob" data-i="${i}">Report a problem</button>`;
    if(actions)actions=`<div class="me-actions">${actions}</div>`;
    const xnote=xferNoteHTML(e);
    const rentTag=e._rental?`<span class="me-rent">Rental ${esc(e._order||'')}</span>`:'';
    const probBadge=window.Field?Field.problemBadge(e._rental?'rental':'owned',e.Unit,e.Serial,null):'';
    const cls=`me-card${needsRecal(e)?' needs-recal':''}${s?' soon-card '+s.k:''}${atIntellirent(e)?' at-cal':''}${pending||notMine?' unconfirmed':''}`;
    const inner=`<div class="me-top"><b>${esc(descOf(e)||e.Model||e.Unit||'')}</b> ${recalBadge(e)}${rentTag}${probBadge}${pending?`<span class="me-unc">Unconfirmed</span>`:''}</div>
      ${atCal}
      <div class="me-meta">${assetOf(e)?`<span class="me-asset">${esc(assetOf(e))}</span>`:''}${serialOf(e)?`<span>S/N ${esc(serialOf(e))}</span>`:''}
        <span>Cal ${e['Cal date']?esc(fD(e['Cal date'])):'\u2014'}</span>
        <span>Due ${noCal(e)?'\u2014':(e['Due date']?`<span class="due ${dueCls}">${esc(fD(e['Due date']))}</span>`:'\u2014')}</span>
        ${s?soonHTML(s):''} ${tag}</div>${cert}${typo}${siteNote}${xnote}${actions}${window.PWScan?PWScan.scanPhotoButtons(e._rental?'rental':'owned',e.Unit,e.Serial,null):''}`;
    if(pending||notMine||canXfer||actions) return `<div class="${cls}" data-cert-click="${(pending||notMine)&&!canXfer?'':'1'}" data-i="${i}">${inner}</div>`;
    return `<button type="button" class="${cls}" data-i="${i}">${inner}</button>`;
  }).join('');
  const openCert=async(e)=>{
    if(!e['Cert PDF']){toast('Cert not on file');return}
    if(!Auth.live||!Auth.certUrl){toast('Open the live site while signed in to view certs.');return}
    try{
      const u=await Auth.certUrl(e['Cert PDF']);
      window.open(u,'_blank','noopener');
    }catch(err){toast(err.message||'Could not open cert')}
  };
  list.querySelectorAll('button.me-card').forEach(btn=>btn.onclick=()=>openCert(p.units[+btn.dataset.i]));
  list.querySelectorAll('div.me-card').forEach(card=>{card.onclick=ev=>{if(ev.target.closest('button'))return;if(canXfer||card.dataset.certClick==='1')openCert(p.units[+card.dataset.i])}});
  list.querySelectorAll('.me-xfer').forEach(btn=>btn.onclick=ev=>{ev.preventDefault();ev.stopPropagation();openTransferOut(p.units[+btn.dataset.i],p.name)});
  list.querySelectorAll('.me-prob').forEach(btn=>btn.onclick=ev=>{ev.preventDefault();ev.stopPropagation();const u=p.units[+btn.dataset.i];const info=unitProblemInfo(u);if(info)Field.openProblemForm(info)});
  list.querySelectorAll('.me-open-cert').forEach(btn=>btn.onclick=ev=>{ev.preventDefault();ev.stopPropagation();openCert(p.units[+btn.dataset.i])});
  list.querySelectorAll('.me-confirm').forEach(btn=>btn.onclick=async ev=>{
    ev.preventDefault();ev.stopPropagation();
    const e=p.units[+btn.dataset.i];
    try{
      await Auth.addConfirmation({unit:e.Unit,serial:e.Serial||'',tech_name:myTechName(),status:btn.dataset.act});
      await refreshConfirmations();
      render();
    }catch(err){toast(err.message||'Could not save confirmation')}
  });
  app.append(list);
  if(window.Field)Field.renderOwnItemsSection(app,p.name,isMineOwn);
  xferAwaySection(p);

 },
 equipment(){head('Equipment');
  const E=D.equipment.map(e=>({...e,_d:dueInfo(e)}));const c=f=>E.filter(f).length;
  kpis([[E.length,'units'],[c(e=>e.Status==='MISSING'&&!siteConfirmed(e)),'missing',1],[c(e=>awaitingConfirm(e)),'unconfirmed',1],[c(e=>e._d.k==='over'||e._d.k==='recal'),'cal overdue',1],[c(e=>e._d.k==='soon'),'due within 30 days'],[c(needsRecal),'needs recal',c(needsRecal)]]);
  dataExportBar(exportEquipmentCsv);
  const dl=e=>({over:'Overdue',soon:'Due soon',ok:'OK',nodate:'No date',nocal:'No cal required',recal:'Needs recal'})[e._d.k];
  app.append(quickDue('equipment',E));app.append(legend(E.map(e=>e.Holder)));
  app.append(listView('equipment',E,{problem:unitProblemInfo,what:'description, asset, serial, holder',open:openUnit,rowClass:e=>(e.Status==='MISSING'?'r-miss ':'')+(needsRecal(e)?'r-recal ':'')+'tag-'+(TAGC[tagOf(e).t]||''),
   cols:[{k:'Description',label:'Equipment',html:e=>`<b>${esc(descOf(e))}</b>`},{k:'Asset',s:e=>assetOf(e),v:e=>assetOf(e),html:e=>assetOf(e)?esc(assetOf(e)):'—'},{k:'Serial',s:e=>serialOf(e),v:e=>serialOf(e),html:e=>serialOf(e)?esc(serialOf(e)):'—'},{k:'Holder',html:e=>who(e.Holder)},{k:'tag',label:'Tag color',s:e=>tagOf(e).t,v:e=>TAGN[tagOf(e).t]||'None',html:tagDot},{k:'Due date',label:'Cal due',s:e=>e['Due date'],v:e=>e['Due date'],html:e=>e['Due date']?`<span class="due ${e._d.k}">${fD(e['Due date'])}</span>`:''},leftCol,
    {k:'Status',html:e=>pill(statusLabel(e),statusTone(e))}],
   filters:[{k:'Status'},{k:'Holder',v:e=>placeLabel(e.Holder)},{k:'due',label:'Cal due',v:dl},{k:'tag',label:'Tag color',v:e=>TAGN[tagOf(e).t]||'None'}],more:[{k:'Cal tag'},{k:'Model'},{k:'dw',label:'Due window',v:e=>e._d.k==='soon'?'Due in 30 days':dueWin(e._d)}]}));
 },
 tech(){head('Tech Assignments');
  const EU={};D.equipment.forEach(e=>{if(e.Unit&&!EU[e.Unit])EU[e.Unit]=e});
  const T=D.tech.map(r=>{const e=EU[r.Unit]||D.equipment.find(x=>x.Unit===r.Unit||(r.Unit&&x.Serial&&x.Serial===r.Unit));return {...r,...(e?{Description:e.Description,Asset:e.Asset||assetOf(e),Serial:e.Serial||r.Serial,Model:e.Model}:{}) ,_eq:e,_tg:e?tagOf(e).t:r['Cal tag'],'Cal due':e?e['Due date']:'',_d:dueInfo(e||{})}});
  app.append(quickDue('tech',T));app.append(legend(T.map(r=>r.Technician)));
  app.append(listView('tech',T,{problem:mappedProblemInfo,what:'tech, description, asset, serial',open:r=>openRow(r.Technician+' · '+(descOf(r)||r.Unit||''),r,mappedProblemInfo(r)),
   cols:[{k:'Technician',label:'Tech',html:r=>`<b>${who(r.Technician)}</b>`},{k:'Description',label:'Equipment',html:r=>`<b>${esc(descOf(r)||String(r['Item / note']||'').replace(/\s*\[(JAN|MAY|SEP)\]\s*$/,''))}</b>`},{k:'Asset',s:r=>assetOf(r),v:r=>assetOf(r),html:r=>assetOf(r)?esc(assetOf(r)):'—'},{k:'Serial',s:r=>serialOf(r),v:r=>serialOf(r),html:r=>serialOf(r)?esc(serialOf(r)):'—'},{k:'tag',label:'Tag color',s:r=>r._tg,v:r=>TAGN[r._tg]||'None',html:r=>tagDot({'Cal tag':r._tg})},
    {k:'Cal due',s:r=>r['Cal due'],v:r=>r['Cal due'],html:r=>r['Cal due']?`<span class="due ${r._d.k}">${fD(r['Cal due'])}</span>`:''},leftCol,
    {k:'cert',label:'Cal cert',s:r=>rowCalCert(r)?1:0,v:r=>rowCalCert(r)?'Yes':'No',html:r=>calCertBtn(rowCalCert(r),true)||'<span class="s">none</span>'}],
   filters:[{k:'Technician',label:'Tech'},{k:'Category'},{k:'tag',label:'Tag color',v:r=>TAGN[r._tg]||'None'}],more:[{k:'Cal tag'},{k:'dw',label:'Due window',v:r=>r._d.k==='soon'?'Due in 30 days':dueWin(r._d)}]}));
  const cols=rows=>{const ks=[];rows.forEach(r=>Object.keys(r).forEach(k=>{if(!ks.includes(k)&&!HIDE.test(k))ks.push(k)}));return ks};
  if(D.tech_replies.length){const k=cols(D.tech_replies);app.append(fold('Tech replies ('+D.tech_replies.length+')',listView('replies',D.tech_replies,{what:'replies',open:r=>openRow(r[k[0]],r),cols:k.slice(0,3).map(x=>({k:x}))})))}
  if(D.roster.length)app.append(fold('Employee roster',listView('roster',D.roster,{what:'employees',cols:[{k:'Employee'}]})));
 },
 certsneeded(){head('Certs Needed');
  dataExportBar(exportCertsNeededCsv);
  app.append(listView('cn',D.certs_needed,{problem:mappedProblemInfo,what:'description, asset, serial',open:r=>openRow((descOf(r)||r['Unit ID']||'')+' · '+(idLine(r)||''),r,mappedProblemInfo(r)),
   rowClass:r=>/EXPIRED/i.test(r.Category)?'r-miss':/DONE/i.test(r.Category)?'r-ok':'',
   cols:[{k:'Description',label:'Equipment',html:r=>`<b>${esc(descOf(r)||r['Make / Model']||'')}</b>`},{k:'Asset',s:r=>assetOf(r),v:r=>assetOf(r),html:r=>assetOf(r)?esc(assetOf(r)):(r['Unit ID']||'—')},{k:'Serial',s:r=>serialOf(r),v:r=>serialOf(r),html:r=>serialOf(r)?esc(serialOf(r)):'—'},{k:'Category',label:'Status',v:r=>String(r.Category||'').replace(/^\d+\.\s*/,'')}],
   filters:[{k:'Category',label:'Status',v:r=>String(r.Category||'').replace(/^\d+\.\s*/,'')},{k:'Who has it'}]}));
 },
 orders(){head('Intellirent Orders');
  const O=Object.values(OI);
  app.append(listView('orders',O,{what:'order #, person, place, item',open:x=>openOrder(x.no),sort:'Date',dir:-1,rowClass:x=>x.status==='On rent'?'r-on':'',
   cols:[{k:'no',label:'Order',html:x=>oLink(x.no)},{k:'date',label:'Date',v:x=>x.date},{k:'who',label:'Who',html:x=>who(x.who)},{k:'where',label:'Where'},
    {k:'total',label:'Total',v:x=>x.total,html:x=>x.total!=null?usd(x.total)+(x.estimate?' <small class="est">est.</small>':''):''},{k:'status',label:'Status'}],
   filters:[{k:'type',label:'Type'},{k:'who',label:'Who'},{k:'status',label:'Status'}],more:[{k:'year',label:'Year',v:x=>String(x.date).slice(0,4)}]}));
 },
 orderlist(){head('Order List & Board');
  app.append(listView('board',D.board,{title:'Intellirent order board (cal tracker)',what:'board',open:r=>openOrder(r['Order No']),
   cols:[{k:'Order No',label:'Order',html:r=>oLink(r['Order No'])},{k:'Order Date',label:'Date'},{k:'Ordered By',label:'Who',html:r=>who(r['Ordered By'])},{k:'Board',label:'Status'}],filters:[{k:'Board',label:'Status'},{k:'Ordered By',label:'Who'}]}));
  app.append(listView('ol',D.order_list,{title:'PowerWave Order List',what:'order list',open:r=>OI[r['Order Number']]?openOrder(r['Order Number']):openRow(r['Order Number'],r),sort:'Date',dir:-1,
   cols:[{k:'Order Number',label:'Order',html:r=>oLink(r['Order Number'])},{k:'Order Date',label:'Date'},{k:'Ordered By',label:'Who',html:r=>who(r['Ordered By'])},{k:'Shipping Address',label:'Where'},{k:'Order Status',label:'Status'}],
   filters:[{k:'Order Status',label:'Status'},{k:'Ordered By',label:'Who'}]}));
 },
 search(){head('Search results');const q=document.getElementById('gq').value.trim();
  const box=document.createElement('div');box.innerHTML=`<p class="s" id="gsfrom">Results for the search box at the top of the page.</p><div id="gres"></div>`;app.append(box);gsearch(q);
 },


 jobs(){head('Jobs');
  const JB=D.job_board||{};const all=JB.jobs||[];
  if(!all.length){app.insertAdjacentHTML('beforeend','<p class="warn">No job board published yet. Rebuild site data.</p>');return}
  const c=JB.counts||{};
  const top=document.createElement('div');top.className='kpis';
  top.innerHTML=[['jobs',c.jobs||0],['active (on rent)',c.active_jobs||0],['rental orders',c.orders||0],['unassigned orders',c.unassigned_orders||0]]
   .map(([l,v])=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');
  app.append(top);
  app.insertAdjacentHTML('beforeend',`<p class="s">Unmatched rentals show under Unassigned.</p>`);
  const yr=state.jobsYear||'all';
  const years=[...new Set(all.flatMap(j=>j.Years||[]))].sort((a,b)=>b-a);
  const filt=document.createElement('div');filt.className='qf';
  filt.innerHTML=[['all','All years'],...years.map(y=>[String(y),String(y)])].map(([v,l])=>`<button class="${yr===v?'on':''}" data-y="${v}">${l}</button>`).join('');
  filt.querySelectorAll('button').forEach(b=>b.onclick=()=>{state.jobsYear=b.dataset.y;render()});
  app.append(filt);
  let jobs=all;
  if(yr!=='all')jobs=all.map(j=>{
   const ol=(j.Orders||[]).filter(o=>String(o.Year)===String(yr));
   if(!ol.length)return null;
   const models=sortedUnique(ol.flatMap(o=>(o.Items||[]).map(i=>i.Model).filter(Boolean)));
   const whoL=sortedUnique(ol.flatMap(o=>o['Ordered by list']||[]));
   const ships=sortedUnique(ol.flatMap(o=>o['Ship to list']||[]));
   const dates=ol.map(o=>o.Date).filter(Boolean).sort();
   const on=ol.reduce((s,o)=>s+(o['On rent']||0),0);
   return {...j,Orders:ol,Rentals:ol.length,Models:models.length,'Model list':models,
    From:dates[0]||'',To:dates[dates.length-1]||'',
    'Ordered by':whoL,'Ordered by summary':whoL.slice(0,8).join(', ')+(whoL.length>8?'…':''),
    'Ship to':ships,'Ship to summary':ships.slice(0,3).join('; ')+(ships.length>3?'…':''),
    'On rent':on,Active:on>0,Years:[+yr],Sources:sortedUnique(ol.map(o=>o.Source))};
  }).filter(Boolean);
  const rows=jobs.map(j=>({...j,
   _active:j.Active?'Active (on rent)':'Inactive',
   _range:(j.From&&j.To)?(j.From===j.To?j.From:j.From+' → '+j.To):(j.From||j.To||''),
   _who:j['Ordered by summary']||'',
   _ship:j['Ship to summary']||''
  }));
  app.append(listView('jobs',rows,{title:'Jobs',what:'job, job number, who, ship-to, model, order',sort:'On rent',dir:-1,
   open:r=>openJob(r),
   rowClass:r=>r.Job==='Unassigned'?'':(r.Active?'r-on':''),
   pre:r=>{const ua=r.filter(x=>x.Job==='Unassigned');return r.filter(x=>x.Job!=='Unassigned').concat(ua)},
   cols:[
    {k:'Job',html:r=>r.Job==='Unassigned'?`<span class="pill amber">Unassigned</span>`:`<b>${esc(r.Job)}</b>${r['Job number']?` <span class="stamp">${esc(r['Job number'])}</span>`:''}`},
    {k:'Rentals'},
    {k:'Models',html:r=>`<span title="${esc((r['Model list']||[]).join(', '))}">${r.Models}</span>`},
    {k:'_range',label:'Dates'},
    {k:'_who',label:'Who ordered',html:r=>who(r._who)},
    {k:'_ship',label:'Ship to'},
    {k:'On rent',label:'On rent',html:r=>r['On rent']?`<b>${r['On rent']}</b>`:'0'}
   ],
   filters:[{k:'_active',label:'Status'}]
  }));
 },
 hr(){hrView()},
 spend(){head('Rental Spend');if(!Auth.isAdmin){app.insertAdjacentHTML('beforeend','<p>Admins only.</p>');return}
  const box=document.createElement('div');box.id='spendbox';box.innerHTML='<p class="s">Loading admin spend…</p>';app.append(box);
  (async()=>{
   let S=null;try{S=await Auth.adminSpend()}catch(e){box.innerHTML=`<p class="warn">Could not load spend: ${esc(e.message)}</p>`;return}
   if(!S){box.innerHTML='<p class="warn">No admin spend published yet (rebuild + publish admin_spend).</p>';return}
   const yr=state.spendYear||'all';
   const pick=(row)=>{if(yr==='all'||!row.years)return row;const y=row.years[yr];if(!y)return {...row,Rentals:0,'Rental days':0,Spend:0,'Avg monthly spend':0,'Peak units':0,Lines:0,'No invoice':0,'Zero invoice':0};
    return {...row,Rentals:y.Rentals,'Rental days':y['Rental days'],Spend:y.Spend,'Avg monthly spend':y['Avg monthly spend']||0,'Peak units':y['Peak units']||0,Lines:y.Lines,'No invoice':y['No invoice']||0,'Zero invoice':y['Zero invoice']||0}};
   const years=S.years||[];const all=S.all_time||{};
   box.innerHTML='';
   const top=document.createElement('div');top.className='kpis';
   top.innerHTML=[['known rental spend (all time)',usd2(all.spend)],['rental orders (OR/OE)',all.rentals],['rental days',all.rental_days.toLocaleString()],['avg / month (lifetime)',usd2(all.avg_monthly_spend)]]
     .map(([l,v])=>`<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');
   box.append(top);
   const yc=document.createElement('div');yc.className='kpis';
   yc.innerHTML=years.map(y=>`<div class="kpi"><b>${usd2(y.spend)}</b><span>${y.year}${y.year===new Date().getFullYear()?' YTD':''} · ${y.rentals} rentals · ${y.rental_days.toLocaleString()} days<br>avg ${usd2(y.avg_monthly_spend)}/mo</span></div>`).join('');
   box.append(yc);
   // Year filter
   const filt=document.createElement('div');filt.className='qf';
   filt.innerHTML=[['all','All time'],...years.map(y=>[String(y.year),String(y.year)+(y.year===new Date().getFullYear()?' YTD':'')])].map(([v,l])=>`<button class="${yr===v?'on':''}" data-y="${v}">${l}</button>`).join('');
   filt.querySelectorAll('button').forEach(b=>b.onclick=()=>{state.spendYear=b.dataset.y;render()});
   box.append(filt);
   const models=(S.by_model||[]).map(pick).filter(r=>r.Lines||r.Rentals||r.Spend).sort((a,b)=>b.Spend-a.Spend);
   box.append(listView('spend_models',models,{title:'Spend by model',what:'model',sort:'Spend',dir:-1,
    cols:[{k:'Model',html:r=>`<b>${esc(r.Model)}</b>`},{k:'Rentals'},{k:'Rental days',label:'Days'},{k:'Spend',v:r=>r.Spend,html:r=>`<b>${usd2(r.Spend)}</b>`},
     {k:'Avg monthly spend',label:'Avg / mo',v:r=>r['Avg monthly spend'],html:r=>usd2(r['Avg monthly spend'])},{k:'Peak units',label:'Most out at once'}]}));
   const people=(S.by_person||[]).map(pick).filter(r=>r.Lines||r.Rentals||r.Spend).sort((a,b)=>b.Spend-a.Spend);
   box.append(listView('spend_people',people,{title:'Spend by person',what:'person',sort:'Spend',dir:-1,
    cols:[{k:'Key',label:'Person',html:r=>who(r.Key)},{k:'Rentals'},{k:'Rental days',label:'Days'},{k:'Spend',v:r=>r.Spend,html:r=>`<b>${usd2(r.Spend)}</b>`},{k:'Lines'}]}));
   // Jobs view (resolved job names; Unassigned last)
   const pickJob=row=>{if(yr==='all'||!row.years)return row;const y=row.years[yr];if(!y)return {...row,Rentals:0,'Rental days':0,Spend:0,'Items rented':0,'Ordered by summary':'',Lines:0};
    return {...row,Rentals:y.Rentals,'Rental days':y['Rental days'],Spend:y.Spend,'Items rented':y['Items rented']||0,'Ordered by summary':y['Ordered by summary']||'',Lines:y.Lines}};
   const jobs=(S.jobs||[]).map(pickJob).filter(r=>r.Lines||r.Rentals||r.Spend);
   const cov=S.job_coverage||{};
   const covEl=document.createElement('p');covEl.className='s';
   covEl.innerHTML=`Job assignment: <b>${usd2(cov.assigned_spend)}</b> of <b>${usd2(cov.total_spend)}</b> (`+
    `${cov.assigned_pct||0}%) linked to a job`+
    (cov.inferred_spend!=null?` · <b>${usd2(cov.inferred_spend)}</b> of that was inferred (order copy / ship-to / Desktop)`:'')+
    `. Unmatched stay <b>Unassigned</b> — never guessed.`+
    (cov.job_meta&&cov.job_meta.desktop_status==='offline'?' <span class="pill amber">Desktop offline</span>':'');
   box.append(covEl);
   box.append(listView('spend_jobs',jobs,{title:'Spend by job',what:'job',sort:'Spend',dir:-1,
    open:r=>{const jb=(D.job_board&&D.job_board.jobs||[]).find(x=>x.Job===r.Job);openJob(jb||{Job:r.Job,Orders:[],'Powerwave equipment':[]})},
    cols:[{k:'Job',html:r=>r.Job==='Unassigned'?`<span class="pill amber">Unassigned</span>`:`<b>${esc(r.Job)}</b>`},
     {k:'Rentals'},{k:'Rental days',label:'Days'},{k:'Spend',v:r=>r.Spend,html:r=>`<b>${usd2(r.Spend)}</b>`},
     {k:'Items rented',label:'Items'},{k:'Ordered by summary',label:'Who ordered'}],
    filters:[{k:'Job'}]}));
   // Order-level table with job filter
   let orders=(S.orders||[]).slice();
   if(yr!=='all')orders=orders.filter(o=>String(o.Year)===String(yr));
   box.append(listView('spend_orders',orders,{title:'Orders (who + job)',what:'order',sort:'Date',dir:-1,
    open:r=>typeof openOrder==='function'?openOrder(r.Order):null,
    cols:[{k:'Order',html:r=>oLink(r.Order)},{k:'Date'},{k:'Ordered by',html:r=>who(r['Ordered by'])},
     {k:'Job',html:r=>r.Job==='Unassigned'?`<span class="pill amber">Unassigned</span>`:esc(r.Job)},
     {k:'Source',html:r=>pill(r.Source,r.Source==='Intellirent'?'green':(r.Source||'').startsWith('inferred')?'amber':'')},
     {k:'Ship to'},{k:'Items'},{k:'Spend',v:r=>r.Spend,html:r=>`<b>${usd2(r.Spend)}</b>`}],
    filters:[{k:'Job'},{k:'Ordered by'},{k:'Source'}]}));
   if(S.on_rent_rates&&(S.on_rent_rates.rows||[]).length){const ORR=S.on_rent_rates.rows;
    const t=document.createElement('div');t.className='tw';
    t.innerHTML=`<table><thead><tr><th>Order</th><th>Asset</th><th>Item</th><th>List daily</th><th>List monthly</th><th>Net</th><th>Rate basis</th></tr></thead><tbody>${ORR.map(q=>`<tr><td>${oLink(q.Order)}</td><td>${esc(q.Barcode||'')}</td><td>${esc(q.Item||'')}</td><td>${q['List daily']!=null?usd2(q['List daily']):'?'}</td><td>${q['List monthly']!=null?usd2(q['List monthly']):'?'}</td><td>${q['Net daily']!=null?usd2(q['Net daily'])+'/day':'<span class="unk">net unknown</span>'}</td><td>${esc(q['Rate kind']==='list'?'List rate from portal Assets On Rent export; discount not confirmed':q['Price basis']||'')}</td></tr>`).join('')}</tbody></table><p class="s">List rates come from the newest Intellirent Assets On Rent export${S.on_rent_rates.source?' ('+esc(S.on_rent_rates.source)+')':''}. Where the discount is not confirmed, the net rate stays unknown.</p>`;
    box.append(fold('On rent now: rates (admin only)',t))}
   if(S.service){const sv=S.service;box.append(fold('Service / calibration (excluded from rental spend)',Object.assign(document.createElement('p'),{className:'s',
    innerHTML:`${sv.orders||0} service orders · ${sv.lines||0} lines · invoiced ${usd2(sv.spend||0)}. ${esc(sv.note||'')}`})))}
   const cc=S.cross_check||{};
   box.append(fold('Source & cross-check',Object.assign(document.createElement('p'),{className:'s',innerHTML:
    `Source: Intellirent rental history (OR/OE only). Built ${esc(S.built||'')}. Known spend <b>${usd2(cc.history_known_spend)}</b> across <b>${cc.history_orders}</b> orders.`+
    (cc.explanation?`<br>${esc(cc.explanation)}`:'')+
    `<br>Sales (OS) and service/cal (SR/SRV) are excluded. Blank and $0 invoice lines add nothing to spend (never estimated).`+
    `<br>Jobs: Intellirent job field first; else ORDER COPIES Job # / Dropbox JOBS folder order PDFs; else ship-to only when that address already maps uniquely (≥2 orders); Desktop JOB FOLDERS when the PC is online. Otherwise Unassigned.`})));
   Combo.scan();
  })();
 },

 admin(){head('Admin');if(!Auth.isAdmin){app.insertAdjacentHTML('beforeend','<p>Admins only.</p>');return}
  const SUB=[['users','Users'],['colors','Employee colors'],['data','Data status'],['pdfs','Order PDFs'],['transfers','Equipment transfers'],...(Auth.canIntakeAdmin?[['intake','File intake']]:[])];const cur=SUB.some(x=>x[0]===state.adminSub)?state.adminSub:'users';
  const b=document.createElement('div');b.className='qf adm';b.innerHTML=SUB.map(([k,l])=>`<button class="${k===cur?'on':''}" data-s="${k}">${l}</button>`).join('');
  b.querySelectorAll('button').forEach(x=>x.onclick=()=>{state.adminSub=x.dataset.s;render()});app.append(b);
  if(!Auth.live&&cur!=='data')app.insertAdjacentHTML('beforeend','<p class="warn">Offline / local copy: this admin feature needs the live site (Supabase backend). Shown read-only.</p>');
  const box=document.createElement('div');box.className='admbox';app.append(box);A[cur](box)},
 account(){head('Account');app.insertAdjacentHTML('beforeend',`<p>Signed in as <b>${esc(Auth.email)}</b> · role <b>${esc(roleLabel(Auth.role))}</b></p><div class="row">${pwField('mypw','New password (10+)')}<button class="sec" id="cpw">Change my password</button><button class="sec" id="sout">Sign out</button></div>`);
  bindPw(app);document.getElementById('sout').onclick=Auth.signOut;document.getElementById('cpw').onclick=async()=>{try{await Auth.changePw(document.getElementById('mypw').value);toast('Password changed')}catch(e){toast(e.message)}}}
};
const pwField=(id,ph)=>`<span class="pwf"><input id="${id}" type="password" placeholder="${ph}" minlength="10" autocomplete="new-password"><button type="button" class="sec sm pwt" data-for="${id}" aria-label="Show password">Show</button></span>`;
function bindPw(root){root.querySelectorAll('.pwt').forEach(b=>b.onclick=()=>{const i=document.getElementById(b.dataset.for);const show=i.type==='password';i.type=show?'text':'password';b.textContent=show?'Hide':'Show'})}
async function act(action,body,ok){if(body.password!==undefined&&body.password.length<10)return toast('Password must be 10+ characters');
 if(!Auth.live)return toast('Needs the live site');try{await Auth.admin(action,body);toast(ok);render()}catch(e){toast('Failed: '+e.message)}}
/* ---------- File intake (intake.js) ---------- */
function intakeKnown(hrRows){const pk=s=>String(s||'').toUpperCase().replace(/[^A-Z]/g,'');const people=new Set(),aliases={};
 [...PC_SEED,...(PC_ROWS||[])].forEach(r=>{if(!r||!r.name)return;people.add(r.name);(r.aliases||[]).forEach(a=>{if(a)aliases[pk(a)]=r.name})});
 (hrRows||[]).forEach(r=>r.person_name&&people.add(r.person_name));
 const jobs=new Set([...((D.job_board&&D.job_board.jobs)||[]).map(j=>j.Job),...(hrRows||[]).map(r=>r.job_name),...(D.rentals||[]).map(r=>r.Job)].filter(j=>j&&j!=='Unassigned'));
 return {people:[...people].sort(),jobs:[...jobs].sort(),aliases}}
async function intakeRefresh(){try{D=await Auth.start();await Intake.overlay(D);await loadAdminMoney();XFER_BASE=null;applyTransfers();await loadPdfIndex();prep()}catch(e){toast('Reload failed: '+e.message)}render()}
/* ---------- Admin sub-views ---------- */
const COLORDEF=n=>{const k=pKey(n);let h=0;for(const c of k)h=(h*31+c.charCodeAt(0))>>>0;return PERSON_COLORS[k]||PAL[h%PAL.length]};
function peopleSeen(){const c={};const add=n=>{if(blank(n))return;const k=pKey(n);if(NOPERSON.test(k)||/^(OFFICE|LEASE|DAMAGED)/.test(k))return;c[n]=(c[n]||0)+1};
 (D.equipment||[]).forEach(e=>add(e.Holder));(D.tech||[]).forEach(r=>add(r.Technician));(D.roster||[]).forEach(r=>add(r.Employee));
 R.forEach(r=>{add(r['Placed by']);add(r['Who (ordered by)'])});(D.orders||[]).forEach(o=>add(o['Ordered by']));(D.board||[]).forEach(r=>add(r['Ordered By']));(D.order_list||[]).forEach(r=>add(r['Ordered By']));return c}
const A={
 async intake(box){if(!Auth.canIntakeAdmin){box.innerHTML='<p>File intake is off for your account.</p>';return}
  let hr=[];try{hr=await Auth.hrList()}catch(e){}
  box.innerHTML=`<h2>File intake</h2><p class="s">Drop calibration certs, Intellirent or service order PDFs, and hours sheets. Each file is read in your browser and shown below. Nothing changes until you press Confirm. Confirmed changes are kept through the daily refresh.</p>`;
  Intake.mount(box,{mode:'admin',D:()=>D,known:()=>intakeKnown(hr),hrRows:hr,pdfx:PDFX||{},onDone:intakeRefresh})},
 async users(box){
  box.innerHTML=`<h2>Add user</h2><div class="bar"><input id="nu_e" type="email" placeholder="Email" autocomplete="off"><input id="nu_n" placeholder="Name (optional)">
   ${pwField('nu_p','Password (10+ chars)')}<label class="fl"><span>Role</span><select id="nu_r" data-plain>${ROLES.map(r=>`<option value="${r}">${roleLabel(r)}</option>`).join('')}</select></label><button id="nu_go">Add user</button></div>
   <p class="s">Roles: <b>Admin</b> = all data, Rental Spend, Admin tab, order PDFs and certs. <b>Tech</b> = My Equipment (their gear) and Jobs. <b>Software Access</b> = all equipment, certs, tech assignments, Jobs and equipment search. <b>Pending</b> = no access (use to revoke). Admin-added users are pre-confirmed and sign in with the password you set. Disabled users cannot sign in.</p><h2>Users</h2><div id="ul">Loading…</div>`;
  bindPw(box);
  box.querySelector('#nu_go').onclick=()=>act('create',{email:box.querySelector('#nu_e').value.trim(),name:box.querySelector('#nu_n').value.trim(),password:box.querySelector('#nu_p').value,role:box.querySelector('#nu_r').value},'User added');
  if(!Auth.live){box.querySelector('#ul').textContent='(no backend - open the live site)';box.querySelectorAll('input,button,select').forEach(e=>e.disabled=true);return}
  try{const {users}=await Auth.admin('list');const me=Auth.email;const HRM=await Auth.hrProfiles();const INM=await Auth.intake.access().catch(()=>({}));
   box.querySelector('#ul').innerHTML=`<div class="tw"><table class="utab"><thead><tr><th>Name / email</th><th>Role</th><th>HR access</th><th>File intake</th><th>Last sign-in</th><th>Password</th><th></th></tr></thead><tbody>${users.map(p=>{const dis=p.banned_until&&new Date(p.banned_until)>new Date();const self=p.email===me;
    return `<tr class="ucard" data-uid="${p.id}" data-em="${esc(p.email)}"><td data-l="User"><b>${esc(p.name||'—')}</b> ${p.role==='pending'?'<span class="pill amber">NEEDS APPROVAL</span>':''}${dis?'<span class="pill red">DISABLED</span>':''}${self?'<span class="pill green">you</span>':''}<div class="s">${esc(p.email)}</div></td>
     <td data-l="Role"><select data-plain class="u_role" ${self?'disabled title="You cannot change your own role"':''}>${ROLES.map(r=>`<option value="${r}" ${r===p.role?'selected':''}>${roleLabel(r)}</option>`).join('')}</select></td>
     <td data-l="HR access">${p.role==='admin'?'<span class="s">Always (admin)</span>':`<label><input type="checkbox" class="u_hr" ${HRM[p.id]?'checked':''} ${p.role==='pending'?'disabled':''}> HR tab</label>`}</td>
     <td data-l="File intake">${p.role==='admin'?`<label><input type="checkbox" class="u_in" ${INM[p.id]?'checked':''} ${Auth.canIntakeAdmin?'':'disabled title="Only intake admins can change this"'}> Admin intake</label>`:(HRM[p.id]?'<span class="s">Hours only (HR)</span>':'<span class="s">No</span>')}</td>
     <td data-l="Last sign-in" class="s">${p.last_sign_in_at?fmtT(p.last_sign_in_at):'never'}</td>
     <td data-l="Password"><span class="row">${pwField('pw_'+p.id,'New password (10+)')}<button class="sec sm u_pw">Set</button></span></td>
     <td>${self?'':`<span class="row"><button class="sec sm u_dis">${dis?'Enable':'Disable'}</button><button class="sec sm danger u_del">Delete</button></span>`}</td></tr>`}).join('')}</tbody></table></div>`;
   bindPw(box);
   box.querySelectorAll('.ucard').forEach(c=>{const id=c.dataset.uid,em=c.dataset.em;
    c.querySelector('.u_role').onchange=e=>{if(confirm(`Change ${em} to ${e.target.value}?`))act('set_role',{user_id:id,role:e.target.value},'Role updated');else render()};
    c.querySelector('.u_pw').onclick=()=>act('set_password',{user_id:id,password:c.querySelector('#pw_'+CSS.escape(id)).value},'Password set for '+em);
    const inc=c.querySelector('.u_in');if(inc)inc.onchange=async e=>{try{await Auth.intake.setAccess(id,e.target.checked);toast('File intake '+(e.target.checked?'granted to ':'removed from ')+em)}catch(x){toast('Failed: '+x.message);e.target.checked=!e.target.checked}};const hrc=c.querySelector('.u_hr');if(hrc)hrc.onchange=async e=>{try{await Auth.setHrAccess(id,e.target.checked);toast('HR access '+(e.target.checked?'granted to ':'removed from ')+em)}catch(x){toast('Failed: '+x.message);e.target.checked=!e.target.checked}};
    const d=c.querySelector('.u_dis');if(d)d.onclick=()=>{if(confirm(`${d.textContent} ${em}?`))act(d.textContent==='Disable'?'disable':'enable',{user_id:id},'Done')};
    const r=c.querySelector('.u_del');if(r)r.onclick=()=>{if(confirm(`Delete ${em} permanently? This cannot be undone.`))act('delete',{user_id:id},'User deleted')}})}
  catch(e){box.querySelector('#ul').textContent='Failed: '+e.message}},
 colors(box){const seen=peopleSeen();const rows=[...PC_ROWS.map(r=>({...r}))];const known=new Set();rows.forEach(r=>{known.add(pKey(r.name));(r.aliases||[]).forEach(a=>known.add(pKey(a)))});
  const unmapped=Object.keys(seen).filter(n=>!known.has(pKey(n))).sort();
  const cnt=r=>[r.name,...(r.aliases||[])].reduce((a,n)=>a+Object.entries(seen).filter(([k])=>pKey(k)===pKey(n)).reduce((x,[,v])=>x+v,0),0);
  box.innerHTML=`<p class="s">One row per person. Aliases (comma-separated) map other spellings - e.g. ALLISTER, Allister Moreno - to the same person and color. Saved to Supabase (everyone sees it on next load). Blank color = automatic default.</p>
   <div class="tw"><table class="ctab"><thead><tr><th>Person</th><th>Color</th><th>Aliases</th><th>Rows</th><th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr data-i="${i}"><td data-l="Person"><span class="who" style="--pc:${r.color||COLORDEF(r.name)}">${esc(r.name)}</span></td>
    <td data-l="Color"><input type="color" class="c_col" value="${r.color||COLORDEF(r.name)}"> <button class="sec sm c_def" ${r.color?'':'disabled'}>Default</button></td>
    <td data-l="Aliases"><input class="c_al" value="${esc((r.aliases||[]).join(', '))}" placeholder="e.g. FIRST, Other Spelling"></td><td data-l="Rows" class="s">${cnt(r)}</td>
    <td><span class="row"><button class="sm c_save">Save</button><button class="sec sm danger c_del">Remove</button></span></td></tr>`).join('')}</tbody></table></div>
   <h3>Add person / alias</h3><div class="bar"><input id="np_n" placeholder="Person (canonical name)"><input type="color" id="np_c" value="#3949ab"><input id="np_a" placeholder="Aliases, comma-separated"><button id="np_go">Add</button></div>
   ${unmapped.length?`<h3>Names in the data not mapped yet (${unmapped.length})</h3><p class="s">Tap to add as a person, or copy into another person's aliases.</p><div class="legend">${unmapped.map(n=>`<button class="sec sm um" data-n="${esc(n)}">${esc(n)} <small>${seen[n]}</small></button>`).join(' ')}</div>`:''}`;
  const live=Auth.live;if(!live)box.querySelectorAll('input,button').forEach(e=>e.disabled=true);
  const save=async(row,msg)=>{try{await Auth.saveColor(row);setPersonColors(await Auth.colors());toast(msg||'Saved');render()}catch(e){toast('Failed: '+e.message)}};
  const al=v=>v.split(',').map(x=>x.trim()).filter(Boolean);
  box.querySelectorAll('tbody tr').forEach(tr=>{const r=rows[+tr.dataset.i];let dirty=false;tr.querySelector('.c_col').oninput=e=>{dirty=true;tr.querySelector('.who').style.setProperty('--pc',e.target.value)};
   tr.querySelector('.c_save').onclick=()=>save({name:r.name,color:dirty?tr.querySelector('.c_col').value:(r.color||null),aliases:al(tr.querySelector('.c_al').value)},'Saved '+r.name);
   tr.querySelector('.c_def').onclick=()=>save({name:r.name,color:null,aliases:r.aliases||[]},'Reset '+r.name);
   tr.querySelector('.c_del').onclick=async()=>{if(!confirm(`Remove ${r.name} and its aliases?`))return;try{await Auth.delColor(r.name);setPersonColors(await Auth.colors());render()}catch(e){toast('Failed: '+e.message)}}});
  box.querySelector('#np_go').onclick=()=>{const n=box.querySelector('#np_n').value.trim();if(!n)return toast('Enter a name');save({name:n,color:box.querySelector('#np_c').value,aliases:al(box.querySelector('#np_a').value)},'Added '+n)};
  box.querySelectorAll('.um').forEach(b=>b.onclick=()=>{box.querySelector('#np_n').value=b.dataset.n;box.querySelector('#np_n').focus()})},
 async transfers(box){
  if(!Auth.isAdmin){box.innerHTML='<p>Admins only.</p>';return}
  box.innerHTML='<p class="s">Loading transfers...</p>';
  let rows=[];
  try{rows=await Auth.listTransfers(1000)}catch(e){box.innerHTML=`<p class="warn">Could not load transfers: ${esc(e.message||e)}</p>`;return}
  const actLabel=a=>a==='claim'?'Added to own list':a==='admin_move'?'Admin move':'Transfer out';
  const srcLabel=t=>t.action!=='claim'?'':(t.source_type==='tech'?('From '+(t.source_detail||'another tech')):t.source_type==='intellirent'?'Intellirent pickup':'Other');
  const head='<h2>Equipment transfers</h2><p class="s">Live moves techs and admins made on the site, newest first. The tracker spreadsheet is not changed.</p>';
  if(!rows.length){box.innerHTML=head+'<p>No transfers yet.</p>';return}
  box.innerHTML=head+`<div class="tw"><table class="xf-log"><thead><tr><th>When</th><th>By</th><th>Action</th><th>Unit</th><th>From</th><th>To</th><th>Said source</th><th>Coming from</th><th>Going to</th><th>Note</th></tr></thead><tbody>`+
   rows.map(t=>`<tr><td data-l="When">${esc(fmtT(t.created_at))}</td><td data-l="By">${esc(t.actor_name||t.actor_email||'')}${t.actor_is_admin?' <small class="s">(admin)</small>':''}</td><td data-l="Action">${esc(actLabel(t.action))}</td>`+
    `<td data-l="Unit"><b>${esc(t.item_label||t.unit)}</b><div class="s">${esc(t.kind==='rental'?(t.barcode||t.unit)+(t.rental_order?' · '+t.rental_order:''):t.unit)}${t.serial?` · S/N ${esc(t.serial)}`:''}</div></td>`+
    `<td data-l="From">${esc(xferHolderLabel(t.from_holder))}</td><td data-l="To">${esc(t.to_holder==='Other'?'Other':xferHolderLabel(t.to_holder))}</td><td data-l="Said source">${esc(srcLabel(t))}</td><td data-l="Coming from">${esc(t.coming_from||'')}</td><td data-l="Going to">${esc(t.going_to||'')}</td><td data-l="Note">${esc(t.note||'')}</td></tr>`).join('')+'</tbody></table></div>';
 },
 data(box){const ds=[['Equipment',D.equipment],['Live Rentals (lines)',D.rentals],['Intellirent orders',D.orders],['Order list',D.order_list],['Order board',D.board],['Tech assignments',D.tech],['Tech replies',D.tech_replies],['Employee roster',D.roster],['Certs needed',D.certs_needed],['Quotes',D.quotes],['Data gaps',D.gaps]];
  box.innerHTML=`<div class="kpis"><div class="kpi"><b>${fmtT(D.built)||'?'}</b><span>last snapshot / refresh</span></div><div class="kpi ${D.gaps&&D.gaps.length?'warnk':''}"><b>${(D.gaps||[]).length}</b><span>data gaps</span></div></div>
   <h3>Row counts</h3><div class="tw"><table><thead><tr><th>Dataset</th><th>Rows</th></tr></thead><tbody>${ds.map(([n,a])=>`<tr><td>${n}</td><td>${(a||[]).length.toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table></div>`;
  box.append(fold('Sources & data gaps',sourcesEl(),true))},
 async pdfs(box){const O=Object.values(OI).filter(x=>/^(?:O[RSE]|SRV?|RSR?)/.test(x.no));const w=O.filter(x=>x.pdfs.length),wo=O.filter(x=>!x.pdfs.length);
  const files=PDFX?Object.values(PDFX).reduce((a,v)=>a+v.length,0):null;
  box.innerHTML=`<div class="kpis"><div class="kpi"><b>${w.length}</b><span>orders with a PDF</span></div><div class="kpi warnk"><b>${wo.length}</b><span>orders without a PDF</span></div><div class="kpi"><b>${files??'—'}</b><span>files in order-pdfs bucket${files==null?' (live only)':''}</span></div></div>
   <h3>Upload order PDFs</h3><p class="s">Name files <b>OR######.pdf</b> (extra copies <b>OR######_2.pdf</b>; OE/OS/SR/SRV/RSR too). They go to the private <b>order-pdfs</b> bucket and show on the order right away - no rebuild.</p>
   <div class="bar"><input type="file" id="pf" accept="application/pdf,.pdf" multiple><label class="fl"><span>If exists</span><select id="pov" data-plain><option value="">Skip</option><option value="1">Overwrite</option></select></label><button id="pgo">Upload</button></div><div id="plog"></div>
   <h3>Orders without a PDF</h3>`;
  box.append(listView('nopdf',wo,{what:'order #',open:x=>openOrder(x.no),sort:'Date',dir:-1,cols:[{k:'no',label:'Order',html:x=>oLink(x.no)},{k:'date',label:'Date',v:x=>x.date},{k:'who',label:'Who',html:x=>who(x.who)},{k:'status',label:'Status'}],filters:[{k:'type',label:'Type'},{k:'year',label:'Year',v:x=>String(x.date).slice(0,4)}]}));
  if(!Auth.live){box.querySelectorAll('#pf,#pov,#pgo').forEach(e=>e.disabled=true);return}
  box.querySelector('#pgo').onclick=async()=>{const fs=[...box.querySelector('#pf').files];const log=box.querySelector('#plog');if(!fs.length)return toast('Choose PDF file(s)');
   const ov=!!box.querySelector('#pov').value;let ok=0;log.innerHTML='';
   for(const f of fs){const n=f.name.trim().toUpperCase().replace(/\.PDF$/,'.pdf');const line=t=>log.insertAdjacentHTML('beforeend',`<p class="s">${esc(t)}</p>`);
    if(!/^(?:O[RSE]\d{6}|SRV\d{5}|SR\d{6}|RSR\d{5}|RS\d{6})(_\d+)?\.pdf$/.test(n)){line(`✗ ${f.name}: name must be OR######.pdf (or OE/OS/SR/SRV/RSR)`);continue}
    if(f.size>25e6){line(`✗ ${n}: larger than 25 MB`);continue}
    try{await Auth.pdfUpload(n,f,ov);ok++;line(`✓ ${n} uploaded`)}catch(e){line(`✗ ${n}: ${/exists|Duplicate/i.test(e.message)?'already exists (choose Overwrite)':e.message}`)}}
   if(ok){await loadPdfIndex();prep();toast(ok+' PDF(s) uploaded');const keep=log.innerHTML;render();const l2=document.getElementById('plog');if(l2)l2.innerHTML=keep}}}
};
async function loadPdfIndex(){if(!Auth.live||!Auth.isAdmin)return;try{const L=await Auth.pdfList();if(!L){PDFX=null;PDFALL=null;return}PDFX={};PDFALL=new Set(L.map(f=>f.name));L.forEach(f=>{const m=/^(O[RSE]\d{6}|SRV\d{5}|RSR\d{5}|SR\d{6}|RS\d{6})/.exec(f.name);if(m)(PDFX[m[1]]=PDFX[m[1]]||[]).push(f.name)})}catch(e){PDFX=null;PDFALL=null}}
function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.append(d);setTimeout(()=>d.remove(),2500)}
function sourcesEl(){const d=document.createElement('div');
 d.innerHTML=`<h3>Sources</h3>${(D.sources||[]).map(s=>`<div class="line"><b>${esc(s.Source)}</b><div class="lm">${esc(fmtT(s.dropbox_modified||s.file_modified||s.fetched||''))}${s.present===false?' · not present':''}</div></div>`).join('')}
  <h3>Data gaps (${D.gaps.length})</h3>${D.gaps.map(g=>`<p class="s">${linkOrders(g)}</p>`).join('')}`;return d}

/* ---------- global search ---------- */
function gsets(){const all=[['Orders','o',Object.values(OI),x=>`${x.no} · ${x.type} · ${x.who} · ${x.where} · ${x.status}`,x=>openOrder(x.no)],
 ['Live Rentals','r',R,r=>`${r.Description||r.Item} · ${idLine(r)} · ${r.Order} · ${isOn(r)?'On rent':'Returned'}`,openRental],['Equipment','e',D.equipment,r=>`${descOf(r)} · ${idLine(r)} · ${r.Holder} · ${r.Status}`,openUnit],
 ['Tech Assignments','t',D.tech,r=>{const e=(D.equipment||[]).find(x=>x.Unit===r.Unit);return `${r.Technician} · ${descOf(e||r)} · ${idLine(e||r)}`},r=>openRow(r.Technician,r,mappedProblemInfo(r))],['Tech Replies','tr',D.tech_replies,r=>Object.values(r)[0]+' · '+(Object.values(r)[1]||''),r=>openRow(Object.values(r)[0],r)],
 ['Certs Needed','c',D.certs_needed,r=>`${descOf(r)||r['Make / Model']} · ${idLine(r)||r['Unit ID']} · ${r.Category}`,r=>openRow(r['Unit ID'],r)]];
 return isSoftware()?all.filter(x=>x[1]==='e'||x[1]==='t'||x[1]==='tr'||x[1]==='c'):all}
function gsearch(q){const el=document.getElementById('gres');if(!el)return;const terms=q.toLowerCase().split(/\s+/).filter(Boolean);if(!terms.length){el.innerHTML=isSoftware()?'<p class="s">Searches equipment, certs needed, tech assignments and replies.</p>':'<p class="s">Searches orders, rentals, equipment, techs, replies and certs needed.</p>';return}
 let html='',total=0;const map={};for(const [name,id,rows,lab,open] of gsets()){const hits=rows.filter(r=>{const s=(lab(r)+' '+JSON.stringify(r,(k,v)=>k.startsWith('_')||k==='lines'?undefined:v)).toLowerCase();return terms.every(w=>s.includes(w))});if(!hits.length)continue;total+=hits.length;map[id]=[hits,open];
  html+=`<h3>${esc(name)} <span class="s">(${hits.length})</span></h3>`+hits.slice(0,25).map((r,i)=>`<div class="hit" data-g="${id}" data-i="${i}">${linkOrders(lab(r))}</div>`).join('')+(hits.length>25?`<p class="s">+${hits.length-25} more - refine the search</p>`:'')}
 el.innerHTML=total?html:'<p>No matches.</p>';
 el.querySelectorAll('.hit').forEach(h=>{
   const id=h.dataset.g,r=map[id][0][+h.dataset.i];
   const info=window.Field&&Field.canUse()?(id==='e'?unitProblemInfo(r):id==='r'?rentalProblemInfo(r):(id==='t'||id==='c')?mappedProblemInfo(r):null):null;
   if(info){
     const d=document.createElement('div');d.className='fl-list-prob';
     const b=document.createElement('button');b.type='button';b.className='fl-report-btn';b.textContent='Report a problem';
     b.onclick=e=>{e.preventDefault();e.stopPropagation();Field.openProblemForm(info)};
     d.append(b);h.append(d);
   }
 });
 el.querySelectorAll('.hit').forEach(h=>h.onclick=e=>{if(e.target.closest('a.ord'))return;const [hits,open]=map[h.dataset.g];open(hits[+h.dataset.i])})}
let tabBeforeSearch=null;
function openSearch(){if(tab!=='search'){tabBeforeSearch=tab;tab='search';if(location.hash!=='#search')history.replaceState(null,'','#search');render()}}
function closeSearch(){const gq=document.getElementById('gq');gq.value='';const back=tabBeforeSearch&&tabBeforeSearch!=='search'?tabBeforeSearch:'myeq';tabBeforeSearch=null;tab=back;history.replaceState(null,'','#'+back);render()}
document.getElementById('gq').addEventListener('input',e=>{if(techOnly())return;if(e.target.value.trim())openSearch();if(tab==='search'){if(!e.target.value.trim())closeSearch();else gsearch(e.target.value)}});
document.getElementById('gq').addEventListener('keydown',e=>{if(techOnly())return;if(e.key==='Enter'&&e.target.value.trim()){openSearch();gsearch(e.target.value)}if(e.key==='Escape')closeSearch()});
let rz;window.addEventListener('resize',()=>{clearTimeout(rz);const w=narrow();rz=setTimeout(()=>{if(w!==window._nw){window._nw=w;if(D)render()}},200)});

(async()=>{D=await Auth.start();if(Auth.live){await Intake.overlay(D);await Promise.all([Auth.colors().then(r=>{if(r.length)setPersonColors(r)}).catch(()=>{}),loadPdfIndex(),refreshConfirmations().catch(()=>{}),refreshTransfers().catch(()=>{}),window.Field?Field.refresh().catch(()=>{}):Promise.resolve(),window.PWScan?PWScan.refreshScans().catch(()=>{}):Promise.resolve()]);await loadAdminMoney()}prep();window._nw=narrow();document.getElementById('who').innerHTML=Auth.live?`<button class="sec sm" onclick="Auth.signOut()">Sign out</button>`:'';if(!(location.hash||'').slice(1)){tab='myeq';location.hash='myeq'}document.body.classList.toggle('tech-only',techOnly());render();fromHash();
 setInterval(()=>{if(tab==='rentals'&&document.getElementById('panel').hidden&&!document.activeElement.matches('input,select')){prep();render()}},6*3600e3)})();
window.addEventListener('hashchange',()=>{if(!D)return;if(fromHash())return;closePanel();const t=location.hash.slice(1);if(t&&!/=/.test(t)&&t!==tab){tab=t;render()}});
window.addEventListener('popstate',()=>{if(!D)return;if(!/^#(order|unit|rental|job)=/.test(location.hash)){const p=document.getElementById('panel');if(!p.hidden){p.hidden=true;p.innerHTML='';document.body.classList.remove('noscroll')}}else fromHash()});
// mark scroll areas that are at their right end (or don't overflow) so the fade hides
(()=>{const upd=el=>el.classList.toggle('end',el.scrollLeft+el.clientWidth>=el.scrollWidth-2);
const all=()=>document.querySelectorAll('.tw,nav').forEach(upd);
document.addEventListener('scroll',e=>{const t=e.target;if(t.classList&&(t.matches('.tw')||t.matches('nav')))upd(t)},true);
addEventListener('resize',all);new MutationObserver(()=>requestAnimationFrame(all)).observe(document.documentElement,{childList:true,subtree:true});all()})();
