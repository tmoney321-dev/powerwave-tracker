'use strict';
/* Estimates (admin only): drop a job scope, pull out the line items, build the quote in HOURS only (no rates or dollars).
   A master hours sheet (estimate_standard_hours) fills hours automatically; saved quotes keep their own frozen copy of the hours. */
const EstCore=(()=>{
 const r2=n=>Math.round((+n||0)*100)/100;
 const noDollars=s=>String(s??'').replace(/\$\s?-?[0-9][0-9,]*(\.[0-9]+)?/g,'').replace(/\s{2,}/g,' ').trim();
 const EQUIP=/\b(breakers?|circuit breakers?|cb'?s|bkrs?|brkrs?|switchgear|transformers?|xfmrs?|xformers?|ttr|relays?|relaying|cts?|pts?|vts?|current transformers?|potential transformers?|cables?|vlf|hi-?pot|insulation resistance|megger|ground(ing)?|ground fault|gfp|batter(y|ies)|ups|reclosers?|regulators?|capacitors?|arresters?|surge|disconnects?|switch(es)?|fuses?|bus(way|duct|es)?|mcc'?s?|panelboards?|switchboards?|ats|transfer switch(es)?|generators?|gens?|motors?|vfds?|inverters?|meters?|metering|thermograph(y|ic)|infrared|ir scan|oil samples?|dga|sf6|vacuum|contact resistance|dlro|power factor|doble|winding resistance|timing|trip test|primary injection|secondary injection|commissioning|functional test(s|ing)?|sfra|partial discharge|load bank|substations?|collectors?|bess|pcs|combiners?|feeders?|rmus?|ring main|neta|acceptance test(s|ing)?|maintenance test(s|ing)?|lockout|startup|start-up|energiz(e|ation))\b/i;
 const UNITWORD='(?:kv|kva|mva|va|v|a|amps?|hz|%|ft|feet|in|mm|kcmil|awg|ph|phase|w|kw|mw|mwh|kwh|kaic|ka|ohms?|°)';
 const WORDS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20};
 function qtyOf(s){let m;
  if((m=/\((\d{1,4})\)/.exec(s)))return [+m[1],s.replace(m[0],' ')];
  if((m=/\b(?:qty|quantity)\.?\s*[:=]?\s*(\d{1,4})\b/i.exec(s)))return [+m[1],s.replace(m[0],' ')];
  if((m=new RegExp('^\\s*(\\d{1,4})\\s*(?:x\\b|ea\\b\\.?|each\\b|pcs?\\b|-\\s)?\\s*(?!'+UNITWORD+'\\b)(?=[A-Za-z(])','i').exec(s))&&!new RegExp('^\\s*\\d{1,4}\\s*'+UNITWORD+'\\b','i').test(s))return [+m[1],s.slice(m[0].length)];
  if((m=/\b(?:x\s?(\d{1,4})|(\d{1,4})\s?x)\b/i.exec(s)))return [+(m[1]||m[2]),s.replace(m[0],' ')];
  if((m=new RegExp('\\b(\\d{1,4})\\s+(?!'+UNITWORD+'\\b)(?:[A-Za-z][\\w-]*\\s+){0,2}?'+EQUIP.source.replace(/^\\b|\\b$/g,''),'i').exec(s)))return [+m[1],s];
  if((m=/[-,(]\s*(\d{1,4})\s*(?:ea|each|units?|pcs?)\.?\)?\s*$/i.exec(s)))return [+m[1],s.replace(m[0],' ')];
  if((m=new RegExp('^\\s*('+Object.keys(WORDS).join('|')+')\\s+(?=[A-Za-z(])','i').exec(s)))return [WORDS[m[1].toLowerCase()],s.slice(m[0].length)];
  return [null,s]}
 function parseScope(text){const out=[];const seen=new Set();
  const raw=String(text||'').replace(/\r/g,'').split(/\n|•|●|▪|;\s+(?=\(?\d|[A-Z])/);
  for(let l of raw){l=l.replace(/\s+/g,' ').trim();if(l.length<3||l.length>220)continue;
   l=l.replace(/^(?:[-*–·o]\s+|\d{1,2}\.\s+|[a-z][.)]\s+|[ivx]{1,4}[.)]\s+)/i,'').trim();
   if(/scope of work|statement of work|^(scope|project|site|client|customer|location|date|prepared (by|for)|attn|re)\b\s*:?/i.test(l)&&!/\(\d+\)|\bqty\b/i.test(l))continue;
   if(!EQUIP.test(l))continue;if(/^(page \d|copyright|terms|confidential)/i.test(l))continue;
   const [q,rest]=qtyOf(l);let task=noDollars(rest).replace(/^[\s:,.-]+|[\s:,.-]+$/g,'').replace(/\s{2,}/g,' ');
   if(!task||task.length<3)continue;const key=task.toLowerCase()+'|'+q;if(seen.has(key))continue;seen.add(key);
   out.push({task:task.slice(0,160),source:l.slice(0,220),qty:q==null?1:q,flag:q==null?'quantity not stated, set to 1':''})}
  return out}
 /* ---------- master hours sheet ---------- */
 const PAY=/pay|rate|wage|price|cost|amount|\$|dollar|usd|billing|bill\b|charge|gross|net\b|per ?diem|markup|margin|total \$/i;
 const H={task:/^(task|tasks|description|item|test|tests|equipment|activity|scope|work item|line item|name)$/i,
  reg:/^(hours?|hrs|std ?(hours|hrs)|standard ?(hours|hrs)|(hours|hrs) ?(per|\/) ?(unit|ea|each)|man ?hours|labor ?(hours|hrs)|reg(ular)?( ?(hours|hrs))?|st)$/i,
  ot:/^(ot|o\/t|overtime)( ?(hours|hrs))?$/i,travel:/^(tt|travel)( ?(hours|hrs|time))?$/i,setup:/^(setup|set ?up|report(ing)?|setup ?\/ ?report|set ?up ?(and|&|\/) ?report|prep)( ?(hours|hrs))?$/i,
  unit:/^(unit|uom|per|unit of measure)$/i,keywords:/^(keywords?|aliases?|match|also called|synonyms?)$/i,category:/^(category|type|group|class|section)$/i,notes:/^(notes?|comments?|remarks?)$/i};
 const num=v=>{if(v==null||v==='')return 0;if(typeof v==='number')return v;const s=String(v).replace(/[^0-9.:-]/g,'');if(/^\d+:\d{2}$/.test(s)){const [h,m]=s.split(':');return +h+(+m)/60}const n=parseFloat(s);return isNaN(n)?NaN:n};
 /* rate and price columns on the master sheet (admin only): hourly rates (Rate, Hourly rate, Labor rate, $/hr) and per unit prices (Price, Cost, Unit price, $ each) */
 const MONEYNUM='(?:\\$\\s*)?(?:\\d[\\d,]*(?:\\.\\d+)?)';
 function rateKind(h){const s=String(h||'').toLowerCase().replace(/[_\s]+/g,' ').trim();if(!s)return null;
  if(/\b(ot|o\/t|overtime)\b/.test(s)&&/(rate|\$|price)/.test(s)&&!/(hours|hrs)\b/.test(s))return 'ot_rate';
  if(/\b(tt|travel)\b/.test(s)&&/(rate|\$|price)/.test(s)&&!/(hours|hrs)\b/.test(s))return 'travel_rate';
  if(/(unit price|price ?(\/|per) ?(unit|ea|each)|\$ ?(\/|per) ?(unit|ea|each)|\$ ?each|price each|each price|per unit price)/.test(s))return 'unit_price';
  if(/^(price|prices|cost|costs|unit cost|price \(\$\)|cost \(\$\)|price \$|cost \$)$/.test(s))return 'unit_price';
  if(/(hourly|labor rate|labour rate|\$ ?(\/|per) ?h(r|our)?\b|rate ?(\/|per) ?h(r|our)\b|per hour)/.test(s))return 'hourly_rate';
  if(/^((pay|billing|labor|labour|shop|sell|customer|standard|straight time|st) )?rates?( \(\$\)| \$)?$/.test(s))return 'hourly_rate';
  if(/^(cost|price)s? ?(\/|per) ?(unit|ea|each|item|piece)$/.test(s))return 'unit_price';
  return null}
 function parseMaster(sheets){const res={rows:[],dropped:new Set(),notes:[],format:''};
  for(const sh of sheets){const A=sh.rows;let hi=-1,map=null;
   for(let i=0;i<Math.min(A.length,30);i++){const m={};(A[i]||[]).forEach((c,j)=>{const h=String(c??'').replace(/[_\s]+/g,' ').trim();if(!h)return;
     for(const k of ['task','reg','ot','travel','setup','unit','keywords','category','notes'])if(m[k]==null&&H[k].test(h)){m[k]=j;return}
     const rk=rateKind(h);if(rk){if(m[rk]==null){m[rk]=j;return}}
     if(PAY.test(h))(m.pay=m.pay||[]).push(j);else (m.other=m.other||[]).push(j)});
    if(m.task!=null&&(m.reg!=null||m.ot!=null||m.travel!=null||m.setup!=null)){hi=i;map=m;break}}
   if(hi<0)continue;res.format='Hours table on sheet '+sh.name;
   [...(map.pay||[]),...(map.other||[])].forEach(j=>res.dropped.add(String(A[hi][j]).trim()));
   res.rate_cols={};['hourly_rate','ot_rate','travel_rate','unit_price'].forEach(k=>{if(map[k]!=null)res.rate_cols[k]=String(A[hi][map[k]]).trim()});
   for(let ri=hi+1;ri<A.length;ri++){const r=A[ri]||[];const task=noDollars(r[map.task]);if(!task)continue;
    const g=k=>map[k]!=null?num(r[map[k]]):0;const reg=g('reg'),ot=g('ot'),tr=g('travel'),sr=g('setup');
    if([reg,ot,tr,sr].some(x=>isNaN(x)||x<0||x>1000)){res.notes.push(`Row ${ri+1} (${task}): unreadable hours, skipped`);continue}
    if(reg+ot+tr+sr<=0){res.notes.push(`Row ${ri+1} (${task}): no hours, skipped`);continue}
    const kw=map.keywords!=null?String(r[map.keywords]??'').split(/[,;|\/]/).map(x=>noDollars(x)).filter(Boolean):[];
    const money=k=>{if(map[k]==null)return null;const v=r[map[k]];if(v==null||String(v).trim()==='')return null;const n=num(v);return isNaN(n)||n<0?null:r2(n)};
    res.rows.push({task:task.slice(0,160),category:map.category!=null?noDollars(r[map.category]).slice(0,80):'',unit:map.unit!=null?(noDollars(r[map.unit])||'each').slice(0,30):'each',keywords:kw.slice(0,20),
     regular_hours:r2(reg),overtime_hours:r2(ot),travel_hours:r2(tr),setup_report_hours:r2(sr),notes:map.notes!=null?noDollars(r[map.notes]).slice(0,200):'',
     hourly_rate:money('hourly_rate'),ot_rate:money('ot_rate'),travel_rate:money('travel_rate'),unit_price:money('unit_price')})}
   if(res.rows.length)break}
  res.dropped=[...res.dropped].filter(Boolean);return res}
 /* ---------- matching ---------- */
 const SYN={xfmr:'transformer',xfmrs:'transformer',xformer:'transformer',transformers:'transformer',bkr:'breaker',brkr:'breaker',bkrs:'breaker',cb:'breaker',cbs:'breaker',breakers:'breaker',
  relays:'relay',relaying:'relay',cts:'ct',pts:'pt',vts:'vt',cables:'cable',batteries:'battery',gens:'generator',generators:'generator',motors:'motor',switches:'switch',meters:'meter',
  thermography:'infrared',thermographic:'infrared',ir:'infrared',hipot:'hipot','hi-pot':'hipot',megger:'insulation',mccs:'mcc',reclosers:'recloser',arresters:'arrester',capacitors:'capacitor',inverters:'inverter',disconnects:'disconnect',fuses:'fuse'};
 const STOP=new Set(['test','tests','testing','and','the','of','for','per','each','ea','with','to','a','an','on','in','perform','performing','all','new','existing','qty','unit','units','including','incl','at','or','by','as','be','will','is']);
 function toks(s){const t=String(s||'').toLowerCase().replace(/(\d+(?:\.\d+)?)\s*(kv|kva|mva|kw|mw|a|v)\b/g,'$1$2').split(/[^a-z0-9.]+/).map(w=>w.replace(/\.+$/,'')).filter(Boolean)
   .map(w=>SYN[w]||(w.length>4&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w)).filter(w=>!STOP.has(w));return [...new Set(t)]}
 function matchStd(task,std){const T=new Set(toks(task));const low=' '+String(task||'').toLowerCase()+' ';let best=[];
  for(const s of std||[]){const S=toks(s.task);if(!S.length)continue;const ov=S.filter(w=>T.has(w)).length;let score=ov/S.length;
   if((s.keywords||[]).some(k=>k&&low.includes(' '+String(k).toLowerCase().trim()+' ')||(k&&low.includes(String(k).toLowerCase().trim())&&String(k).trim().length>3)))score=Math.max(score,1);
   if(score>=0.75)best.push({s,score,ov:Math.max(ov,score===1?S.length:ov)})}
  if(!best.length)return {none:true};best.sort((a,b)=>b.score-a.score||b.ov-a.ov);
  const top=best[0],tie=best.filter(b=>b.score===top.score&&b.ov===top.ov&&b.s.task!==top.s.task);
  if(tie.length)return {ambiguous:[top.s.task,...tie.map(t=>t.s.task)]};return {std:top.s}}
 function fill(line,std){const m=matchStd(line.task,std);
  if(m.std){const old=line.per||{};line.per={reg:+m.std.regular_hours||0,ot:old.ot??null,tr:old.tr??null,sr:+m.std.setup_report_hours||0};line.std={id:m.std.id||'',task:m.std.task,unit:m.std.unit||'each'};applyRates(line,m.std);line.unit=m.std.unit||line.unit||'each';line.match='standard';line.flag=(line.flag||'').replace(/(^|; )no standard hours[^;]*/,'').replace(/^; /,'')}
  else{line.per=line.per||{reg:null,ot:null,tr:null,sr:null};line.std=null;line.match='manual';const why=m.ambiguous?'no standard hours (more than one match: '+m.ambiguous.slice(0,3).join(', ')+')':'no standard hours match, enter by hand';
   line.flag=(line.flag||'').split('; ').filter(f=>f&&f!==why).concat([why]).join('; ')}
  return line}
 function totals(lines){const t={reg:0,ot:0,tr:0,sr:0,total:0,lines:lines.length,blank:0};
  lines.forEach(l=>{const q=+l.qty||0,p=l.per||{};const blank=['reg','ot','tr','sr'].every(k=>p[k]==null||p[k]==='');if(blank)t.blank++;
   ['reg','ot','tr','sr'].forEach(k=>{t[k]+=q*(+p[k]||0)})});
  ['reg','ot','tr','sr'].forEach(k=>t[k]=r2(t[k]));t.total=r2(t.reg+t.ot+t.tr+t.sr);return t}
 const lineTotal=l=>r2((+l.qty||0)*['reg','ot','tr','sr'].reduce((s,k)=>s+(+(l.per||{})[k]||0),0));
 /* ---------- docx text without extra libraries (zip + DecompressionStream) ---------- */
 async function inflateRaw(u8){const ds=new DecompressionStream('deflate-raw');const s=new Blob([u8]).stream().pipeThrough(ds);return new Uint8Array(await new Response(s).arrayBuffer())}
 async function zipEntry(buf,want){const u=new Uint8Array(buf),dv=new DataView(buf);let eocd=-1;for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}
  if(eocd<0)throw new Error('Not a valid docx (zip) file');const n=dv.getUint16(eocd+10,true);let p=dv.getUint32(eocd+16,true);const out={};
  for(let k=0;k<n;k++){if(dv.getUint32(p,true)!==0x02014b50)break;const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),fl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
   const name=new TextDecoder().decode(u.subarray(p+46,p+46+fl));if(want.test(name)){const lfl=dv.getUint16(lo+26,true),lxl=dv.getUint16(lo+28,true);const data=u.subarray(lo+30+lfl+lxl,lo+30+lfl+lxl+csize);
    out[name]=method===0?data:await inflateRaw(data)}p+=46+fl+xl+cl}return out}
 async function docxText(buf){const files=await zipEntry(buf,/^word\/(document|header\d*|footer\d*)\.xml$/);const xml=Object.keys(files).sort((a,b)=>a.includes('document')?-1:1).map(k=>new TextDecoder().decode(files[k])).join('\n');
  return xml.replace(/<w:tab\/>/g,'\t').replace(/<\/w:p>/g,'\n').replace(/<w:br[^>]*\/>/g,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'")}
 /* ---------- prints check: find equipment on prints (one-lines, three-lines, elevations, schedules) ---------- */
 const TAGRX=s=>new RegExp(s,'gi');
 const PCAT=[
  {cat:'breaker',label:'Breakers',words:['breaker'],tags:[TAGRX('\\b52-?(?:[A-Z]{1,3}\\d{0,3}|\\d{1,4}[A-Z]?)\\b'),TAGRX('\\b(?:CB|MCCB|ACB|VCB|BKR|BRKR)[- ]?\\d{1,4}[A-Z]?\\b')],
   ment:/\b(circuit breakers?|breakers?|mccb|acb|vcb|bkr)\b/gi},
  {cat:'transformer',label:'Transformers',words:['transformer','ttr'],tags:[TAGRX('\\b(?:TX|XFMR|XFR|TR)[- ]?\\d{1,3}[A-Z]?\\b'),TAGRX('\\bT-\\d{1,3}[A-Z]?\\b')],
   ment:/\b(transformers?|xfmrs?|\d+(?:\.\d+)?\s?(?:kva|mva))\b/gi},
  {cat:'switchgear',label:'Switchgear and switchboards',words:['switchgear','switchboard'],tags:[TAGRX('\\b(?:SWGR|SWG|SWBD|SB)[- ]?\\d{1,3}[A-Z]?\\b')],ment:/\b(switchgear|switchboards?|swgr|swbd)\b/gi},
  {cat:'mcc',label:'MCCs',words:['mcc'],tags:[TAGRX('\\bMCC[- ]?\\d{1,3}[A-Z]?\\b')],ment:/\b(mccs?|motor control centers?)\b/gi},
  {cat:'panelboard',label:'Panelboards',words:['panelboard','panel'],tags:[TAGRX('\\b(?:PNL|LP|PP|DP|RP|HP)-\\d{1,3}[A-Z]?\\b'),TAGRX('\\bPANEL\\s+[A-Z]{0,2}-?\\d{1,3}[A-Z]?\\b')],ment:/\b(panelboards?|lighting panel|power panel)\b/gi},
  {cat:'disconnect',label:'Disconnects and fused switches',words:['disconnect','switch'],tags:[TAGRX('\\b(?:DS|DISC|FDS|NFDS|SW)-\\d{1,3}[A-Z]?\\b')],ment:/\b(disconnects?|disconnect switch(?:es)?|fused switch(?:es)?|non-?fused|load break switch(?:es)?|lbs)\b/gi},
  {cat:'fuse',label:'Fuses',words:['fuse'],tags:[TAGRX('\\bFU-?\\d{1,3}[A-Z]?\\b')],ment:/\b(fuses?|fused)\b/gi},
  {cat:'relay',label:'Protective relays',words:['relay'],tags:[TAGRX('\\bSEL-?\\d{3,4}[A-Z]?\\b'),TAGRX('\\b(?:GE\\s?(?:MULTILIN\\s?)?)(?:SR\\s?)?(?:7[56]0|469|489|845|850|869|889|[DFGLT][369]0)\\b'),TAGRX('\\bBE1-?[A-Z0-9]{2,5}\\b'),TAGRX('\\bRE[FMTCL]\\s?6[1-3]\\d\\b'),TAGRX('\\b(?:MULTILIN|SR)\\s?(?:7[56]0|469|489|845|850|869|889)\\b')],
   ment:/\b(relays?|50\/51[NG]?|51[NG]|87[TBLGM]|81[OU]|59N|27\/59|67N?)\b/gi,ansi:/\b(50\/51[NG]?|50[NG]?|51[NGV]?|87[TBLGM]?|81[OU]?|27|59[NG]?|67N?|46|49|86|25|32|47|21|50BF)\b/g,countPerPage:true},
  {cat:'ct',label:'Current transformers (CTs)',words:['ct','current transformer'],tags:[TAGRX('\\bCTs?-\\d{1,3}[A-Z]?\\b')],ment:/\b(cts?|current transformers?|\d{2,5}\s?[:\/]\s?5\s?a?\b)/gi,ratio:/\b\d{2,5}\s?:\s?5\s?A?\b|\b\d{2,5}\/5\s?A\b/gi,countPerPage:true},
  {cat:'pt',label:'Potential transformers (PTs and VTs)',words:['pt','vt','potential transformer','voltage transformer'],tags:[TAGRX('\\b(?:PT|VT)s?-\\d{1,3}[A-Z]?\\b')],ment:/\b(pts?|vts?|potential transformers?|voltage transformers?)\b/gi,ratio:/\b\d{3,6}\s?:\s?(?:120|115|69|67)\s?V?\b/gi,countPerPage:true},
  {cat:'cable',label:'Cables and feeders',words:['cable','feeder','vlf'],tags:[TAGRX('\\b(?:FDR|FEEDER)\\s?-?\\s?\\d{1,3}[A-Z]?\\b'),TAGRX('\\b(?:C|CBL)-\\d{1,3}[A-Z]?\\b')],ment:/\b(mv cable|\d+\s?kv cable|cables?|feeders?|kcmil|\d\/0\s?awg)\b/gi},
  {cat:'ground',label:'Ground grid and grounding',words:['ground','grounding'],tags:[],ment:/\b(ground grid|grounding electrode|ground rods?|grounding grid|gnd grid|ground bus)\b/gi,site:true},
  {cat:'battery',label:'Batteries and chargers',words:['battery','charger'],tags:[TAGRX('\\bBATT?-?\\d{1,2}\\b'),TAGRX('\\bBC-\\d{1,2}\\b')],ment:/\b(batter(?:y|ies)|battery chargers?|chargers?|125\s?vdc)\b/gi},
  {cat:'ups',label:'UPS',words:['ups'],tags:[TAGRX('\\bUPS[- ]?\\d{1,2}[A-Z]?\\b')],ment:/\b(ups|uninterruptible)\b/g},
  {cat:'ats',label:'Automatic transfer switches (ATS)',words:['ats','transfer'],tags:[TAGRX('\\bATS[- ]?\\d{1,2}[A-Z]?\\b')],ment:/\b(ats|transfer switch(?:es)?)\b/gi},
  {cat:'generator',label:'Generators',words:['generator'],tags:[TAGRX('\\b(?:GEN|EG)-?\\d{1,2}\\b')],ment:/\b(generators?|genset)\b/gi},
  {cat:'arrester',label:'Surge arresters',words:['arrester','surge'],tags:[TAGRX('\\b(?:SA|LA)-\\d{1,2}\\b')],ment:/\b(surge arresters?|lightning arresters?|arresters?|tvss|spd)\b/gi},
  {cat:'capacitor',label:'Capacitors',words:['capacitor'],tags:[TAGRX('\\bCAP-?\\d{1,2}\\b')],ment:/\b(capacitor banks?|capacitors?|kvar)\b/gi},
  {cat:'meter',label:'Meters',words:['meter','metering'],tags:[TAGRX('\\b(?:PM|MTR)-\\d{1,2}\\b')],ment:/\b(meters?|metering|power meter|revenue meter)\b/gi},
  {cat:'busduct',label:'Bus duct',words:['bus duct','busway','bus'],tags:[],ment:/\b(bus ?duct|busway)\b/gi}];
 const normTag=t=>String(t).toUpperCase().replace(/\s+/g,'').replace(/^(?:XFMR|XFR|TR|T)-?(?=\d)/,'TX-').replace(/^52-?(?=[A-Z0-9])/,'52-').replace(/^(52|CB|MCCB|ACB|VCB|BKR|BRKR|TX|XFMR|XFR|TR|SWGR|SWG|SWBD|SB|MCC|DS|DISC|FDS|NFDS|SW|FU|CT|CTS|PT|VT|FDR|FEEDER|CBL|BAT|BATT|BC|UPS|ATS|GEN|EG|SA|LA|CAP|PM|MTR|SEL)-?0*(?=\d)/,'$1-');
 const alnum=x=>String(x).toUpperCase().replace(/[^A-Z0-9]/g,'');
 const pgKey=p=>(p.file?p.file+' p':'p')+p.page;
 function parsePrints(pages){/* pages: [{page:1, text:'...', file:'name', ocr:bool, low:['words OCR was unsure about']}] */
  const R={};
  for(const p of pages){let T=String(p.text||'').replace(/[–—]/g,'-');if(p.ocr)T=T.replace(/\b(52|CB|DS|SW|TX|PT|VT|SEL|SWGR|SWBD|FDR|MCC|SA)[:.;_](?=[A-Z]?\d)/gi,'$1-');const K=pgKey(p);const low=(p.low||[]).map(alnum).filter(w=>w.length>=2);
   const unsure=raw=>{if(!p.ocr)return false;const a=alnum(raw);return !!a&&low.some(w=>a.includes(w)||w.includes(a))};
   for(const c of PCAT){const it=R[c.cat]||(R[c.cat]={cat:c.cat,label:c.label,tags:{},pages:new Set(),occ:{},ansi:new Set(),mentions:0});
    let hit=false;
    for(const rx of c.tags){rx.lastIndex=0;let m;while((m=rx.exec(T))){const t=normTag(m[0]);const u=unsure(m[0]);
      if(c.cat==='relay'){(it.occ[K]=it.occ[K]||[]).push({n:t,u})}else{const e=it.tags[t]=it.tags[t]||{};e[K]=(K in e)?(e[K]&&u):u}hit=true}}
    if(c.ratio){c.ratio.lastIndex=0;const ms=T.match(c.ratio)||[];if(ms.length){const list=ms.map(r=>({n:c.cat.toUpperCase()+' '+r.replace(/\s+/g,'').replace(/A$/i,'').toUpperCase(),u:unsure(r)}));if(list.length>((it.occ[K]||[]).length))it.occ[K]=list;hit=true}}
    c.ment.lastIndex=0;const mm=T.match(c.ment)||[];if(mm.length){it.mentions+=mm.length;hit=true}
    if(c.ansi&&/relay|device|ansi|sel|multilin|protect/i.test(T)){c.ansi.lastIndex=0;(T.match(c.ansi)||[]).forEach(a=>it.ansi.add(a))}
    if(hit)it.pages.add(K)}}
  const out=[];
  for(const c of PCAT){const it=R[c.cat];if(!it||!it.pages.size)continue;
   const names=Object.keys(it.tags);/* first seen order, as on the prints */
   let count=null,basis='',tags=[];
   if(c.site){count=1;basis='site'}
   else if(names.length){tags=names.slice(0,80).map(n=>({n,pg:Object.keys(it.tags[n]),u:Object.values(it.tags[n]).every(Boolean)}));count=names.length;basis='tags'}
   else if(Object.keys(it.occ).length){const best=Object.keys(it.occ).sort((a,b)=>it.occ[b].length-it.occ[a].length)[0];tags=it.occ[best].slice(0,80).map(o=>({n:o.n,pg:[best],u:o.u}));count=it.occ[best].length;basis=c.cat==='relay'?'relay models on one sheet':'ratings on one sheet'}
   if(c.cat==='relay'&&!tags.length&&!it.mentions&&!it.ansi.size)continue;
   if(count==null&&it.mentions<1)continue;
   out.push({cat:c.cat,label:c.label,count,basis,tags,pages:[...it.pages].slice(0,40),ansi:[...it.ansi].slice(0,20),mentions:it.mentions})}
  return out}
 /* ---------- tag names under estimate lines ---------- */
 const tagsOf=l=>Array.isArray(l&&l.tags)?l.tags:[];
 const pgFile=k=>(/^(.*?)\s?p\d+$/.exec(k)||[])[1]||'';
 const multiFile=l=>new Set(tagsOf(l).flatMap(t=>(t.pg||[]).map(pgFile))).size>1;
 const pgShort=(keys,multi)=>[...new Set((keys||[]).map(k=>{const m=/^(.*?)\s?p(\d+)$/.exec(k);if(!m)return String(k);return (multi&&m[1]?m[1]+' ':'')+'p'+m[2]}))].join(', ');
 const tagLabel=(t,multi)=>t.n+' ('+[pgShort(t.pg,multi)||'added by hand',t.u?'check':''].filter(Boolean).join(', ')+')';
 const tagsText=l=>{const m=multiFile(l);return tagsOf(l).map(t=>tagLabel(t,m)).join('; ')};
 const cleanTag=t=>({n:noDollars(t.n).slice(0,40),pg:(t.pg||[]).map(x=>String(x).slice(0,80)).slice(0,10),u:!!t.u});
 /* qty follows the tag count when tags exist, unless the user set qty by hand (qty_manual) */
 function syncQty(l){if(tagsOf(l).length&&!l.qty_manual)l.qty=tagsOf(l).length;return l}
 function attachTags(l,row){l.cat=row.cat;l.tags=(row.tags||[]).map(cleanTag);l.print_count=row.count;l.qty_manual=false;if(l.tags.length){if((+l.qty||0)!==l.tags.length&&(+l.qty||0)>0)l.qty_manual=true;else l.qty=l.tags.length}return l}
 const catOf=c=>PCAT.find(x=>x.cat===c);
 function lineHasCat(text,cat){const c=catOf(cat);if(!c)return false;if(cat==='transformer')text=String(text||'').replace(/\b(current|potential|voltage|instrument)\s+transformers?\b|\((cts?|pts?|vts?)[^)]*\)/gi,' ');const T=new Set(toks(text));const low=' '+String(text||'').toLowerCase()+' ';
  return c.words.some(w=>w.includes(' ')?low.includes(' '+w+' ')||low.includes(w):T.has(w))}
 const scopeCats=text=>text?PCAT.filter(c=>lineHasCat(text,c.cat)).map(c=>c.cat):[];
 function comparePrints(items,lines,scopeCatsList,ignored){const SC=new Set(scopeCatsList||[]);const ig=new Set(ignored||[]);const res={misses:[],covered:[],ignored:[]};
  for(const it of items){const L=(lines||[]).filter(l=>lineHasCat(l.task+' '+(l.source||''),it.cat));const qty=L.reduce((s,l)=>s+(+l.qty||0),0);
   const inScope=SC.has(it.cat);
   const row={...it,quoteQty:qty,lines:L.map(l=>l.task).slice(0,4),matchLines:L,inScope};
   if(ig.has(it.cat)){res.ignored.push(row);continue}
   if(!L.length){row.why=inScope?'on the prints and in the scope text, but no estimate line':'on the prints, no estimate line';res.misses.push(row)}
   else if(it.count!=null&&!/site/.test(it.basis)&&it.count>qty){row.why=`prints show ${it.count}, estimate has ${qty}`;res.misses.push(row)}
   else res.covered.push(row)}
  return res}
 function stdForCat(cat,label,std){const m=matchStd(label,std);if(m.std)return {std:m.std};
  const c=catOf(cat);if(!c)return {none:true};const rows=(std||[]).filter(s=>lineHasCat(s.task+' '+(s.keywords||[]).join(' '),cat));
  if(rows.length===1)return {std:rows[0]};if(rows.length>1)return {ambiguous:rows.map(r=>r.task)};return {none:true}}
 function lineFromPrint(row,std){/* ONE line with the count, tag names listed under it. If other lines already hold some of the tags, only the unattached ones go on the new line. */
  const used=new Set((row.matchLines||[]).flatMap(l=>tagsOf(l).map(t=>t.n)));const fresh=(row.tags||[]).filter(t=>!used.has(t.n));
  const hasLines=(row.matchLines||[]).length>0;let qty,tags;
  if(fresh.length&&(row.tags||[]).length){tags=fresh.map(cleanTag);qty=tags.length}
  else{tags=[];qty=row.count==null?1:Math.max(1,hasLines?row.count-(row.quoteQty||0):row.count)}
  const l={task:row.label,source:'from prints: '+pgShort(row.pages,false),qty,unit:'each',per:{reg:null,ot:null,tr:null,sr:null},std:null,match:'manual',flag:row.count==null?'count not clear on prints, set to 1':'',cat:row.cat,tags,print_count:row.count,qty_manual:false};
  if(catOf(row.cat)&&catOf(row.cat).site)l.unit='site';
  const m=stdForCat(row.cat,row.label,std);
  if(m.std){l.per={reg:+m.std.regular_hours||0,ot:null,tr:null,sr:+m.std.setup_report_hours||0};l.std={id:m.std.id||'',task:m.std.task,unit:m.std.unit||'each'};l.unit=m.std.unit||l.unit;l.match='standard';applyRates(l,m.std)}
  else l.flag=[l.flag,m.ambiguous?'no standard hours (more than one match: '+m.ambiguous.slice(0,3).join(', ')+')':'no standard hours match, enter by hand'].filter(Boolean).join('; ');
  return l}
 /* tags go onto existing lines that match one category only and hold no tags yet */
 function autoAttach(lines,items){let n=0;const hasItem=new Set(items.filter(i=>(i.tags||[]).length).map(i=>i.cat));
  for(const it of items){if(!(it.tags||[]).length)continue;
   const L=(lines||[]).filter(l=>!tagsOf(l).length&&(!l.cat||l.cat===it.cat)&&lineHasCat(l.task+' '+(l.source||''),it.cat)&&PCAT.filter(c=>lineHasCat(l.task+' '+(l.source||''),c.cat)).length===1);
   if(L.length===1&&!(lines||[]).some(l=>l.cat===it.cat&&tagsOf(l).length)){attachTags(L[0],it);n++}}
  return n}
 /* ---------- rates and amounts (admin only) ----------
    line.rate = {hourly, ot, travel, unit_price} copied from the matched master sheet row (a value the user typed on the line sets edited:true and is kept).
    Amount = qty x (reg hrs x hourly rate + setup/report hrs x hourly rate + OT hrs x OT rate + travel hrs x travel rate) + qty x unit price.
    OT rate and travel rate default to the hourly rate when the sheet has no separate one. Blank hours count as 0. */
 const RK=['hourly','ot','travel','unit_price'];
 const numOrNull=v=>v==null||v===''||isNaN(+v)?null:+v;
 function applyRates(l,s){if(l.rate&&l.rate.edited)return l;const r={hourly:numOrNull(s.hourly_rate),ot:numOrNull(s.ot_rate),travel:numOrNull(s.travel_rate),unit_price:numOrNull(s.unit_price)};
  if(RK.some(k=>r[k]!=null))l.rate=r;else if(l.rate)delete l.rate;return l}
 const hasRate=l=>!!l.rate&&RK.some(k=>numOrNull(l.rate[k])!=null);
 const anyRates=lines=>(lines||[]).some(hasRate);
 function lineAmount(l){if(!hasRate(l))return null;const q=+l.qty||0,p=l.per||{},r=l.rate||{};const h=k=>p[k]==null||p[k]===''?0:+p[k]||0;
  const hr=numOrNull(r.hourly),otr=numOrNull(r.ot)??hr,trr=numOrNull(r.travel)??hr,up=numOrNull(r.unit_price);
  let a=0;if(hr!=null)a+=h('reg')*hr+h('sr')*hr;if(otr!=null)a+=h('ot')*otr;if(trr!=null)a+=h('tr')*trr;if(up!=null)a+=q*up;
  return r2((hr!=null?q*(h('reg')*hr+h('sr')*hr):0)+(otr!=null?q*h('ot')*otr:0)+(trr!=null?q*h('tr')*trr:0)+(up!=null?q*up:0))}
 const money=n=>n==null||n===''?'':'$'+(+n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 return {parseScope,qtyOf,parseMaster,matchStd,fill,totals,lineTotal,docxText,toks,noDollars,r2,parsePrints,comparePrints,lineFromPrint,lineHasCat,scopeCats,PCAT,tagsOf,tagsText,tagLabel,pgShort,multiFile,syncQty,attachTags,autoAttach,cleanTag,rateKind,applyRates,hasRate,anyRates,lineAmount,money,numOrNull};
})();
if(typeof module!=='undefined')module.exports=EstCore;

/* ---------- browser UI ---------- */
const Estimates=(typeof window==='undefined')?null:(()=>{
 const E=EstCore;const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const say=t=>{if(typeof toast==='function')toast(t)};const h2=n=>n==null||n===''?'':String(E.r2(n));
 const ts=()=>new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');const safe=n=>String(n||'file').replace(/[^A-Za-z0-9._-]+/g,'_').slice(-80);
 const ext=n=>((/\.([a-z0-9]+)$/i.exec(n||'')||[])[1]||'').toLowerCase();
 const dCT=t=>t?new Date(t).toLocaleDateString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric'}):'';
 const tCT=t=>t?new Date(t).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' CT':'';
 const NOTE='Upload your master hours sheet here so estimates fill in regular and setup and report hours automatically. The master sheet can include rates or prices, and estimates will total them.';
 const PHONE=()=>matchMedia('(max-width:760px)').matches||(navigator.deviceMemory&&navigator.deviceMemory<=4);
 const LIM=()=>PHONE()?{pages:25,ocr:4,px:2000}:{pages:60,ocr:12,px:2600};
 let sheet=null,std=[],cur=null,pending=[],pendingPrints=[],jobsFn=()=>[],filter='',scopeText='';
 let st={s:'idle',at:null,msg:''},timer=null,saving=false,again=false,boxRef=null,progress='';
 async function fileText(f){const e=ext(f.name),buf=await f.arrayBuffer();
  if(e==='txt')return new TextDecoder().decode(buf);
  if(e==='pdf'){const t=await Intake.pdfText(buf);if(t.replace(/\s/g,'').length<40)throw new Error('no text in this PDF (scan or image); add lines by hand');return t}
  if(e==='docx')return E.docxText(buf);
  if(['xlsx','xls','csv'].includes(e)){const X=await Intake.xlsx();const wb=e==='csv'?X.read(new TextDecoder().decode(buf),{type:'string'}):X.read(buf,{type:'array'});
   return wb.SheetNames.map(n=>X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''}).map(r=>r.filter(c=>String(c).trim()).join(' ')).join('\n')).join('\n')}
  throw new Error('unsupported type (use pdf, docx, xlsx, csv or txt)')}
 /* ---------- prints reading: pdf text layer first, OCR (tesseract.js, self hosted) for scans and images ---------- */
 let TW=null;const abs=p=>new URL(p,location.href).href;
 const loadScript=src=>new Promise((ok,no)=>{if(window.Tesseract)return ok();const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>no(new Error('could not load the OCR reader'));document.head.append(s)});
 async function ocrWorker(){if(TW)return TW;await loadScript(abs('vendor/tesseract/tesseract.min.js'));
  TW=await Tesseract.createWorker('eng',1,{workerPath:abs('vendor/tesseract/worker.min.js'),corePath:abs('vendor/tesseract/core'),langPath:abs('vendor/tesseract/lang'),workerBlobURL:false,gzip:true});
  await TW.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',user_defined_dpi:'200'});return TW}
 async function ocrEnd(){if(TW){try{await TW.terminate()}catch(e){}TW=null}}
 async function ocrCanvas(cv){const w=await ocrWorker();const r=await w.recognize(cv,{},{blocks:true,text:true});const d=(r&&r.data)||{};let words=d.words||[];
  if(!words.length&&d.blocks)for(const b of d.blocks)for(const p of (b.paragraphs||[]))for(const l of (p.lines||[]))for(const x of (l.words||[]))words.push(x);
  return {text:d.text||'',low:words.filter(x=>x&&x.text&&x.confidence<80).map(x=>String(x.text).slice(0,40)).slice(0,400)}}
 const fitCanvas=(w,h,max)=>{const k=Math.min(1,max/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));return [c,k]};
 async function readPrint(f,prog,budget){const e=ext(f.name),L=LIM(),out={name:f.name.slice(0,200),pages:[],ocr:[],skipped:[],note:''};const tag=f.name.replace(/\.[a-z0-9]+$/i,'').slice(0,40);
  if(e==='pdf'){const P=await Intake.pdfjs();const doc=await P.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,disableFontFace:true}).promise;
   const n=Math.min(doc.numPages,L.pages);if(doc.numPages>n)out.note=`Read the first ${n} of ${doc.numPages} pages.`;
   for(let i=1;i<=n;i++){prog(`${f.name}: page ${i} of ${n}, reading text`);const pg=await doc.getPage(i);const tc=await pg.getTextContent();const rows={};
    tc.items.forEach(t=>{const y=Math.round(t.transform[5]/3);(rows[y]=rows[y]||[]).push(t)});
    let low=[],isOcr=false;let text=Object.keys(rows).sort((a,b)=>b-a).map(y=>rows[y].sort((a,b)=>a.transform[4]-b.transform[4]).map(t=>t.str).join('  ')).join('\n');
    if(text.replace(/\s/g,'').length<40){if(budget.ocr>0){budget.ocr--;prog(`${f.name}: page ${i} of ${n}, no text layer, running OCR (slow)`);
      const vp=pg.getViewport({scale:1});const sc=Math.min(4,L.px/Math.max(vp.width,vp.height));const v2=pg.getViewport({scale:sc});const [cv]=fitCanvas(v2.width,v2.height,L.px);
      await pg.render({canvasContext:cv.getContext('2d'),viewport:pg.getViewport({scale:sc*Math.min(1,cv.width/v2.width)})}).promise;const o=await ocrCanvas(cv);text=o.text;low=o.low;isOcr=true;out.ocr.push(i);cv.width=cv.height=1}
     else out.skipped.push(i)}
    out.pages.push({page:i,text,file:tag,ocr:isOcr,low});pg.cleanup()}
   await doc.destroy()}
  else if(['png','jpg','jpeg','webp'].includes(e)){if(budget.ocr<=0){out.skipped.push(1);return out}budget.ocr--;prog(`${f.name}: running OCR (slow)`);
   const bm=await createImageBitmap(f);const [cv]=fitCanvas(bm.width,bm.height,L.px);cv.getContext('2d').drawImage(bm,0,0,cv.width,cv.height);bm.close&&bm.close();
   const o=await ocrCanvas(cv);out.pages.push({page:1,text:o.text,file:tag,ocr:true,low:o.low});out.ocr.push(1);cv.width=cv.height=1}
  else throw new Error('use PDF, PNG, JPG or WEBP prints');
  return out}
 function mergeItems(files){const M={};
  for(const f of files)for(const it of (f.items||[])){
   const tg=(it.tags||[]).map(t=>typeof t==='string'?{n:t,pg:(it.tagPages||{})[t]||[],u:false}:t);
   const m=M[it.cat]||(M[it.cat]={cat:it.cat,label:it.label,tags:[],pages:[],ansi:[],count:null,basis:it.basis,mentions:0,_named:false,_occ:null,_cnt:null});
   if(it.basis==='tags'){for(const t of tg){const ex=m.tags.find(x=>x.n===t.n);if(ex){ex.pg=[...new Set([...ex.pg,...(t.pg||[])])];ex.u=ex.u&&!!t.u}else m.tags.push({n:t.n,pg:[...(t.pg||[])],u:!!t.u})}m._named=true}
   else{if(tg.length&&(!m._occ||tg.length>m._occ.length)){m._occ=tg.map(x=>({n:x.n,pg:[...(x.pg||[])],u:!!x.u}));m.basis=it.basis}if(it.count!=null)m._cnt=Math.max(m._cnt||0,it.count);if(!m._named&&!m._occ)m.basis=it.basis}
   m.pages=[...new Set([...m.pages,...(it.pages||[])])];m.ansi=[...new Set([...m.ansi,...(it.ansi||[])])];m.mentions+=it.mentions||0}
  for(const m of Object.values(M)){if(m._named){m.count=m.tags.length;m.basis='tags'}
   else if(m._occ){m.tags=m._occ;m.count=m._occ.length}else m.count=m._cnt;delete m._named;delete m._occ;delete m._cnt}
  return Object.values(M).sort((a,b)=>E.PCAT.findIndex(c=>c.cat===a.cat)-E.PCAT.findIndex(c=>c.cat===b.cat))}
 const blankLine=()=>({id:Math.random().toString(36).slice(2),task:'',source:'added by hand',qty:1,unit:'each',per:{reg:null,ot:null,tr:null,sr:null},std:null,match:'manual',flag:''});
 function newEst(job){return {id:null,name:'',job_name:job||'',status:'draft',notes:'',lines:[],scope_files:[],prints_check:{},standard_sheet_id:sheet&&sheet.id||null}}
 async function loadSheet(){sheet=await Auth.est.sheet();std=sheet?await Auth.est.std(sheet.id):[]}
 async function view(app){app.insertAdjacentHTML('beforeend',`<div class="estnote">${esc(NOTE)}</div><div class="estbox"><p class="s">Loading…</p></div>`);const box=app.querySelector('.estbox');boxRef=box;
  if(!Auth.live){box.innerHTML='<p class="warn">Needs the live site (Supabase).</p>';return}
  try{await loadSheet()}catch(e){box.innerHTML=`<p class="warn">Could not load estimates: ${esc(e.message)}</p>`;return}
  cur?editor(box):list(box)}
 const prep=q=>{q.lines=(q.lines||[]).map(l=>({id:Math.random().toString(36).slice(2),...l}));q.prints_check=q.prints_check||{};return q};
 async function open(id){cur=prep(await Auth.est.get(id));pending=[];pendingPrints=[];scopeText='';st={s:'saved',at:cur.updated_at,msg:''}}
 function startFor(job){cur=newEst(job);pending=[];pendingPrints=[];scopeText='';st={s:'idle',at:null,msg:''}}
 /* ---------- list + master sheet ---------- */
 async function list(box){let Q=[];try{Q=await Auth.est.list()}catch(e){say('Failed: '+e.message)}
  box.innerHTML=`<div class="hr-tools"><button type="button" id="es_new">New estimate</button></div>
   <h2>Estimate list (${Q.length})</h2>${Q.length?`<label class="fl q"><span>Search by estimate name or job</span><input id="es_q" type="search" value="${esc(filter)}" placeholder="Type a job or estimate name"></label>
   <div class="tw"><table class="estlist"><thead><tr><th>Estimate</th><th>Job</th><th>Created by</th><th>Last edited</th><th>Total hours</th><th></th></tr></thead><tbody></tbody></table></div><p class="s" id="es_none" hidden>No estimates match that search.</p>`:'<p class="s">No estimates yet.</p>'}
   <h2>Master hours sheet</h2><div id="es_sheet"></div>`;
  box.querySelector('#es_new').onclick=()=>{startFor('');editor(box)};
  const tb=box.querySelector('.estlist tbody');
  const draw=()=>{if(!tb)return;const f=filter.trim().toLowerCase();const R=Q.filter(q=>!f||(q.name+' '+q.job_name).toLowerCase().includes(f));
   tb.innerHTML=R.map(q=>`<tr data-id="${q.id}"><td data-l="Estimate"><b>${esc(q.name)}</b>${q.status==='final'?' <span class="pill green">final</span>':''}</td><td data-l="Job">${esc(q.job_name||'none')}</td><td data-l="Created by">${esc(q.author_name)}</td><td data-l="Last edited">${esc(q.last_edited_name||q.author_name)}, ${esc(tCT(q.updated_at))}</td><td data-l="Total hours"><b>${h2((q.totals||{}).total||0)}</b></td><td><span class="row"><button type="button" class="sec sm es_open">Open</button><button type="button" class="sec sm danger es_del">Delete</button></span></td></tr>`).join('');
   box.querySelector('#es_none').hidden=!!R.length;
   tb.querySelectorAll('tr[data-id]').forEach(tr=>{tr.querySelector('.es_open').onclick=async()=>{try{await open(tr.dataset.id);editor(box)}catch(e){say('Failed: '+e.message)}};
    tr.querySelector('.es_del').onclick=async()=>{if(!confirm('Delete this estimate?'))return;try{await Auth.est.del(tr.dataset.id);list(box)}catch(e){say('Failed: '+e.message)}}})};
  draw();const qi=box.querySelector('#es_q');if(qi)qi.oninput=()=>{filter=qi.value;draw()};
  sheetBox(box.querySelector('#es_sheet'))}
 const keptRateCols=p=>Object.entries(p.rate_cols||{}).filter(([k])=>(p.rows||[]).some(r=>r[k]!=null&&r[k]!=='')).map(([,h])=>h);
 function sheetBox(el){let prev=null,prevFile=null;
  const draw=()=>{el.innerHTML=`<p class="s">${sheet?`Current: <b>${esc(sheet.file_name)}</b>, ${sheet.row_count} tasks, uploaded by ${esc(sheet.uploaded_by_name)} on ${esc(dCT(sheet.uploaded_at))}. A new upload replaces it; saved estimates keep their hours.`:'No master sheet yet. Estimates work with hours entered by hand.'}</p>
    <div class="dropz es_dz" tabindex="0" role="button"><b>Drop the master hours sheet</b><span>xlsx or csv: a Task column and an Hours column (optional OT, Travel, Setup/Report, Unit, Keywords, Category, rates or prices). Rate and price columns are kept and shown in estimates.</span><input type="file" accept=".xlsx,.xls,.csv" hidden></div>
    ${prev?`<div class="icard"><div class="ihead"><b>${esc(prevFile.name)}</b><span class="pill green">${prev.rows.length} tasks</span></div>
      ${prev.dropped.length?`<p class="s ok">Ignored and never saved: ${esc(prev.dropped.join(', '))}</p>`:''}${keptRateCols(prev).length?`<p class="s ok">Rate and price columns kept: ${esc(keptRateCols(prev).join(', '))}</p>`:''}<p class="s">OT and Travel hours are left for you to enter on each estimate.</p>${prev.notes.length?`<p class="s">${prev.notes.map(esc).join('<br>')}</p>`:''}
      ${stdTable(prev.rows)}<div class="row ibtns"><button type="button" id="es_sheet_save">Save and replace the master sheet</button><button type="button" class="sec" id="es_sheet_cancel">Cancel</button></div></div>`:''}
    ${sheet&&std.length&&!prev?`<details class="fold"><summary>Standard hours (${std.length})</summary>${stdTable(std)}</details>`:''}`;
   const dz=el.querySelector('.es_dz'),inp=dz.querySelector('input');dz.onclick=()=>inp.click();dzFx(dz);
   const take=async f=>{if(!f)return;if(!['xlsx','xls','csv'].includes(ext(f.name)))return say('Use an xlsx or csv file');
    try{const X=await Intake.xlsx();const buf=await f.arrayBuffer();const wb=ext(f.name)==='csv'?X.read(new TextDecoder().decode(buf),{type:'string'}):X.read(buf,{type:'array'});
     const p=E.parseMaster(wb.SheetNames.map(n=>({name:n,rows:X.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:null})})));
     if(!p.rows.length)return say('No Task and Hours columns found in that sheet');prev=p;prevFile=f;draw()}catch(e){say('Could not read: '+e.message)}};
   dz.addEventListener('drop',e=>take((e.dataTransfer.files||[])[0]));inp.onchange=()=>take(inp.files[0]);
   const sv=el.querySelector('#es_sheet_save');if(sv)sv.onclick=async()=>{sv.disabled=true;try{const path=Auth.uid+'/'+ts()+'-master-'+safe(prevFile.name);
     await Auth.est.upload(path,prevFile);await Auth.est.replaceSheet(prevFile.name.slice(0,200),path,prev.dropped.map(d=>E.noDollars(d).replace(/[$]/g,'').replace(/\s+/g,' ').trim().slice(0,80)),prev.rows);
     await loadSheet();prev=null;say('Master sheet saved');draw()}catch(e){sv.disabled=false;say('Failed: '+e.message)}};
   const cc=el.querySelector('#es_sheet_cancel');if(cc)cc.onclick=()=>{prev=null;draw()}};
  draw()}
 function dzFx(dz){['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('over')}));['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('over')}))}
 const RC=[['hourly_rate','Rate / hr'],['ot_rate','OT rate / hr'],['travel_rate','Travel rate / hr'],['unit_price','Unit price']];
 const stdTable=rows=>{const rc=RC.filter(([k])=>rows.some(r=>r[k]!=null&&r[k]!==''));return `<div class="tw"><table><thead><tr><th>Category</th><th>Task</th><th>Unit</th><th>Reg</th><th>OT</th><th>Travel</th><th>Setup/report</th>${rc.map(([,l])=>`<th>${l}</th>`).join('')}<th>Keywords</th></tr></thead><tbody>${rows.map(r=>`<tr><td data-l="Category">${esc(r.category)}</td><td data-l="Task">${esc(r.task)}</td><td data-l="Unit">${esc(r.unit)}</td><td data-l="Reg">${h2(r.regular_hours)}</td><td data-l="OT">${h2(r.overtime_hours)}</td><td data-l="Travel">${h2(r.travel_hours)}</td><td data-l="Setup/report">${h2(r.setup_report_hours)}</td>${rc.map(([k,l])=>`<td data-l="${l}">${E.money(r[k])}</td>`).join('')}<td data-l="Keywords" class="s">${esc((r.keywords||[]).join(', '))}</td></tr>`).join('')}</tbody></table></div>`};
 /* ---------- saving: manual button plus autosave about 2 seconds after a change ---------- */
 const stText=()=>st.s==='saving'?'Saving...':st.s==='saved'?'Saved'+(st.at?' '+tCT(st.at):''):st.s==='error'?'Not saved: '+st.msg:st.s==='off'?'Name the estimate to turn on autosave':st.s==='dirty'?'Changes not saved yet':'';
 const paint=()=>{const e=document.getElementById('eq_state');if(e){e.textContent=stText();e.className='s eqstate '+st.s}};
 function dirty(){if(!cur)return;st={s:cur.name?'dirty':'off',at:null,msg:''};paint();clearTimeout(timer);if(cur.name)timer=setTimeout(()=>doSave(true),2000)}
 const printFilesOf=q=>(q.scope_files||[]).filter(f=>f.kind==='prints'),scopeFilesOf=q=>(q.scope_files||[]).filter(f=>f.kind!=='prints');
 async function doSave(auto){const q=cur;if(!q)return;clearTimeout(timer);timer=null;if(!q.name){st={s:'off'};paint();if(!auto)say('Name the estimate first');return false}
  if(saving){again=true;return}saving=true;st={s:'saving'};paint();
  try{for(const [arr,kind] of [[pending,'scope'],[pendingPrints,'prints']]){while(arr.length){const f=arr[0];const path=Auth.uid+'/'+ts()+'-'+(kind==='prints'?'print':'scope')+'-'+safe(f.name);await Auth.est.upload(path,f);
     q.scope_files=[...(q.scope_files||[]),{name:f.name.slice(0,200),path,size:f.size,kind}];(((q.prints_check||{}).files)||[]).forEach(x=>{if(kind==='prints'&&x.name===f.name.slice(0,200)&&!x.path)x.path=path});arr.shift()}}
   const lines=q.lines.map(({id,_new,...l})=>({...l,task:String(l.task??'').trim(),source:String(l.source??'').trim(),...(E.tagsOf(l).length?{tags:E.tagsOf(l).map(E.cleanTag)}:{})}));
   const id=await Auth.est.save({id:q.id||undefined,name:q.name.slice(0,200),job_name:(q.job_name||'').slice(0,200),status:q.status,notes:q.notes||'',lines,totals:E.totals(lines),scope_files:q.scope_files||[],prints_check:q.prints_check||{},standard_sheet_id:q.standard_sheet_id||(sheet&&sheet.id)||null});
   if(cur===q)q.id=id;st={s:'saved',at:new Date().toISOString()};paint();return true}
  catch(e){st={s:'error',msg:e.message};paint();if(!auto)say('Failed: '+e.message);return false}
  finally{saving=false;if(again){again=false;setTimeout(()=>doSave(true),300)}}}
 /* ---------- editor ---------- */
 function tagRow(l,i){if(!Array.isArray(l.tags))return '';const T=E.tagsOf(l),n=T.length,multi=E.multiFile(l),q=+l.qty||0;
  const note=n&&q!==n?`<span class="warnl">Qty is ${esc(q)} but ${n} tag name${n===1?' is':'s are'} listed.</span> <button type="button" class="sec sm tg_sync">Set qty to ${n}</button>`:'';
  return `<tr class="tagrow" data-ti="${i}"><td colspan="14"><div class="tgh s"><b>Tag names (${n})</b>${n?' as read from the prints. Edit, remove or add names. Qty follows the count unless you set it by hand.':' Add the equipment names for this line.'} ${note}</div>
   <div class="tgs">${T.map((t,k)=>`<span class="tg${t.u?' u':''}" data-k="${k}"><input class="tg_n" value="${esc(t.n)}" size="${Math.max(6,Math.min(18,String(t.n).length+1))}" aria-label="Tag name"><i class="tg_p">${esc(E.pgShort(t.pg,multi)||'by hand')}</i>${t.u?'<b class="tg_f" title="The OCR was not sure about this name. Check it against the print, then edit it if needed.">check</b>':''}<button type="button" class="tg_x" aria-label="Remove tag ${esc(t.n)}">×</button></span>`).join('')}
    <span class="tg add"><input class="tg_new" placeholder="Add a tag" size="9" aria-label="New tag name"><button type="button" class="sec sm tg_add">Add</button></span></div></td></tr>`}
 function printsPanel(q){const pc=q.prints_check||{};const files=pc.files||[];if(!files.length)return '';
  const items=mergeItems(files);const R=E.comparePrints(items,q.lines,pc.scope_cats||[],pc.ignored||[]);
  const cnt=r=>r.count==null?'count not clear':String(r.count);
  const missBtns=r=>{const one=r.matchLines.length===1&&r.count!=null;const add=E.lineFromPrint(r,std);
   if(!r.matchLines.length)return '<button type="button" class="sm p_add">Add to estimate</button>';
   return (one?`<button type="button" class="sm p_upd">Update qty to ${esc(r.count)}</button>`:'')+`<button type="button" class="${one?'sec ':''}sm p_add">${one?'Add the other '+esc(add.qty)+' as a new line':'Add to estimate'}</button>`};
  const attachBox=r=>{if(!(r.tags||[]).length||r.matchLines.some(l=>E.tagsOf(l).length))return '';return ` <span class="pcatt" data-cat="${r.cat}"><select class="p_sel" data-plain aria-label="Line to attach the tag names to">${r.matchLines.map((l,k)=>`<option value="${k}">${esc(l.task.slice(0,40))}</option>`).join('')}</select> <button type="button" class="sec sm p_att">Attach ${r.tags.length} tag names</button></span>`};const pg=r=>esc(E.pgShort(r.pages.slice(0,8),new Set(r.pages.map(k=>(/^(.*?)\s?p\d+$/.exec(k)||[])[1]||'')).size>1)+(r.pages.length>8?' and more':''));
  const tagTxt=r=>r.tags&&r.tags.length?`<div class="s">Tag names read: ${esc(r.tags.slice(0,16).map(t=>E.tagLabel(t,E.multiFile({tags:r.tags}))).join('; '))}${r.tags.length>16?' and more':''}</div>`:(r.ansi&&r.ansi.length?`<div class="s">Device numbers seen: ${esc(r.ansi.join(', '))}</div>`:'');
  return `<div class="pchk"><h3>Possible misses (${R.misses.length})</h3>
   <p class="s">These are suggestions to review, not certain. The software read the prints and these items may be missing from the estimate or have a lower quantity. Counts can be wrong, so check the prints before adding.</p>
   ${R.misses.length?R.misses.map(r=>`<div class="icard look pmiss" data-cat="${r.cat}"><div class="ihead"><b>${esc(r.label)}</b><span class="pill amber">On prints: ${esc(cnt(r))}</span></div>
     <p class="s">${esc(r.why)}${r.lines.length?'. Matching lines: '+esc(r.lines.join('; ')):''}</p>${tagTxt(r)}<div class="s">Pages: ${pg(r)}</div>
     <div class="row ibtns">${missBtns(r)}<button type="button" class="sec sm p_ign">Ignore</button></div></div>`).join(''):'<p class="s ok">Nothing looks missing. Still check the prints yourself.</p>'}
   ${R.covered.length?`<details class="fold" open><summary>Covered (${R.covered.length})</summary><ul class="pcov">${R.covered.map(r=>`<li>${esc(r.label)}: prints ${esc(cnt(r))}, estimate ${esc(r.quoteQty)}${attachBox(r)}</li>`).join('')}</ul></details>`:''}
   ${R.ignored.length?`<details class="fold"><summary>Ignored (${R.ignored.length})</summary>${R.ignored.map(r=>`<div class="row" data-cat="${r.cat}">${esc(r.label)} <button type="button" class="sec sm p_unign">Undo</button></div>`).join('')}</details>`:''}
   <p class="s">Read ${files.length} print file(s)${pc.ran_at?' on '+esc(tCT(pc.ran_at)):''}. ${esc(files.map(f=>f.name+': '+f.pages+' page(s)'+(f.ocr&&f.ocr.length?', OCR on '+f.ocr.length:'')+(f.skipped&&f.skipped.length?', '+f.skipped.length+' scanned page(s) skipped (OCR limit)':'')+(f.note?' '+f.note:'')).join('; '))}</p></div>`}
 const DOL=[['hourly','Rate / hr'],['ot','OT rate / hr'],['travel','Travel rate / hr'],['unit_price','Unit price']];
 function dolCols(q){const L=q.lines||[];const has=k=>L.some(l=>l.rate&&E.numOrNull(l.rate[k])!=null)||std.some(x=>E.numOrNull(x[k==='hourly'?'hourly_rate':k==='ot'?'ot_rate':k==='travel'?'travel_rate':'unit_price'])!=null);
  const c=DOL.filter(([k])=>has(k));return c.length||E.anyRates(L)?[...c,['amount','Amount']]:[]}
 const dolTotal=q=>E.r2((q.lines||[]).reduce((s,l)=>s+(E.lineAmount(l)||0),0));
 function editor(box){const q=cur;boxRef=box;const T=E.totals(q.lines);const jobs=jobsFn();const DC=dolCols(q);const DT=dolTotal(q);
  const sf=scopeFilesOf(q),pf=printFilesOf(q);
  box.innerHTML=`<div class="hr-tools"><button type="button" class="sec" id="eq_back">Back to estimates</button><span id="eq_state" class="s eqstate ${st.s}">${esc(stText())}</span></div>
   <h2>${q.id?'Edit estimate':'New estimate'}</h2>${q.id&&q.last_edited_name?`<p class="s">Last edited by ${esc(q.last_edited_name)}, ${esc(tCT(q.updated_at))}</p>`:''}
   <div class="bar"><label class="fl q"><span>Estimate name</span><input id="eq_name" value="${esc(q.name)}" placeholder="e.g. Acme Solar substation testing"></label>
    <label class="fl q"><span>Job</span><input id="eq_job" list="eq_jobs" value="${esc(q.job_name)}" placeholder="Pick a job or type a new one"></label><datalist id="eq_jobs">${jobs.map(j=>`<option value="${esc(j)}">`).join('')}</datalist>
    <label class="fl"><span>Status</span><select id="eq_status" data-plain><option value="draft" ${q.status!=='final'?'selected':''}>Draft</option><option value="final" ${q.status==='final'?'selected':''}>Final</option></select></label></div>
   <div class="dropz eq_dz" tabindex="0" role="button"><b>Drop the job scope</b><span>pdf, docx, xlsx, csv or txt. Line items with quantities are pulled out and matched to the master sheet${sheet?'':' (no master sheet yet, so hours stay blank)'}.</span><input type="file" multiple accept=".pdf,.docx,.xlsx,.xls,.csv,.txt" hidden></div>
   <div id="eq_files" class="s">${[...sf.map(f=>`<a href="#" class="eq_f" data-p="${esc(f.path)}">${esc(f.name)}</a>`),...pending.map(f=>esc(f.name)+' (saved with the estimate)')].join(' · ')}</div>
   <div class="tw"><table class="eqt"><thead><tr><th>Task</th><th>Qty</th><th>Unit</th><th>Reg / unit</th><th>OT / unit</th><th>Travel / unit</th><th>Setup, report / unit</th><th>Total hrs</th>${DC.map(([,l])=>`<th>${l}</th>`).join('')}<th>Match</th><th></th></tr></thead><tbody>
   ${q.lines.map((l,i)=>`<tr data-i="${i}" class="${l.flag?'flagged':''}${l._new?' added':''}"><td data-l="Task"><input class="e_task" value="${esc(l.task)}">${l.source&&l.source!==l.task?`<div class="s">From: ${esc(l.source)}</div>`:''}${Array.isArray(l.tags)?'':'<button type="button" class="lnk tg_start">Add tag names</button>'}</td>
     <td data-l="Qty"><input class="e_qty" type="number" min="0" step="1" value="${esc(l.qty)}"></td><td data-l="Unit"><input class="e_unit" value="${esc(l.unit||'each')}"></td>
     ${['reg','ot','tr','sr'].map(k=>`<td data-l="${{reg:'Reg',ot:'OT',tr:'Travel',sr:'Setup, report'}[k]} / unit"><input class="e_h" data-k="${k}" type="number" min="0" step="0.25" value="${esc((l.per||{})[k]??'')}"></td>`).join('')}
     <td data-l="Total hrs"><b>${h2(E.lineTotal(l))}</b></td>${DC.map(([k,lb])=>k==='amount'?`<td data-l="Amount" class="amt"><b>${E.money(E.lineAmount(l))}</b></td>`:`<td data-l="${lb}"><input class="e_rate" data-k="${k}" type="number" min="0" step="0.01" value="${esc(l.rate&&l.rate[k]!=null?l.rate[k]:'')}"></td>`).join('')}<td data-l="Match" class="s">${l.std?'Standard: '+esc(l.std.task):'Manual'}${l.flag?`<div class="warnl">${esc(l.flag)}</div>`:''}</td>
     <td><button type="button" class="sec sm danger e_rm">Remove</button></td></tr>${tagRow(l,i)}`).join('')||`<tr><td colspan="${10+DC.length}" class="s">No lines yet. Drop a scope or add a line.</td></tr>`}
   </tbody><tfoot><tr><td colspan="3"><b>Totals</b>${T.blank?` <span class="pill amber">${T.blank} line(s) with no hours</span>`:''}</td><td><b>${h2(T.reg)}</b></td><td><b>${h2(T.ot)}</b></td><td><b>${h2(T.tr)}</b></td><td><b>${h2(T.sr)}</b></td><td><b>${h2(T.total)}</b></td>${DC.map(([k])=>k==='amount'?`<td class="amt"><b>${E.money(DT)}</b></td>`:'<td></td>').join('')}<td colspan="2"></td></tr></tfoot></table></div>
   <div class="kpis"><div class="kpi"><b>${h2(T.total)}</b><span>total hours</span></div><div class="kpi"><b>${h2(T.reg)}</b><span>regular</span></div><div class="kpi"><b>${h2(T.ot)}</b><span>overtime</span></div><div class="kpi"><b>${h2(T.tr)}</b><span>travel</span></div><div class="kpi"><b>${h2(T.sr)}</b><span>setup and report</span></div>${DC.length?`<div class="kpi money"><b>${E.money(DT)}</b><span>dollar subtotal</span></div><div class="kpi money"><b>${E.money(DT)}</b><span>grand total</span></div>`:''}</div>
   <details class="fold prints" open><summary>Prints check</summary>
    <div class="dropz ep_dz" tabindex="0" role="button"><b>Drop prints</b><span>One-lines, three-lines, elevations and schedules (PDF, PNG or JPG). The software looks for equipment the estimate may have missed.</span><input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp" hidden></div>
    <div id="ep_prog" class="s">${esc(progress)}</div>
    <div class="s">${pf.map(f=>`<a href="#" class="eq_f" data-p="${esc(f.path)}">${esc(f.name)}</a>`).concat(pendingPrints.map(f=>esc(f.name)+' (saved with the estimate)')).join(' · ')}</div>
    ${printsPanel(q)}</details>
   <label class="fl q"><span>Notes</span><textarea id="eq_notes" rows="2">${esc(q.notes||'')}</textarea></label>
   <div class="row ibtns"><button type="button" class="sec" id="eq_add">Add line</button>${sheet?'<button type="button" class="sec" id="eq_fill">Fill blank lines from master sheet</button>':''}
    <button type="button" id="eq_save">Save estimate</button><button type="button" class="sec" id="eq_pdf">Export PDF</button><button type="button" class="sec" id="eq_xlsx">Export Excel</button><button type="button" class="sec" id="eq_csv">Export CSV</button></div>
   <p class="s">${E.anyRates(q.lines)?'Amounts use the rates on each line. ':''}OT and travel hours are left blank. Fill them in only if a job needs them. Changes save automatically about 2 seconds after you stop editing.</p>`;
  q.lines.forEach(l=>{delete l._new});
  const $=s=>box.querySelector(s);const keep=()=>{q.name=$('#eq_name').value.trim();q.job_name=$('#eq_job').value.trim();q.status=$('#eq_status').value;q.notes=$('#eq_notes').value};
  const changed=()=>{keep();dirty()};
  $('#eq_back').onclick=async()=>{keep();if(timer||st.s==='dirty'){if(q.name)await doSave(true);else if((q.lines.length||pending.length)&&!confirm('This estimate has no name, so it was not saved. Leave anyway?'))return}cur=null;pending=[];pendingPrints=[];list(box)};
  ['#eq_name','#eq_job','#eq_status','#eq_notes'].forEach(s=>$(s).onchange=changed);
  box.querySelectorAll('tr[data-i]').forEach(tr=>{const l=q.lines[+tr.dataset.i];
   tr.querySelector('.e_task').onchange=e=>{l.task=e.target.value.trim();if(!l.std&&sheet){E.fill(l,std)}changed();editor(box)};
   tr.querySelector('.e_qty').onchange=e=>{l.qty=Math.max(0,+e.target.value||0);if(E.tagsOf(l).length)l.qty_manual=l.qty!==E.tagsOf(l).length;l.flag=(l.flag||'').replace(/(quantity not stated|count not clear on prints), set to 1(; )?/,'');changed();editor(box)};
   tr.querySelector('.e_unit').onchange=e=>{l.unit=e.target.value.trim()||'each';changed()};
   tr.querySelectorAll('.e_h').forEach(inp=>inp.onchange=e=>{const v=e.target.value===''?null:Math.max(0,+e.target.value);l.per={...(l.per||{}),[inp.dataset.k]:v};if(l.std){l.match='edited';l.std={...l.std,edited:true}}
    if(['reg','ot','tr','sr'].some(k=>l.per[k]!=null))l.flag=(l.flag||'').replace(/(^|; )no standard hours[^;]*/,'').replace(/^; /,'');changed();editor(box)});
   tr.querySelectorAll('.e_rate').forEach(inp=>inp.onchange=e=>{const v=e.target.value===''?null:Math.max(0,+e.target.value||0);l.rate={...(l.rate||{}),[inp.dataset.k]:v,edited:true};changed();editor(box)});
   tr.querySelector('.e_rm').onclick=()=>{q.lines.splice(+tr.dataset.i,1);changed();editor(box)};
   const ts=tr.querySelector('.tg_start');if(ts)ts.onclick=()=>{keep();l.tags=[];editor(box);const r=box.querySelector(`tr.tagrow[data-ti="${tr.dataset.i}"] .tg_new`);if(r)r.focus()}});
  box.querySelectorAll('tr.tagrow').forEach(tr=>{const l=q.lines[+tr.dataset.ti];const T=l.tags;
   tr.querySelectorAll('.tg').forEach(sp=>{const k=+sp.dataset.k;if(isNaN(k))return;
    sp.querySelector('.tg_n').onchange=e=>{const v=E.noDollars(e.target.value).trim().slice(0,40);if(!v)T.splice(k,1);else{T[k].n=v;T[k].u=false}E.syncQty(l);changed();editor(box)};
    sp.querySelector('.tg_x').onclick=()=>{T.splice(k,1);E.syncQty(l);changed();editor(box)}});
   const add=()=>{const inp=tr.querySelector('.tg_new');const v=E.noDollars(inp.value).trim().slice(0,40);if(!v)return;keep();T.push({n:v,pg:[],u:false});E.syncQty(l);dirty();editor(box);const r=box.querySelector(`tr.tagrow[data-ti="${tr.dataset.ti}"] .tg_new`);if(r)r.focus()};
   tr.querySelector('.tg_add').onclick=add;tr.querySelector('.tg_new').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add()}};
   const sy=tr.querySelector('.tg_sync');if(sy)sy.onclick=()=>{keep();l.qty=T.length;l.qty_manual=false;dirty();editor(box)}});
  $('#eq_add').onclick=()=>{keep();q.lines.push(blankLine());dirty();editor(box);const t=box.querySelectorAll('.e_task');if(t.length)t[t.length-1].focus()};
  const fb=$('#eq_fill');if(fb)fb.onclick=()=>{keep();let n=0;q.lines.forEach(l=>{if(['reg','sr'].every(k=>(l.per||{})[k]==null)){E.fill(l,std);if(l.std)n++}});say(n+' line(s) filled');dirty();editor(box)};
  box.querySelectorAll('.eq_f').forEach(a=>a.onclick=async e=>{e.preventDefault();try{window.open(await Auth.est.fileUrl(a.dataset.p),'_blank','noopener')}catch(x){say('Failed: '+x.message)}});
  const dz=$('.eq_dz'),inp=dz.querySelector('input');dz.onclick=()=>inp.click();dzFx(dz);
  const take=async files=>{keep();let added=0;const bad=[];
   for(const f of files){if(f.size>25e6){bad.push(f.name+': larger than 25 MB');continue}
    try{const t=await fileText(f);scopeText+='\n'+t;const L=E.parseScope(t);L.forEach(x=>{const l={...blankLine(),...x,unit:'each',source:x.source};if(sheet)E.fill(l,std);else l.flag=[l.flag,'no master sheet, enter hours by hand'].filter(Boolean).join('; ');q.lines.push(l);added++});
     pending.push(f);if(!L.length)bad.push(f.name+': no scope line items found; add lines by hand')}catch(e){bad.push(f.name+': '+e.message)}}
   q.prints_check={...(q.prints_check||{}),scope_cats:[...new Set([...((q.prints_check||{}).scope_cats||[]),...E.scopeCats(scopeText)])]};
   const na=E.autoAttach(q.lines,mergeItems((q.prints_check||{}).files||[]));say(added+' line(s) added'+(na?'; tag names attached to '+na:''));dirty();editor(box);if(bad.length)box.querySelector('#eq_files').insertAdjacentHTML('afterend',`<p class="warn">${bad.map(esc).join('<br>')}</p>`)};
  dz.addEventListener('drop',e=>take([...(e.dataTransfer.files||[])]));inp.onchange=()=>{take([...inp.files]);inp.value=''};
  /* prints */
  const pz=$('.ep_dz'),pin=pz.querySelector('input');pz.onclick=()=>pin.click();dzFx(pz);
  const takePrints=async files=>{keep();const bad=[];const budget={ocr:LIM().ocr};const pc=q.prints_check=q.prints_check||{};pc.files=pc.files||[];
   const prog=t=>{progress=t;const e=document.getElementById('ep_prog');if(e)e.textContent=t};
   prog(`Reading ${files.length} print file(s)...`);
   for(const f of files){if(f.size>25e6){bad.push(f.name+': larger than 25 MB');continue}
    try{const r=await readPrint(f,prog,budget);const items=E.parsePrints(r.pages);pc.files=pc.files.filter(x=>x.name!==r.name);
     pc.files.push({name:r.name,pages:r.pages.length,ocr:r.ocr,skipped:r.skipped,note:r.note,items:items.map(i=>({cat:i.cat,label:i.label,count:i.count,basis:i.basis,tags:i.tags,pages:i.pages,ansi:i.ansi,mentions:i.mentions}))});
     pendingPrints=pendingPrints.filter(x=>x.name!==f.name);pendingPrints.push(f);if(!items.length)bad.push(f.name+': no equipment found (try a clearer scan, or the text may be too small)')}
    catch(e){bad.push(f.name+': '+e.message)}}
   await ocrEnd();pc.ran_at=new Date().toISOString();const na=E.autoAttach(q.lines,mergeItems(pc.files));if(na)say('Tag names attached to '+na+' existing line(s)');progress=bad.length?'':'Done reading prints.';dirty();editor(box);
   if(bad.length)box.querySelector('#ep_prog').insertAdjacentHTML('afterend',`<p class="warn">${bad.map(esc).join('<br>')}</p>`)};
  pz.addEventListener('drop',e=>takePrints([...(e.dataTransfer.files||[])]));pin.onchange=()=>{takePrints([...pin.files]);pin.value=''};
  const pcIgn=(cat,on)=>{const pc=q.prints_check;const s=new Set(pc.ignored||[]);on?s.add(cat):s.delete(cat);pc.ignored=[...s];dirty();editor(box)};
  box.querySelectorAll('.pmiss').forEach(c=>{const cat=c.dataset.cat;
   const rowOf=()=>{keep();const items=mergeItems(q.prints_check.files||[]);const R=E.comparePrints(items,q.lines,q.prints_check.scope_cats||[],q.prints_check.ignored||[]);return R.misses.find(r=>r.cat===cat)};
   c.querySelector('.p_add').onclick=()=>{const row=rowOf();if(!row)return;
    const l={...blankLine(),...E.lineFromPrint(row,std),_new:true};q.lines.push(l);q.prints_check.added=[...new Set([...(q.prints_check.added||[]),cat])];say('Added to estimate: '+row.label);dirty();editor(box);
    const tr=box.querySelector('.eqt tr.added');if(tr)tr.scrollIntoView({block:'center'})};
   const up=c.querySelector('.p_upd');if(up)up.onclick=()=>{const row=rowOf();if(!row)return;const l=row.matchLines[0];if(!E.tagsOf(l).length&&(row.tags||[]).length)E.attachTags(l,row);
    l.cat=row.cat;l.print_count=row.count;l.qty=row.count;l.qty_manual=E.tagsOf(l).length>0&&E.tagsOf(l).length!==row.count;l._new=true;say('Qty updated to '+row.count+': '+row.label);dirty();editor(box)};
   c.querySelector('.p_ign').onclick=()=>pcIgn(cat,true)});
  box.querySelectorAll('.p_att').forEach(b=>b.onclick=()=>{keep();const sp=b.closest('.pcatt'),cat=sp.dataset.cat;const items=mergeItems(q.prints_check.files||[]);const R=E.comparePrints(items,q.lines,q.prints_check.scope_cats||[],q.prints_check.ignored||[]);
   const row=[...R.misses,...R.covered,...R.ignored].find(r=>r.cat===cat);if(!row)return;const l=row.matchLines[+sp.querySelector('.p_sel').value||0];if(!l)return;E.attachTags(l,row);l._new=true;say('Tag names attached: '+row.label);dirty();editor(box)});
  box.querySelectorAll('.p_unign').forEach(b=>b.onclick=()=>pcIgn(b.closest('[data-cat]').dataset.cat,false));
  $('#eq_save').onclick=async()=>{keep();const b=$('#eq_save');b.disabled=true;const ok=await doSave(false);if(ok){say('Estimate saved');editor(box)}else b.disabled=false};
  const dv=(l,k)=>k==='amount'?(E.lineAmount(l)??''):(l.rate&&l.rate[k]!=null?l.rate[k]:'');
  const rows=()=>q.lines.map(l=>[l.task,l.qty,l.unit||'each',...['reg','ot','tr','sr'].map(k=>(l.per||{})[k]??''),E.lineTotal(l),l.std?'Standard: '+l.std.task:'Manual',l.flag||'',...DC.map(([k])=>k==='amount'?E.money(dv(l,k)):dv(l,k)),E.tagsText(l)]);
  const rowsX=()=>q.lines.flatMap(l=>{const m=E.multiFile(l);return [[l.task,l.qty,l.unit||'each',...['reg','ot','tr','sr'].map(k=>(l.per||{})[k]??''),E.lineTotal(l),l.std?'Standard: '+l.std.task:'Manual',l.flag||'',...DC.map(([k])=>k==='amount'?E.money(dv(l,k)):dv(l,k))],...E.tagsOf(l).map(t=>['      '+t.n,'','','','','','','',E.pgShort(t.pg,m)||'added by hand',t.u?'check this name':''])]});
  const HEAD=['Task','Qty','Unit','Regular hrs per unit','OT hrs per unit','Travel hrs per unit','Setup and report hrs per unit','Total hrs','Match','Flag'];const HEADC=[...HEAD,...DC.map(([,l])=>l),'Tag names (page)'];const HEADX=[...HEAD,...DC.map(([,l])=>l)];
  const dtot=()=>DC.length?['Dollar total',E.money(dolTotal(q))]:[];
  const anyH=k=>q.lines.some(l=>(l.per||{})[k]!=null&&(l.per||{})[k]!=='');
  const tcell=(t,k)=>['ot','tr'].includes(k)&&!anyH(k)?'':t[k];
  const fname=()=>'powerwave_estimate_'+(q.name||'untitled').replace(/[^A-Za-z0-9]+/g,'_').slice(0,60);
  $('#eq_csv').onclick=()=>{keep();const t=E.totals(q.lines);const cq=v=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
   const csv=[['Estimate',q.name],['Job',q.job_name],[],HEADC,...rows(),[],['Totals','','',t.reg,tcell(t,'ot'),tcell(t,'tr'),t.sr,t.total],...(DC.length?[[],dtot()]:[])].map(r=>r.map(cq).join(',')).join('\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=fname()+'.csv';a.click()};
  $('#eq_xlsx').onclick=async()=>{keep();const X=await Intake.xlsx();const t=E.totals(q.lines);
   const ws=X.utils.aoa_to_sheet([[DC.length?'Powerwave Services estimate':'Powerwave Services estimate (hours only)'],['Estimate',q.name],['Job',q.job_name],['Status',q.status],['Date',new Date().toISOString().slice(0,10)],[],HEADX,...rowsX(),[],['Totals','','',t.reg,tcell(t,'ot'),tcell(t,'tr'),t.sr,t.total],...(DC.length?[[],dtot()]:[])]);
   ws['!cols']=[{wch:48},{wch:6},{wch:8},{wch:12},{wch:12},{wch:12},{wch:14},{wch:10},{wch:30},{wch:36}];const wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,'Estimate');X.writeFile(wb,fname()+'.xlsx')};
  $('#eq_pdf').onclick=()=>{keep();const t=E.totals(q.lines);const w=window.open('','_blank');if(!w)return say('Allow pop-ups to export the PDF');
   w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(fname())}</title><style>body{font:12px/1.4 -apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0 0 4px}
    table{border-collapse:collapse;width:100%;margin-top:12px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef2f7}td.n{text-align:right}tfoot td{font-weight:bold}.m{color:#555}tr.tg td{border-top:0;color:#333;font-size:11px}td.ind{padding-left:28px}@page{margin:14mm}</style></head><body>
    <h1>Powerwave Services estimate</h1><div class="m">${esc(q.name)}${q.job_name?' · Job: '+esc(q.job_name):''} · ${esc(q.status)} · ${new Date().toLocaleDateString('en-US')}</div><div class="m">${DC.length?'Admin only. Includes rates and amounts.':'Hours only. No rates on this estimate.'}</div>
    <table><thead><tr><th>Task</th><th>Qty</th><th>Unit</th><th>Reg / unit</th><th>OT / unit</th><th>Travel / unit</th><th>Setup, report / unit</th><th>Total hrs</th>${DC.map(([,l])=>`<th>${l}</th>`).join('')}</tr></thead><tbody>
    ${q.lines.map(l=>`<tr><td>${esc(l.task)}${l.flag?`<div class="m">${esc(l.flag)}</div>`:''}</td><td class="n">${esc(l.qty)}</td><td>${esc(l.unit||'each')}</td>${['reg','ot','tr','sr'].map(k=>`<td class="n">${h2((l.per||{})[k])}</td>`).join('')}<td class="n">${h2(E.lineTotal(l))}</td>${DC.map(([k])=>`<td class="n">${k==='amount'?E.money(E.lineAmount(l)):(l.rate&&l.rate[k]!=null?E.money(l.rate[k]):'')}</td>`).join('')}</tr>${E.tagsOf(l).length?`<tr class="tg"><td colspan="${8+DC.length}" class="ind">Tag names (${E.tagsOf(l).length}): ${esc(E.tagsText(l))}</td></tr>`:''}`).join('')}</tbody>
    <tfoot><tr><td colspan="3">Totals</td><td class="n">${h2(t.reg)}</td><td class="n">${anyH('ot')?h2(t.ot):''}</td><td class="n">${anyH('tr')?h2(t.tr):''}</td><td class="n">${h2(t.sr)}</td><td class="n">${h2(t.total)}</td>${DC.map(([k])=>k==='amount'?`<td class="n">${E.money(dolTotal(q))}</td>`:'<td></td>').join('')}</tr></tfoot></table>
    ${q.notes?`<p><b>Notes:</b> ${esc(q.notes)}</p>`:''}<script>window.onload=()=>setTimeout(()=>window.print(),200)<\/script></body></html>`);w.document.close()}}
 return {view,open,startFor,setJobs:f=>{jobsFn=f},reset:()=>{cur=null;pending=[];pendingPrints=[]},NOTE,_state:()=>({cur,st})};
})();
