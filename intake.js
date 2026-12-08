'use strict';
/* File intake: drag and drop for intake admins (Admin tab: certs, order PDFs, hours) and HR users (HR tab: hours only).
   Everything is parsed in the browser. Nothing is written until Confirm. Pay or dollar columns are dropped before anything is saved.
   Confirmed cert and order changes go to public.intake_applied (overlaid on every load and merged by the build), hours go to public.hr_hours. */
const IntakeCore=(()=>{
 const MONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
 const p2=n=>String(n).padStart(2,'0');
 const validYmd=(y,m,d)=>{if(y<100)y+=2000;const t=new Date(Date.UTC(y,m-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d&&y>1990&&y<2100?`${y}-${p2(m)}-${p2(d)}`:''};
 function dateOf(v){if(v==null||v==='')return '';
  if(v instanceof Date&&!isNaN(v))return `${v.getFullYear()}-${p2(v.getMonth()+1)}-${p2(v.getDate())}`;
  if(typeof v==='number'&&v>30000&&v<80000){const t=new Date(Math.round((v-25569)*864e5));return `${t.getUTCFullYear()}-${p2(t.getUTCMonth()+1)}-${p2(t.getUTCDate())}`}
  const s=String(v).trim();let m;
  if((m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)))return validYmd(+m[1],+m[2],+m[3]);
  if((m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/.exec(s)))return validYmd(+m[3],+m[1],+m[2]);
  if((m=/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s))&&MONTHS[m[1].slice(0,3).toLowerCase()])return validYmd(+m[3],MONTHS[m[1].slice(0,3).toLowerCase()],+m[2]);
  if((m=/^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4})/.exec(s))&&MONTHS[m[2].slice(0,3).toLowerCase()])return validYmd(+m[3],MONTHS[m[2].slice(0,3).toLowerCase()],+m[1]);
  return ''}
 const nsn=s=>String(s??'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
 const nkey=s=>String(s??'').toLowerCase().replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9]+/g,'');
 const ikey=s=>nkey(String(s??'').split(' - ')[0]);
 const DOLLAR=/\$\s?-?[0-9]/;
 const noDollars=s=>String(s??'').replace(/\$\s?-?[0-9][0-9,]*(\.[0-9]+)?/g,'').replace(/\s{2,}/g,' ').trim();
 /* Same aliases as build_data.py _norm_job, so a Job # on an order maps to the same job name. */
 const JOB_ALIASES={'pioneer':'Pioneer','blue moon':'Blue Moon','bluemoon solar':'Blue Moon','bluemoon solar project':'Blue Moon','bluemoon':'Blue Moon',
  'salt branch 1':'Salt Branch 1','salt branch 1 (rising edge)':'Salt Branch 1','cogentrix':'Cogentrix','yellowcat':'Yellowcat','yellow cat':'Yellowcat',
  'castor desna':'Castor Desna','crowned herron ii/castor':'Castor Desna','mei warehouse':'MEI Warehouse','whii e-call':'WHII E-Call',
  'whii fall outage 2026':'WHII Fall Outage 2026','whii fall outage':'WHII Fall Outage 2026','whii':'WHII Fall Outage 2026','wolf hollow':'WHII Fall Outage 2026',
  'wolf hollow ii':'WHII Fall Outage 2026','sb1':'Salt Branch 1'};
 function normJob(j){j=String(j||'').replace(/\s+/g,' ').trim();if(!j)return '';const low=j.toLowerCase();if(JOB_ALIASES[low])return JOB_ALIASES[low];
  for(const k in JOB_ALIASES)if(low.startsWith(k))return JOB_ALIASES[k];return j}
 const ORDER_RE=/\b(O[RSE]\d{6}|SRV\d{5}|SR\d{6}|RSR\d{5}|RS\d{6})\b/g;

 /* ---------- PDF text (pdf.js items -> layout-like lines, close to pdftotext -layout) ---------- */
 function layoutLines(items){const its=items.filter(i=>i.s&&i.s.trim()).sort((a,b)=>b.y-a.y||a.x-b.x);const lines=[];
  for(const it of its){let ln=null;for(const l of lines)if(Math.abs(l.y-it.y)<=Math.max(2,it.h*0.45)){ln=l;break}if(!ln){ln={y:it.y,its:[]};lines.push(ln)}ln.its.push(it)}
  lines.sort((a,b)=>b.y-a.y);const CH=4.4;
  return lines.map(l=>{l.its.sort((a,b)=>a.x-b.x);let s='',end=null;
   for(const it of l.its){const col=Math.round(it.x/CH);
    if(end==null)s=' '.repeat(Math.max(0,col));
    else{const gap=it.x-end,h=it.h||10;if(gap>h*0.9)s+=' '.repeat(Math.max(2,col-s.length));else if(gap>h*0.12&&!s.endsWith(' '))s+=' '}
    s+=it.s;end=it.x+(it.w||it.s.length*(it.h||10)*0.5)}
   return s.replace(/\s+$/,'')}).join('\n')}

 /* ---------- classify ---------- */
 function classifyPdf(t){const txt=t||'';if(txt.replace(/\s/g,'').length<40)return 'scan';
  const order=/(Rental|Sale|Exchange|Service) Order\s*\(|Invoice No\.|ORDER PLACED BY|Order Date\s+\d/i.test(txt)&&ORDER_RE.test(txt);ORDER_RE.lastIndex=0;
  const cert=/Calibration (Certificate|Date|Due|Result)|Certificate of Calibration|Next Cal(ibration)? Due|Cal(ibration)? Due Date/i.test(txt);
  if(cert&&!order)return 'cert';if(order&&!cert)return 'order';if(order&&cert)return 'ambiguous';return 'unknown'}

 /* ---------- cert ---------- */
 const LABS=[[/ETI Precision/i,'ETI Precision'],[/KoCoS/i,'KoCoS America'],[/Doble/i,'Doble'],[/Megger/i,'Megger'],[/OMICRON/i,'OMICRON'],[/Transcat/i,'Transcat'],[/Tektronix/i,'Tektronix'],[/Intellirent/i,'Intellirent']];
 function parseCert(t){const g=re=>{const m=re.exec(t);return m?m[1].trim():''};
  const val='([^\\n]{4,40}?)(?:\\s{2,}|$)';
  const asset=g(/Customer Asset (?:ID|No\.?|Number|#):?[ \t]+([A-Za-z0-9-]{3,})/i)||g(/\bAsset (?:ID|No\.?|Number|#|Tag):?[ \t]+([A-Za-z0-9-]{3,})/i)||g(/\bCustomer ID:?[ \t]+([A-Za-z0-9-]{3,})/i);
  const serial=g(/Serial (?:Number|No\.?|#):?[ \t]+([A-Za-z0-9-]{3,})/i)||g(/\bS\/N:?[ \t]*([A-Za-z0-9-]{3,})/i);
  const cal=dateOf(g(new RegExp('(?:^|\\s)Calibration Date:?[ \\t]+'+val,'im'))||g(new RegExp('(?:Date Calibrated|Date of Calibration|Cal Date|Calibrated On):?[ \\t]+'+val,'im')));
  const due=dateOf(g(new RegExp('(?:Next Calibration Due|Calibration Due(?: Date)?|Next Cal(?:ibration)? Date|Cal(?:ibration)? Due Date|Recall Date|Due Date):?[ \\t]+'+val,'im')));
  const certNo=g(/Certificate (?:Number|No\.?|#):?[ \t]+([A-Za-z0-9_\/-]{3,})/i);
  let result=g(/Calibration Result:?[ \t]+([A-Za-z \/]+?)(?:\s{2,}|$)/im);if(/^pass(\s*\/\s*pass)?$/i.test(result))result='PASS';if(!result&&/\bIN TOLERANCE\b/i.test(t))result='IN TOLERANCE';
  const lab=(LABS.find(([re])=>re.test(t.slice(0,1500)))||[])[1]||'';
  const model=g(/Model(?: Number| No\.?)?:?[ \t]+([A-Za-z0-9 .\/-]{2,30}?)(?:\s{2,}|$)/im);const make=g(/Manufacturer:?[ \t]+([A-Za-z0-9 .&-]{2,30}?)(?:\s{2,}|$)/im);
  return {asset,serial,cal,due,certNo,result,lab,model,make}}

 /* match a cert against site_data equipment (owned) and rentals; never guess: ambiguous or conflicting -> needs a look */
 const GENERIC=/^(LEASE|N\/?A|TBD|NONE|OFFICE|UNKNOWN|-)?$/i;
 function matchCert(c,D){const eq=D.equipment||[],rn=D.rentals||[];const A=nsn(c.asset),S=nsn(c.serial);
  const byBar=new Map();rn.forEach(r=>{const b=nsn(r.Barcode);if(b)(byBar.get(b)||byBar.set(b,[]).get(b)).push(r)});
  const units=eq.map(e=>({e,ids:[e.Unit,e.Asset].filter(x=>x&&!GENERIC.test(String(x).trim())).map(nsn),sn:nsn(e.Serial)}));
  const pickRental=(b,rows)=>({type:'rental',key:String(rows[0].Barcode).trim().toUpperCase(),rows,serial:(rows.find(r=>r.Serial)||{}).Serial||'',desc:(rows[0].Description||rows[0].Item||''),order:rows.map(r=>r.Order).filter(Boolean).sort().pop()||''});
  const pickUnit=u=>({type:'unit',key:`${u.e.Unit||''}|${u.e.Serial||''}`,rows:[u.e],serial:u.e.Serial||'',desc:u.e.Description||u.e.Model||'',unit:u.e.Unit||''});
  let hits=[];
  if(A){if(byBar.has(A))hits.push(pickRental(A,byBar.get(A)));units.filter(u=>u.ids.includes(A)).forEach(u=>hits.push(pickUnit(u)))}
  if(hits.some(h=>h.type==='unit'))hits=hits.filter(h=>h.type==='unit'||!h.rows.every(r=>/^(SRV|SR|RSR|RS)\d/.test(String(r.Order||''))));
  const how=hits.length?'asset ID':'serial';const z=s=>s.replace(/^0+/,'');let zeroNote='';
  if(!hits.length&&S){const rb=[...new Set(rn.filter(r=>nsn(r.Serial)===S).map(r=>nsn(r.Barcode)).filter(Boolean))];rb.forEach(b=>hits.push(pickRental(b,byBar.get(b))));
   units.filter(u=>u.sn===S).forEach(u=>hits.push(pickUnit(u)));
   if(!hits.length&&z(S)){const rb2=[...new Set(rn.filter(r=>nsn(r.Serial)&&z(nsn(r.Serial))===z(S)).map(r=>nsn(r.Barcode)).filter(Boolean))];rb2.forEach(b=>hits.push(pickRental(b,byBar.get(b))));
    units.filter(u=>u.sn&&z(u.sn)===z(S)).forEach(u=>hits.push(pickUnit(u)));if(hits.length)zeroNote='serial matched ignoring leading zeros'}}
  if(!hits.length)return {err:`No equipment or rental matches ${c.asset?'asset ID '+c.asset:''}${c.asset&&c.serial?' or ':''}${c.serial?'serial '+c.serial:''}${!c.asset&&!c.serial?'(no asset ID or serial found on the cert)':''}.`};
  if(hits.length>1)return {err:`More than one match for ${how} (${hits.map(h=>h.type==='rental'?'rental '+h.key:'unit '+h.key.replace('|',' S/N ')).join(', ')}).`};
  const h=hits[0];
  if(how==='asset ID'&&S&&nsn(h.serial)&&z(nsn(h.serial))!==z(S))return {err:`Asset ID ${c.asset} matches ${h.type} ${h.key.replace('|',' S/N ')} but the cert serial ${c.serial} differs from ${h.serial}.`};
  h.how=how;h.note=zeroNote||(how==='asset ID'&&S&&nsn(h.serial)&&nsn(h.serial)!==S?'serial matched ignoring leading zeros':'');return {hit:h}}
 function certStorageName(h){if(h.type==='rental')return 'certs/'+h.key.replace(/[^A-Za-z0-9_-]/g,'')+'.pdf';
  const cur=String(h.rows[0]['Cert PDF']||'');if(/^certs\/[A-Za-z0-9_-]+\.pdf$/.test(cur))return cur;
  const id=!GENERIC.test(h.unit||'')?h.unit:h.serial;const safe=String(id||'').replace(/[^A-Za-z0-9_-]/g,'');return safe?'certs/'+safe+'.pdf':''}

 /* ---------- order ---------- */
 function parseOrder(t,fname){const lines=t.split('\n');const g=re=>{const m=re.exec(t);return m?m[1].trim():''};
  const found=[...new Set((t.match(ORDER_RE)||[]).map(x=>x.toUpperCase()))];const fn=((/(O[RSE]\d{6}|SRV\d{5}|SR\d{6}|RSR\d{5}|RS\d{6})/i.exec(fname||''))||[])[1];const fromName=fn?fn.toUpperCase():'';
  let no='',err='';
  if(found.length===1)no=found[0];else if(found.length>1&&fromName&&found.includes(fromName))no=fromName;else if(found.length>1)err='More than one order number in the PDF ('+found.join(', ')+').';else err='No order number found in the PDF.';
  if(no&&fromName&&fromName!==no)err=`File name says ${fromName} but the PDF says ${no}.`;
  const invoice=/Invoice No\./.test(t)||/^\s*Invoice\s*$/m.test(t);
  const kind=g(/\b(Rental|Sale|Exchange|Service) Order\b/)||(invoice?'Invoice':'');
  const d={no,err,kind,invoice,order_date:dateOf(g(/Order Date\s+(\d{1,2}\/\d{1,2}\/\d{4})/)),ship_date:dateOf(g(/Ship Date\s+(\d{1,2}\/\d{1,2}\/\d{4})/)),
   due_back:dateOf(g(/Required(?: Date)?\s+(\d{1,2}\/\d{1,2}\/\d{4})/)),ordered_by:g(/^.*?\bCustomer\s{2,}([A-Za-z][A-Za-z .'-]{2,40}?)(?:\s{2,}|$)/m)||g(/ORDER PLACED BY:\s*([A-Za-z][A-Za-z .'-]{2,40}?)(?:\s{2,}|$)/m),
   taken_by:g(/\bOTB\s{2,}([A-Za-z][A-Za-z .'-]{2,40}?)(?:\s{2,}|$)/m),ship_method:noDollars(g(/^.*?\bService\s{2,}([^\n]{2,40}?)(?:\s{2,}|$)/m)),
   job:normJob(g(/Job\s*#\s+([^\n]{2,60}?)(?:\s{2,}|Shipping Notes|$)/m)),ship_to:'',items:[]};
  if(invoice){const hi=lines.findIndex(l=>/Ship Date/.test(l)&&/Terms/.test(l));if(hi>=0){const H=lines[hi].trim().split(/\s{2,}/);const V=(lines.slice(hi+1).find(l=>l.trim())||'').trim().split(/\s{2,}/);
    if(H.length===V.length){const ix=H.indexOf('Ship Date');if(ix>=0)d.ship_date=dateOf(V[ix])||d.ship_date}}}
  /* ship-to: the column under "Ship To" until the next block */
  const shipLines=[];const si=lines.findIndex(l=>/\bShip To:/.test(l));
  if(si>=0){const l0=lines[si];const m=/Ship To:\s+(\S.*?)(?:\s{2,}|$)/.exec(l0);if(m){const col=l0.indexOf(m[1],l0.indexOf('Ship To:')+8);shipLines.push(m[1].trim());
    for(let i=si+1;i<lines.length&&i<si+8;i++){const l=lines[i];if(!l.trim())continue;if(/^\s*\S/.test(l)&&l.search(/\S/)<col-6)break;if(/Shipping contact|Bill to/i.test(l))break;
     const lead=l.search(/\S/);if(Math.abs(lead-col)>6)break;shipLines.push(l.trim().split(/\s{2,}/)[0])}}}
  else{const bi=lines.findIndex(l=>/Bill To\s{2,}Ship To/.test(l));if(bi>=0){const col=lines[bi].indexOf('Ship To');
    for(let i=bi+1;i<lines.length&&i<bi+10;i++){const l=lines[i];if(/ORDER PLACED BY|Terms\s/.test(l))break;if(!l.trim())continue;
     let pos=0;const segs=[];l.replace(/\S+(?: \S+)*/g,(s,ix)=>{segs.push([ix,s]);return s});const seg=segs.find(([ix])=>ix>=col-8);if(seg)shipLines.push(seg[1].trim())}}}
  d.ship_to=noDollars(shipLines.filter(Boolean).join(', '));
  /* items */
  if(invoice){for(const l of lines){const m=/^\s*(Rental|Sale)\s{2,}(.+?)\s{2,}(?:Daily|Monthly|Weekly|Each)?\s*\$/.exec(l);if(!m)continue;const desc=m[2].trim();
    const item=desc.split(/[:;]/)[0].trim();const bm=/;\s*([A-Z]{0,3}\d{4,7}[A-Z]?)\s*(?:\(|$)/.exec(desc+' ');d.items.push({item,serial:'',barcode:bm?bm[1]:''})}}
  else{for(let i=0;i<lines.length;i++){const m=/^\s+(\d{1,3})\s{2,}(.+?)\s+([A-Z]{3})\s+(?:\$|-?\d)/.exec(lines[i]);if(!m)continue;
    let name='';for(let j=i-1;j>=0&&j>=i-2;j--){const p=lines[j].trim();if(!p)continue;if(/\$|Qty|Manufacturer\/model|^Rental\b|^Total\b/.test(p))break;name=p.split(/\s{2,}/)[0];break}
    const qty=+m[1];const item=name||m[2].trim();for(let k=0;k<Math.min(qty,20);k++)d.items.push({item,serial:'',barcode:''})}}
  d.items=d.items.map(x=>({item:noDollars(x.item),serial:noDollars(x.serial),barcode:noDollars(x.barcode)}));
  return d}

 /* ---------- hours ---------- */
 const PAY_COL=/pay\b|pay ?rate|rate|wage|amount|\$|gross|net\b|earn|salary|per ?diem|^pd$|cost|bonus|reimb|deduct|tax|dollar|usd|price|total pay|check/i;
 const HDR={person:/^(tech(nician)?s?|employee( name)?|name|person|worker|full name|associate)$/i,date:/^(date|work ?date|day|date worked|in date|punch date)$/i,
  job:/^(job|job ?name|project|project site|site|job ?code|department|dept|cost center|location)$/i,reg:/^((reg(ular)?|st|straight( time)?)( ?(hours|hrs|time))?|hours|hrs|total ?hours|worked ?hours)$/i,
  ot:/^(ot|o\/t|overtime)( ?(hours|hrs))?$/i,travel:/^(tt|travel)( ?(hours|hrs|time))?$/i,code:/^(pay ?code|earning ?code|hours ?type|type|code)$/i};
 const num=v=>{if(v==null||v==='')return 0;if(typeof v==='number')return v;const s=String(v).replace(/[^0-9.:-]/g,'');if(/^\d+:\d{2}$/.test(s)){const [h,m]=s.split(':');return +h+(+m)/60}const n=parseFloat(s);return isNaN(n)?NaN:n};
 const r2=n=>Math.round(n*100)/100;
 function parseHoursSheets(sheets){/* sheets: [{name, rows: array of arrays}] */
  const out={format:'',rows:[],dropped:new Set(),notes:[],project:'',client:''};
  for(const sh of sheets){const A=sh.rows;
   const flat=A.map(r=>(r||[]).map(c=>c instanceof Date?'':String(c??'').trim()));
   const tsRow=flat.findIndex(r=>r.some(c=>/^TIMESHEET$/i.test(c)));const dayRow=flat.findIndex(r=>r.filter(c=>/^(MON|TUES|WEDNES|THURS|FRI|SATUR|SUN)DAY$/i.test(c)).length>=5);
   const labCol=(()=>{for(const r of flat){const i=r.findIndex(c=>c==='ST');if(i>=0)return i}return -1})();
   if(tsRow>=0&&dayRow>=0&&labCol>=0){out.format='Powerwave timesheet grid (ST, OT, TT)';
    const right=re=>{for(const r of flat){const i=r.findIndex(c=>re.test(c));if(i>=0){const v=r.slice(i+1).find(c=>c);if(v)return v}}return ''};
    out.project=right(/^PROJECT SITE$/i);out.client=right(/^CLIENT$/i);
    const dates={};const dr=A[dayRow+1]||[];(A[dayRow]||[]).forEach((c,i)=>{if(/day$/i.test(String(c||''))){const d=dateOf(dr[i]);if(d)dates[i]=d}});
    if(!Object.keys(dates).length){out.notes.push('Weekday columns have no dates.');continue}
    let tech='';
    for(let ri=dayRow+2;ri<A.length;ri++){const r=A[ri]||[];const lab=String(r[labCol]??'').trim().toUpperCase();const nm=String(r[0]??'').trim();
     if(/^TOTAL$/i.test(nm)||/^NOTES$/i.test(nm))break;
     if(lab==='ST'){tech=nm&&!/^(TECHINICIANS|TECHNICIANS)$/i.test(nm)?nm:''}
     if(!['ST','OT','TT','PD'].includes(lab))continue;
     if(lab==='PD'){if(Object.keys(dates).some(i=>r[i]!=null&&r[i]!==''))out.dropped.add('PD (per diem)');continue}
     if(!tech)continue;
     for(const i in dates){const n=num(r[i]);if(!n)continue;if(isNaN(n)||n<0||n>24){out.notes.push(`Unreadable hours "${r[i]}" for ${tech} on ${dates[i]}`);continue}
      out.rows.push({person_raw:tech,date:dates[i],job_raw:out.project,reg:lab==='ST'?n:0,ot:lab==='OT'?n:0,tr:lab==='TT'?n:0})}}
    if(flat.some(r=>r.some(c=>/^NOTES$/i.test(c))))out.dropped.add('NOTES block (can carry rates)');
    continue}
   /* tabular: header row with date + some hours column */
   let hi=-1,map=null;
   for(let i=0;i<Math.min(A.length,30);i++){const r=flat[i];const m={};r.forEach((c,j)=>{const h=c.replace(/[_\s]+/g,' ').trim();if(!h)return;
     if(PAY_COL.test(h)&&!HDR.code.test(h)&&!HDR.reg.test(h)){m.pay=(m.pay||[]).concat(j);return}
     for(const k of ['person','date','job','reg','ot','travel','code'])if(m[k]==null&&HDR[k].test(h)){m[k]=j;return}});
    if(m.date!=null&&(m.reg!=null||m.ot!=null||m.travel!=null)){hi=i;map=m;break}}
   if(hi<0)continue;
   out.format=out.format||(map.code!=null?'Timecard export (date, hours, pay code)':'Hours table');
   (map.pay||[]).forEach(j=>out.dropped.add(flat[hi][j]));
   flat[hi].forEach((c,j)=>{if(c&&!Object.entries(map).some(([k,v])=>k!=='pay'&&v===j)&&!(map.pay||[]).includes(j))out.dropped.add(c)});
   for(let ri=hi+1;ri<A.length;ri++){const r=A[ri]||[];if(!r.some(c=>c!=null&&String(c).trim()!==''))continue;
    const date=dateOf(r[map.date]);if(!date){if(String(r[map.date]??'').trim()&&!/total/i.test(String(r[map.date])))out.notes.push(`Row ${ri+1}: unreadable date "${r[map.date]}"`);continue}
    let reg=map.reg!=null?num(r[map.reg]):0,ot=map.ot!=null?num(r[map.ot]):0,tr=map.travel!=null?num(r[map.travel]):0;
    if([reg,ot,tr].some(x=>isNaN(x))){out.notes.push(`Row ${ri+1}: unreadable hours`);continue}
    const code=map.code!=null?String(r[map.code]??'').trim():'';
    if(code){if(/^(reg|regular|st|straight)/i.test(code)){}else if(/^(ot|overtime|o\/t|double)/i.test(code)){ot+=reg;reg=0}else if(/^(tt|travel)/i.test(code)){tr+=reg;reg=0}
     else{out.notes.push(`${date}: ${r2(reg+ot+tr)} ${code} hours not imported (not job hours)`);continue}}
    if(reg+ot+tr<=0)continue;if([reg,ot,tr].some(x=>x<0||x>24)){out.notes.push(`Row ${ri+1}: hours out of range`);continue}
    out.rows.push({person_raw:map.person!=null?noDollars(r[map.person]):'',date,job_raw:map.job!=null?noDollars(r[map.job]):'',reg,ot,tr})}}
  out.dropped=[...out.dropped].filter(Boolean);return out}
 /* resolve people and jobs against known names; unknown stays blank or as written and is flagged, never guessed */
 function resolveHours(parsed,known){const P=known.people||[],J=known.jobs||[],AL=known.aliases||{};
  const pk=s=>String(s||'').toUpperCase().replace(/[^A-Z]/g,'');
  const person=raw=>{if(!raw)return '';const k=pk(raw);const hit=P.find(p=>pk(p)===k);if(hit)return hit;if(AL[k])return AL[k];return ''};
  const job=raw=>{if(!raw)return '';const k=nkey(raw);const hit=J.find(j=>nkey(j)===k);if(hit)return hit;const n=normJob(raw.replace(/\s*\([^)]*\)\s*$/,''));const h2=J.find(j=>nkey(j)===nkey(n));return h2||''};
  const agg=new Map();
  for(const r of parsed.rows){const p=person(r.person_raw),j=job(r.job_raw);const key=[p||('?'+r.person_raw),r.date,j||('?'+r.job_raw)].join('|');
   const a=agg.get(key)||agg.set(key,{person:p,person_raw:r.person_raw,date:r.date,job:j,job_raw:r.job_raw,reg:0,ot:0,tr:0}).get(key);a.reg=r2(a.reg+r.reg);a.ot=r2(a.ot+r.ot);a.tr=r2(a.tr+r.tr)}
  return [...agg.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.person.localeCompare(b.person))}
 return {dateOf,nsn,nkey,ikey,normJob,noDollars,DOLLAR,layoutLines,classifyPdf,parseCert,matchCert,certStorageName,parseOrder,parseHoursSheets,resolveHours,PAY_COL};
})();
if(typeof module!=='undefined')module.exports=IntakeCore;

/* ---------- browser UI ---------- */
const Intake=(typeof window==='undefined')?null:(()=>{
 const C=IntakeCore;const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let XP=null,PP=null;
 const loadScript=src=>new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error('Could not load '+src));document.head.append(s)});
 const xlsx=()=>XP||(XP=window.XLSX?Promise.resolve(window.XLSX):loadScript('vendor/xlsx.full.min.js').then(()=>window.XLSX));
 const pdfjs=()=>PP||(PP=import(new URL('vendor/pdfjs/pdf.min.mjs',location.href).href).then(m=>{m.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.min.mjs',location.href).href;return m}));
 async function pdfText(buf){const L=await pdfjs();const doc=await L.getDocument({data:new Uint8Array(buf),isEvalSupported:false,disableFontFace:true}).promise;const pages=[];
  for(let p=1;p<=Math.min(doc.numPages,30);p++){const pg=await doc.getPage(p);const tc=await pg.getTextContent();pages.push(C.layoutLines(tc.items.map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width,h:Math.abs(i.transform[3])||10}))))}
  return pages.join('\n\f\n')}
 async function sha256(buf){try{const h=await crypto.subtle.digest('SHA-256',buf);return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('')}catch(e){return ''}}
 const ts=()=>new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const safe=n=>String(n||'file').replace(/[^A-Za-z0-9._-]+/g,'_').replace(/_+/g,'_').slice(-80)||'file';
 const ext=n=>(/\.([a-z0-9]+)$/i.exec(n||'')||[])[1]?.toLowerCase()||'';
 const fmtD=s=>s||'none';
 const KIND={hours:'Hours file',cert:'Calibration cert',order:'Order PDF',look:'Needs a look'};
 const csvq=v=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};

 /* ---------- analysis ---------- */
 async function analyze(file,ctx){const it={id:Math.random().toString(36).slice(2),file,name:file.name,size:file.size,kind:'look',status:'look',reason:'',changes:[],warn:[],skip:false,opt:{}};
  const e=ext(file.name);
  try{
   if(file.size>25e6){it.reason='Larger than 25 MB.';return it}
   const buf=await file.arrayBuffer();it.sha=await sha256(buf);
   if(['xlsx','xls','csv'].includes(e)){const X=await xlsx();let wb;
    if(e==='csv'){wb=X.read(new TextDecoder().decode(buf),{type:'string',cellDates:true,raw:false})}else wb=X.read(buf,{type:'array',cellDates:true});
    const sheets=wb.SheetNames.map(n=>({name:n,rows:X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:null})}));
    const p=C.parseHoursSheets(sheets);
    if(!p.rows.length){it.reason=p.format?'Found a '+p.format+' but no hours rows.':'Not a recognised hours sheet (need columns like Date and Hours, or the Powerwave ST/OT/TT timesheet).';it.notes=p.notes;return it}
    it.kind='hours';it.status='ready';it.parsed=p;it.rows=C.resolveHours(p,ctx.known());
    const ex=ctx.hrRows||[];const k=(p,d,j)=>[String(p).toLowerCase(),d,String(j).toLowerCase()].join('|');const have=new Map();
    ex.forEach(r=>{const kk=k(r.person_name,r.work_date,r.job_name);const a=have.get(kk)||have.set(kk,{reg:0,ot:0,tr:0}).get(kk);a.reg+=+r.regular_hours||0;a.ot+=+r.overtime_hours||0;a.tr+=+r.travel_hours||0});
    it.rows.forEach(r=>{r.inc=!!(r.person&&r.job);r.flag=[];if(!r.person)r.flag.push(r.person_raw?`unknown person "${r.person_raw}"`:'no person in file');if(!r.job)r.flag.push(r.job_raw?`unknown job "${r.job_raw}"`:'no job in file');
     r.check=()=>{const a=have.get(k(r.person,r.date,r.job));r.dup=!!(a&&Math.abs(a.reg-r.reg)<.01&&Math.abs(a.ot-r.ot)<.01&&Math.abs(a.tr-r.tr)<.01);r.clash=!!(a&&!r.dup);r.have=a};r.check();if(r.dup||r.clash)r.inc=false});
    it.hoursSummary=()=>{const inc=it.rows.filter(r=>r.inc);return {n:inc.length,h:inc.reduce((s,r)=>s+r.reg+r.ot+r.tr,0)}};
    return it}
   if(e!=='pdf'){it.reason='Unsupported file type. Use xlsx, xls, csv or pdf.';return it}
   if(ctx.mode==='hr'){it.reason='PDFs are not read on the HR tab (pay statements carry pay). Use the xlsx or csv hours export, or enter the hours by hand.';it.noUpload=true;return it}
   const t=await pdfText(buf);const k=C.classifyPdf(t);
   if(k==='scan'){it.reason='No text in this PDF (a scan or image). It cannot be read without guessing; enter it by hand.';return it}
   if(k==='ambiguous'||k==='unknown'){it.reason=k==='ambiguous'?'Looks like both a cert and an order; not sure which.':'Not recognised as a calibration cert or an order PDF.';return it}
   if(k==='cert')return certItem(it,t,ctx);
   return orderItem(it,t,ctx)}
  catch(x){it.reason='Could not read: '+x.message;return it}}

 function certItem(it,t,ctx){const c=C.parseCert(t);it.cert=c;const D=ctx.D();
  const m=C.matchCert(c,D);if(m.err){it.reason=m.err;return it}
  const h=m.hit;if(!c.cal||!c.due){it.reason=`Matched ${h.type==='rental'?'rental '+h.key:'unit '+h.key.replace('|',' S/N ')} but the ${!c.cal?'cal date':'due date'} was not found on the cert.`;return it}
  const name=C.certStorageName(h);if(!name){it.reason='No usable ID to name the cert file.';return it}
  const r0=h.rows[0];const curCal=h.type==='rental'?r0['Cal date']:r0['Cal date'],curDue=h.type==='rental'?r0['Cal exp']:r0['Due date'];
  if(curCal&&c.cal<curCal){it.reason=`This cert (cal ${c.cal}) is older than the one on file (cal ${curCal}).`;return it}
  it.kind='cert';it.status='ready';it.hit=h;it.store=name;
  it.exists=(ctx.certs||new Set()).has(name);
  if(curCal===c.cal&&curDue===c.due&&String(r0['Cert PDF']||'')===name&&it.exists){it.status='dup';it.skip=true;it.warn.push('Already linked with the same dates.')}
  const label=h.type==='rental'?`rental ${h.key}${h.order?' on '+h.order:''}`:`unit ${h.unit||h.key.split('|')[0]} S/N ${h.serial}`;
  it.changes.push(`Matched by ${h.how} to ${label} (${h.desc})${h.note?'; '+h.note:''}`);
  it.changes.push(`Save as ${name} in the private order-pdfs bucket`);
  it.changes.push(`Cal date ${c.cal} (now ${fmtD(curCal)})`,`Due date ${c.due} (now ${fmtD(curDue)})`);
  if(c.certNo)it.changes.push(`Cert number ${c.certNo}${c.lab?', '+c.lab:''}${c.result?', '+c.result:''}`);
  if(h.type==='rental'&&h.rows.length>1)it.changes.push(`Applies to ${h.rows.length} rental lines with barcode ${h.key}`);
  if(it.exists){it.opt.replace=false;it.warn.push(`A cert named ${name} is already in the bucket${curCal?` (cal ${curCal}, due ${fmtD(curDue)})`:''}. Tick Replace to overwrite it, or the file is skipped.`)}
  it.payload=()=>({kind:h.type==='rental'?'cert_rental':'cert_unit',key:h.key,payload:{[h.type==='rental'?'barcode':'unit']:h.type==='rental'?h.key:(h.unit||''),serial:c.serial||h.serial||'',storage:name,cal_date:c.cal,due_date:c.due,
   cert_number:c.certNo||'',lab:c.lab||'',result:c.result||'',order:h.order||'',matched_by:h.how}});
  return it}

 function orderItem(it,t,ctx){const o=C.parseOrder(t,it.name);it.order=o;const D=ctx.D();
  if(o.err){it.reason=o.err;return it}
  if(!o.ordered_by&&!o.ship_to&&!o.items.length){it.reason=`Found ${o.no} but no person, ship-to or items could be read.`;return it}
  const ex=(D.orders||[]).find(x=>x.Order===o.no)||null;const lines=(D.rentals||[]).filter(r=>r.Order===o.no);
  it.kind='order';it.status='ready';it.store=o.no+'.pdf';it.exists=((ctx.pdfx||{})[o.no]||[]).includes(it.store);
  const ch=(lab,nv,ov)=>{if(!nv)return;if(ov&&String(ov).trim().toLowerCase()===String(nv).trim().toLowerCase())return;it.changes.push(`${lab}: ${nv}${ov?` (now ${ov})`:''}`)};
  it.changes.push(ex||lines.length?`Updates order ${o.no}${o.kind?' ('+o.kind+')':''}`:`New order ${o.no}${o.kind?' ('+o.kind+')':''}; not in the tracker yet`);
  ch('Ordered by',o.ordered_by,ex&&ex['Ordered by']);ch('Ship to',o.ship_to,ex&&ex['Ship to']);ch('Order date',o.order_date,ex&&ex['Order date']);ch('Ship date',o.ship_date,ex&&ex['Ship date']);
  ch('Due back',o.due_back,(ex&&ex['Due back'])||(lines.find(r=>r['Due back'])||{})['Due back']);ch('Taken by',o.taken_by,ex&&ex['Taken by']);ch('Ship method',o.ship_method,ex&&ex['Ship method']);
  const same=(r,x)=>(x.barcode&&C.nsn(r.Barcode)===C.nsn(x.barcode))||(x.serial&&C.nsn(r.Serial)===C.nsn(x.serial))||(!x.barcode&&!x.serial&&C.ikey(r.Item||r.Description)===C.ikey(x.item));
  const used=new Set();it.newItems=[];o.items.forEach(x=>{const hit=lines.find((r,i)=>!used.has(i)&&same(r,x)&&used.add(i));if(!hit)it.newItems.push(x);
   it.changes.push(hit?`Line ${x.item}${x.barcode?' '+x.barcode:''}: already on the order`:`Adds pending line ${x.item}${x.barcode?' ('+x.barcode+')':''}`)});
  const curJob=(lines.find(r=>r.Job&&r.Job!=='Unassigned')||{}).Job||'';const curSrc=(lines.find(r=>r.Job)||{})['Job source']||'';
  it.job='';
  if(o.job){if(curJob&&curSrc==='manual override'&&C.nkey(curJob)!==C.nkey(o.job))it.warn.push(`The PDF says Job # ${o.job}, but the order has the manual job ${curJob}. The manual job stays.`);
   else if(C.nkey(curJob)!==C.nkey(o.job)){it.job=o.job;it.changes.push(`Job: ${o.job} (Job # on the PDF)${curJob?` (now ${curJob})`:''}`)}}
  else if(curJob)it.changes.push(`Job stays ${curJob}`);
  else{const jobs=((D.job_board&&D.job_board.jobs)||[]).filter(j=>j.Job&&j.Job!=='Unassigned'&&(j['Ship to']||[]).some(s=>o.ship_to&&C.nkey(s)===C.nkey(o.ship_to)));
   if(jobs.length===1){it.suggest=jobs[0].Job;it.opt.useSuggest=false}else it.warn.push('No job on the PDF; no job will be set.')}
  if(it.exists){it.opt.replacePdf=false;it.warn.push(`${it.store} is already in the bucket. It is kept unless you choose Replace.`)}
  else it.changes.push(`Save as ${it.store} in the private order-pdfs bucket`);
  it.payload=()=>({kind:'order',key:o.no,payload:{ordered_by:o.ordered_by,ship_to:o.ship_to,order_date:o.order_date,ship_date:o.ship_date,due_back:o.due_back,taken_by:o.taken_by,ship_method:o.ship_method,
   kind:o.kind,items:it.newItems,job:it.job||(it.opt.useSuggest&&it.suggest)||'',job_source:it.job?'Job # on order PDF':(it.opt.useSuggest&&it.suggest?'same ship-to as other orders (confirmed in intake)':''),pdf:it.store}});
  return it}

 /* ---------- overlay confirmed intake on the loaded data (keeps it after any rebuild or publish) ---------- */
 function applyRows(D,rows){const last=new Map();rows.forEach(r=>last.set(r.kind+'|'+r.key,r));let n=0;
  for(const r of last.values()){const p=r.payload||{};
   if(r.kind==='cert_rental'&&D.rentals){D.rentals.filter(x=>C.nsn(x.Barcode)===C.nsn(r.key)).forEach(x=>{if(x['Cal date']&&p.cal_date<x['Cal date'])return;
     x['Cal date']=p.cal_date;x['Cal exp']=p.due_date;if(p.storage)x['Cert PDF']=p.storage;if(p.cert_number)x['Cert number']=p.cert_number;if(p.lab)x.Lab=p.lab;if(p.result)x.Result=p.result;if(p.serial&&!x.Serial)x.Serial=p.serial;n++})}
   if(r.kind==='cert_unit'&&D.equipment){const e=D.equipment.find(x=>`${x.Unit||''}|${x.Serial||''}`===r.key);if(e){if(p.storage)e['Cert PDF']=p.storage;if(!e['Cal date']||p.cal_date>e['Cal date']){e['Cal date']=p.cal_date;e['Due date']=p.due_date}n++}}
   if(r.kind==='order'&&D.orders&&D.rentals){let o=D.orders.find(x=>x.Order===r.key);
    if(!o){o={Order:r.key,Type:/^OS|^SR|^RS/.test(r.key)?'Sale':'Rental',Status:'Open',Sources:['file intake'],'PDF files':[]};D.orders.push(o)}
    const set=(k,v)=>{if(v)o[k]=v};set('Ordered by',p.ordered_by);set('Ship to',p.ship_to);set('Due back',p.due_back);set('Ship date',p.ship_date);if(!o['Order date'])set('Order date',p.order_date);set('Taken by',p.taken_by);set('Ship method',p.ship_method);
    if(p.pdf){o['PDF files']=[...new Set([...(o['PDF files']||[]),p.pdf])]}
    const L=D.rentals.filter(x=>x.Order===r.key);
    const man=L.find(x=>x['Job source']==='manual override'&&x.Job);const jobFor=man?man.Job:(p.job||'');
    L.forEach(x=>{if(p.ordered_by){x['Who (ordered by)']=p.ordered_by;x['Placed by']=p.ordered_by}if(p.ship_to)x['Ship to']=p.ship_to;if(p.due_back)x['Due back']=p.due_back;
     if(p.job&&x['Job source']!=='manual override'){x.Job=p.job;x['Job source']='file intake'}});
    (p.items||[]).forEach(it=>{if(L.some(x=>(it.barcode&&C.nsn(x.Barcode)===C.nsn(it.barcode))||(it.serial&&C.nsn(x.Serial)===C.nsn(it.serial))||(!it.barcode&&!it.serial&&C.ikey(x.Item)===C.ikey(it.item))))return;
     const nl={Order:r.key,Item:it.item||'(pending item)',Serial:it.serial||'',Barcode:it.barcode||'','Who (ordered by)':p.ordered_by||o['Ordered by']||'','Placed by':p.ordered_by||o['Ordered by']||'',
      'Where (ship to / job)':p.ship_to||o['Ship to']||'','Out date':p.ship_date||p.order_date||'','Date basis':p.ship_date?'ship':'order','Return/close date':'',Status:'PENDING','Order status':o.Status||'',
      'Net daily':null,'Net monthly':null,'Tax %':null,Invoiced:null,'Price basis':'price unknown',PDF:'',Source:'file intake','Spend kind':'estimate',Type:o.Type||'Rental',Job:jobFor,'Job source':man?'manual override':(p.job?'file intake':''),PO:'','Ship to':p.ship_to||'','Billed through':'','Due back':p.due_back||''};
     D.rentals.push(nl);L.push(nl)});n++}}
  return n}
 async function overlay(D){if(!window.Auth||!Auth.live||!D)return 0;try{const rows=await Auth.intake.applied();return applyRows(D,rows)}catch(e){console.warn('intake overlay',e);return 0}}

 /* ---------- UI ---------- */
 function mount(root,ctx){/* ctx: {mode:'admin'|'hr', D:()=>data, known:()=>({people,jobs,aliases}), hrRows:[], pdfx, onDone:async()=>{}} */
  const mode=ctx.mode;let items=[];let busy=false;
  const wrap=document.createElement('div');wrap.className='intake';root.append(wrap);
  const accept=mode==='hr'?'.xlsx,.xls,.csv':'.xlsx,.xls,.csv,.pdf';
  wrap.innerHTML=`<div class="dropz" tabindex="0" role="button" aria-label="Drop files or choose files">
    <b>Drop files here</b><span>or <u>choose files</u></span>
    <span class="s">${mode==='hr'?'Hours sheets: xlsx, xls or csv (Laura and ADP formats). Pay and dollar columns are removed before anything is saved.':'Hours sheets (xlsx, xls, csv), calibration certs (pdf) and Intellirent or service order PDFs. Nothing is saved until you press Confirm.'}</span>
    <input type="file" multiple accept="${accept}" hidden></div><div class="ipv"></div><div class="ilooks"></div>`;
  const dz=wrap.querySelector('.dropz'),inp=dz.querySelector('input'),pv=wrap.querySelector('.ipv'),looks=wrap.querySelector('.ilooks');
  dz.onclick=()=>inp.click();dz.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click()}};
  ['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('over')}));
  ['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('over')}));
  dz.addEventListener('drop',e=>add([...(e.dataTransfer&&e.dataTransfer.files||[])]));inp.onchange=()=>{add([...inp.files]);inp.value=''};
  async function add(files){if(!files.length||busy)return;busy=true;pv.innerHTML='<p class="s">Reading files…</p>';
   try{if(mode==='admin'){ctx.certs=new Set(await Auth.intake.certList().catch(()=>[]))}
    for(const f of files)items.push(await analyze(f,ctx))}finally{busy=false}draw()}
  const known=()=>ctx.known();
  function rowsTable(it){const K=known();return `<div class="tw"><table class="irows"><thead><tr><th>Use</th><th>Date</th><th>Person</th><th>Job</th><th>Reg</th><th>OT</th><th>Travel</th><th>Note</th></tr></thead><tbody>${it.rows.map((r,i)=>`<tr data-r="${i}" class="${r.inc?'':'off'}">
    <td data-l="Use"><input type="checkbox" class="ri" ${r.inc?'checked':''} ${r.dup?'disabled':''}></td><td data-l="Date">${esc(r.date)}</td>
    <td data-l="Person"><input class="rp" list="ik_p" value="${esc(r.person)}" placeholder="${esc(r.person_raw||'Pick a person')}"></td>
    <td data-l="Job"><input class="rj" list="ik_j" value="${esc(r.job)}" placeholder="${esc(r.job_raw||'Pick a job')}"></td>
    <td data-l="Reg">${r.reg}</td><td data-l="OT">${r.ot}</td><td data-l="Travel">${r.tr}</td>
    <td data-l="Note" class="s">${r.dup?'Already saved (same hours)':r.clash?`Already has ${Math.round((r.have.reg+r.have.ot+r.have.tr)*100)/100} hrs for this day and job; tick only if this is extra`:esc(r.flag.join('; '))}</td></tr>`).join('')}</tbody></table></div>
    <datalist id="ik_p">${K.people.map(x=>`<option value="${esc(x)}">`).join('')}</datalist><datalist id="ik_j">${K.jobs.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`}
  function draw(){const ready=items.filter(i=>i.status!=='look'),look=items.filter(i=>i.status==='look');
   if(!items.length){pv.innerHTML='';drawLooks();return}
   pv.innerHTML=`<h3>Preview (${items.length} file${items.length===1?'':'s'})</h3>
    ${ready.map(it=>`<div class="icard ${it.skip?'skip':''}" data-id="${it.id}"><div class="ihead"><b>${esc(it.name)}</b><span class="pill gray">${KIND[it.kind]}</span>${it.status==='dup'?'<span class="pill amber">already done</span>':''}
      <label class="iskip"><input type="checkbox" class="isk" ${it.skip?'checked':''}> Skip</label></div>
     ${it.kind==='hours'?`<p class="s">${esc(it.parsed.format)}${it.parsed.project?' · job on sheet: '+esc(it.parsed.project):''}. Will add <b class="hsum">${it.hoursSummary().n} row(s), ${Math.round(it.hoursSummary().h*100)/100} hours</b> to HR hours.</p>
       ${it.parsed.dropped.length?`<p class="s ok">Removed and never saved: ${esc(it.parsed.dropped.join(', '))}</p>`:''}
       ${it.parsed.notes.length?`<p class="s">${it.parsed.notes.map(esc).join('<br>')}</p>`:''}
       ${it.rows.some(r=>!r.person_raw)?`<div class="bar"><label class="fl"><span>Person for rows with no name</span><input class="iperson" list="ik_p" placeholder="Pick a person" value="${esc(it.personPick||'')}"></label></div>`:''}
       ${rowsTable(it)}`:
      `<ul class="ich">${it.changes.map(c=>`<li>${esc(c)}</li>`).join('')}</ul>`}
     ${it.warn.map(w=>`<p class="s warnl">${esc(w)}</p>`).join('')}
     ${it.kind==='cert'&&it.exists?`<label class="iopt"><input type="checkbox" class="irep" ${it.opt.replace?'checked':''}> Replace the existing ${esc(it.store)}</label>`:''}
     ${it.kind==='order'&&it.exists?`<label class="iopt"><input type="checkbox" class="irepp" ${it.opt.replacePdf?'checked':''}> Replace the existing ${esc(it.store)}</label>`:''}
     ${it.kind==='order'&&it.suggest?`<label class="iopt"><input type="checkbox" class="isug" ${it.opt.useSuggest?'checked':''}> Also set job to ${esc(it.suggest)} (same ship-to as its other orders)</label>`:''}
    </div>`).join('')}
    ${look.length?`<h3>Needs a look (${look.length})</h3><p class="s">These are not changed. They are logged so someone can handle them by hand.</p>${look.map(it=>`<div class="icard look"><div class="ihead"><b>${esc(it.name)}</b><span class="pill amber">Needs a look</span></div><p class="s">${esc(it.reason)}</p></div>`).join('')}`:''}
    <div class="row ibtns"><button type="button" class="iconf">Confirm</button><button type="button" class="sec iclr">Clear</button><span class="s istat"></span></div>`;
   pv.querySelectorAll('.icard[data-id]').forEach(el=>{const it=items.find(x=>x.id===el.dataset.id);
    el.querySelector('.isk').onchange=e=>{it.skip=e.target.checked;el.classList.toggle('skip',it.skip)};
    const q=(s,f)=>{const x=el.querySelector(s);if(x)x.onchange=f};
    q('.irep',e=>{it.opt.replace=e.target.checked});q('.irepp',e=>{it.opt.replacePdf=e.target.checked});q('.isug',e=>{it.opt.useSuggest=e.target.checked});
    q('.iperson',e=>{const v=e.target.value.trim();it.personPick=v;it.rows.forEach(r=>{if(!r.person_raw){r.person=v;r.check();r.inc=!!(r.person&&r.job)&&!r.dup&&!r.clash}});draw()});
    el.querySelectorAll('tr[data-r]').forEach(tr=>{const r=it.rows[+tr.dataset.r];
     tr.querySelector('.ri').onchange=e=>{r.inc=e.target.checked&&!!(r.person&&r.job);if(e.target.checked&&!r.inc){e.target.checked=false;toastI('Set a person and a job first')}tr.classList.toggle('off',!r.inc);sum()};
     tr.querySelector('.rp').onchange=e=>{r.person=e.target.value.trim();r.check();r.inc=!!(r.person&&r.job)&&!r.dup&&!r.clash;draw()};
     tr.querySelector('.rj').onchange=e=>{r.job=e.target.value.trim();r.check();r.inc=!!(r.person&&r.job)&&!r.dup&&!r.clash;draw()}});
    function sum(){const s=it.hoursSummary();const b=el.querySelector('.hsum');if(b)b.textContent=`${s.n} row(s), ${Math.round(s.h*100)/100} hours`}});
   pv.querySelector('.iclr').onclick=()=>{items=[];draw()};
   pv.querySelector('.iconf').onclick=confirmAll;drawLooks()}
  const toastI=t=>{if(typeof toast==='function')toast(t)};
  async function confirmAll(){if(busy)return;busy=true;const btn=pv.querySelector('.iconf'),st=pv.querySelector('.istat');btn.disabled=true;let ok=0,fail=0;
   const base=Auth.uid+'/';
   for(const it of items){const logBase={tab:mode,file_name:it.name.slice(0,200),file_size:it.size||null,file_sha256:it.sha||'',kind:it.kind};
    st.textContent='Saving '+it.name+'…';
    try{
     if(it.status==='look'){await Auth.intake.log({...logBase,result:'needs_look',summary:C.noDollars(it.reason).slice(0,500)});continue}
     const skipCert=it.kind==='cert'&&it.exists&&!it.opt.replace;
     if(it.skip||skipCert){await Auth.intake.log({...logBase,result:it.status==='dup'?'duplicate':'skipped',summary:skipCert&&!it.skip?'Existing cert kept (Replace not ticked)':'Skipped in preview'});continue}
     if(it.kind==='hours'){const rows=it.rows.filter(r=>r.inc&&r.person&&r.job);
      if(!rows.length){await Auth.intake.log({...logBase,result:'skipped',summary:'No rows ticked'});continue}
      const csv=['person,date,job,regular_hours,overtime_hours,travel_hours',...rows.map(r=>[r.person,r.date,r.job,r.reg,r.ot,r.tr].map(csvq).join(','))].join('\n');
      if(C.DOLLAR.test(csv))throw new Error('A dollar amount was found in the cleaned rows; nothing saved');
      const path=base+ts()+'-hours-'+safe(it.name.replace(/\.[^.]+$/,''))+'.csv';
      await Auth.intake.upload(path,new Blob([csv],{type:'text/csv'}),'text/csv');
      const note=('Intake: '+C.noDollars(it.name)).slice(0,200);
      await Auth.intake.hours(rows.map(r=>({person_name:r.person,job_name:r.job,work_date:r.date,regular_hours:r.reg,overtime_hours:r.ot,travel_hours:r.tr,notes:note})));
      const hrs=Math.round(rows.reduce((s,r)=>s+r.reg+r.ot+r.tr,0)*100)/100;
      await Auth.intake.log({...logBase,result:'applied',summary:`${rows.length} hours row(s), ${hrs} hours added`,details:{rows:rows.length,hours:hrs,dropped_columns:it.parsed.dropped.map(C.noDollars),format:it.parsed.format},storage_path:path});ok++;continue}
     const path=base+ts()+'-'+safe(it.name);
     await Auth.intake.upload(path,it.file,'application/pdf');
     if(it.kind==='cert')await Auth.intake.putPdf(it.store,it.file,it.exists&&it.opt.replace);
     if(it.kind==='order'&&(!it.exists||it.opt.replacePdf))await Auth.intake.putPdf(it.store,it.file,it.exists&&it.opt.replacePdf);
     const P=it.payload();await Auth.intake.apply({...P,file_name:it.name.slice(0,200),storage_path:path});
     await Auth.intake.log({...logBase,result:'applied',summary:C.noDollars(it.changes.slice(0,8).join('; ')).slice(0,1000),details:{key:P.key,kind:P.kind},storage_path:path});ok++}
    catch(x){fail++;it.failed=x.message;try{await Auth.intake.log({...logBase,result:'failed',summary:C.noDollars(x.message).slice(0,500)})}catch(e){}}}
   busy=false;const failed=items.filter(i=>i.failed);items=[];
   toastI(`Intake saved: ${ok} applied${fail?`, ${fail} failed`:''}`);
   pv.innerHTML=failed.length?`<p class="warn">${failed.map(i=>esc(i.name+': '+i.failed)).join('<br>')}</p>`:'';
   if(ctx.onDone)await ctx.onDone();else drawLooks()}
  async function drawLooks(){if(!Auth.live)return;let L=[];try{L=await Auth.intake.logList(mode==='hr'?'hr':null)}catch(e){looks.innerHTML=`<p class="s">Intake log not available: ${esc(e.message)}</p>`;return}
   const open=L.filter(x=>x.result==='needs_look'&&!x.resolved_at);const recent=L.slice(0,15);
   looks.innerHTML=`${open.length?`<h3>Needs a look (${open.length})</h3><div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>File</th><th>Why</th><th></th></tr></thead><tbody>${open.map(x=>`<tr data-id="${x.id}"><td data-l="When">${esc(new Date(x.created_at).toLocaleString('en-US',{dateStyle:'short',timeStyle:'short'}))}</td><td data-l="Who">${esc(x.user_name)}</td><td data-l="File">${esc(x.file_name)}</td><td data-l="Why" class="s">${esc(x.summary)}</td><td><button type="button" class="sec sm ires">Done</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="s">Nothing needs a look.</p>'}
    ${recent.length?`<details class="fold"><summary>Intake log (latest ${recent.length})</summary><div class="tw"><table><thead><tr><th>When</th><th>Who</th><th>File</th><th>Result</th><th>Summary</th></tr></thead><tbody>${recent.map(x=>`<tr><td data-l="When">${esc(new Date(x.created_at).toLocaleString('en-US',{dateStyle:'short',timeStyle:'short'}))}</td><td data-l="Who">${esc(x.user_name)}</td><td data-l="File">${esc(x.file_name)}</td><td data-l="Result">${esc(x.result.replace('_',' '))}</td><td data-l="Summary" class="s">${esc(x.summary)}</td></tr>`).join('')}</tbody></table></div></details>`:''}`;
   looks.querySelectorAll('.ires').forEach(b=>b.onclick=async()=>{try{await Auth.intake.resolve(b.closest('tr').dataset.id);drawLooks()}catch(e){toastI('Failed: '+e.message)}})}
  draw();return {add}}
 return {mount,overlay,applyRows,analyze,pdfText,xlsx,pdfjs}
})();
