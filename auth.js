'use strict';
/* Auth layer: Supabase email+password, roles in public.profiles (admin / user=Tech / software_access=Software Access / pending), enforced by RLS server-side.
   Everyone reads site data via RPC public.site_data_current(); site_data holds no dollar amounts (money lock 2026-12-29).
   Admins load the dollar amounts separately from public.admin_spend (admin_spend.site_money, RLS admin-only). */
const Auth=(()=>{
 const C=window.PW_CONFIG||{};const live=!!(C.SUPABASE_URL&&C.SUPABASE_ANON_KEY);
 const sb=live?window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'pws-auth'}}):null;
 let role=null,email=null,name=null,canHr=false,canIntake=false,uid=null;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const lg=()=>document.getElementById('login');
 function loginHTML(msg){return `<div class="lbox"><h2>Powerwave Services Tracker</h2><p class="s">Company data - sign in to continue.</p>
  <input id="le" type="email" placeholder="Email" autocomplete="username"><input id="lp" type="password" placeholder="Password" autocomplete="current-password">
  <div class="row"><button id="lin">Sign in</button><button class="sec" id="lup">Request access</button><button class="sec" id="lfg">Forgot password</button></div><p class="s" id="lmsg">${esc(msg||'')}</p></div>`}
 function showLogin(msg,resolve){const el=lg();el.hidden=false;el.innerHTML=loginHTML(msg);const v=()=>[el.querySelector('#le').value.trim(),el.querySelector('#lp').value];
  const say=t=>el.querySelector('#lmsg').textContent=t;
  el.querySelector('#lin').onclick=async()=>{const [e,p]=v();const {error}=await sb.auth.signInWithPassword({email:e,password:p});if(error)say(error.message);else{currentPw=p;start().then(resolve)}};
  el.querySelector('#lup').onclick=async()=>{const [e,p]=v();if(p.length<10)return say('Choose a password of 10+ characters.');const {error}=await sb.auth.signUp({email:e,password:p});say(error?error.message:'Account requested. Confirm your email if asked, then an admin must approve you.')};
  el.querySelector('#lfg').onclick=async()=>{const [e]=v();const {error}=await sb.auth.resetPasswordForEmail(e,{redirectTo:location.href.split('#')[0]});say(error?error.message:'Reset email sent.')};}
 let currentPw=null;
 function needsNewPassword(user){return !!(user&&user.user_metadata&&user.user_metadata.must_change_password===true)}
 function showSetPassword(resolve){const el=lg();el.hidden=false;el.innerHTML=`<div class="lbox"><h2>Set a new password</h2>
  <p class="s">You must choose a new password before continuing. Use at least 8 characters, and don't reuse your current password.</p>
  <input id="np1" type="password" placeholder="New password" autocomplete="new-password">
  <input id="np2" type="password" placeholder="Confirm new password" autocomplete="new-password">
  <div class="row"><button id="nsave">Save and continue</button><button class="sec" id="lout">Sign out</button></div>
  <p class="s" id="lmsg"></p></div>`;
  const say=t=>el.querySelector('#lmsg').textContent=t;
  el.querySelector('#lout').onclick=signOut;
  const save=async()=>{const a=el.querySelector('#np1').value,b=el.querySelector('#np2').value;
   if(a.length<8)return say('Use at least 8 characters.');
   if(a!==b)return say('The two passwords do not match.');
   if(currentPw!=null&&a===currentPw)return say('Choose a different password from your current one.');
   const {error}=await sb.auth.updateUser({password:a,data:{must_change_password:false}});
   if(error)return say(error.message);
   currentPw=null;start().then(resolve)};
  el.querySelector('#nsave').onclick=save;
  el.querySelectorAll('#np1,#np2').forEach(i=>i.addEventListener('keydown',e=>{if(e.key==='Enter')save()}));}
 async function start(){
  if(!live){if(C.LOCAL_DEV){role='admin';email='local-dev';document.getElementById('banner').innerHTML='<div class="warn">LOCAL DEV MODE: no login, data read from ./data/site_data.json. Never host this build.</div>';
    const r=await fetch('data/site_data.json',{cache:'no-store'});return r.json()}
   lg().hidden=false;lg().innerHTML='<div class="lbox"><h2>Not configured</h2><p>Set SUPABASE_URL and SUPABASE_ANON_KEY in config.js.</p></div>';return new Promise(()=>{})}
  const {data:{session}}=await sb.auth.getSession();
  if(!session)return new Promise(res=>showLogin('',res));
  email=session.user.email;
  let user=session.user;
  try{const r=await sb.auth.getUser();if(r.data&&r.data.user)user=r.data.user}catch(e){}
  if(needsNewPassword(user))return new Promise(res=>showSetPassword(res));
  uid=session.user.id;let {data:p,error:pe}=await sb.from('profiles').select('role,name,can_hr,can_intake').eq('id',uid).maybeSingle();if(pe)({data:p}=await sb.from('profiles').select('role,name,can_hr').eq('id',uid).maybeSingle());role=p?p.role:'pending';name=p&&p.name;canHr=!!(p&&p.can_hr);canIntake=!!(p&&p.can_intake);
  if(role!=='admin'&&role!=='user'&&role!=='software_access'){lg().hidden=false;lg().innerHTML=`<div class="lbox"><h2>Waiting for approval</h2><p>Signed in as <b>${esc(email)}</b>. An admin must approve your account before you can see any data.</p><div class="row"><button id="lchk">Check again</button><button class="sec" id="lout">Sign out</button></div></div>`;
   return new Promise(res=>{lg().querySelector('#lchk').onclick=()=>start().then(res);lg().querySelector('#lout').onclick=signOut})}
  const {data,error}=await sb.rpc('site_data_current');
  if(error||!data){lg().hidden=false;lg().innerHTML=`<div class="lbox"><h2>No data</h2><p>${esc(error?error.message:'Nothing published yet (run publish_data.py).')}</p></div>`;return new Promise(()=>{})}
  lg().hidden=true;return data}
 async function signOut(){if(sb)await sb.auth.signOut();location.reload()}
 /* Admin actions go through the admin-users Edge Function (service role stays server-side; it re-checks admin role). */
 async function admin(action,body={}){const {data,error}=await sb.functions.invoke('admin-users',{body:{action,...body}});
  if(error){let m=error.message;try{m=(await error.context.json()).error||m}catch(e){}throw new Error(m)}if(data&&data.error)throw new Error(data.error);return data}
 async function changePw(p){if(p.length<10)throw new Error('Password must be 10+ characters');const {error}=await sb.auth.updateUser({password:p});if(error)throw error}
 /* Short-lived signed URL for a PDF in the PRIVATE 'order-pdfs' bucket (storage RLS: admin SELECT only — PDFs contain prices). */
 async function pdfUrl(name){if(role!=='admin')throw new Error('PDFs are admin-only');const {data,error}=await sb.storage.from('order-pdfs').createSignedUrl(name,600);if(error)throw error;return data.signedUrl}
 async function certUrl(path){const {data,error}=await sb.functions.invoke('cert-url',{body:{path}});if(error){let m=error.message;try{m=(await error.context.json()).error||m}catch(e){}throw new Error(m)}if(data&&data.error)throw new Error(data.error);if(!data||!data.url)throw new Error('No cert URL');return data.url}
 /* Person colors (table person_colors: authenticated read, admin write) */
 async function colors(){if(!sb)return [];const {data,error}=await sb.from('person_colors').select('name,color,aliases').order('name');if(error)throw error;return data||[]}
 async function saveColor(row){const {error}=await sb.from('person_colors').upsert({...row,updated_at:new Date().toISOString()});if(error)throw error}
 async function delColor(name){const {error}=await sb.from('person_colors').delete().eq('name',name);if(error)throw error}
 /* Order PDF index straight from the bucket (so new uploads show without a data rebuild); admin upload (storage RLS: admin insert/update). */
 async function pdfList(){if(!sb||role!=='admin')return null;const out=[];for(let off=0;;off+=1000){const {data,error}=await sb.storage.from('order-pdfs').list('',{limit:1000,offset:off,sortBy:{column:'name',order:'asc'}});if(error)throw error;out.push(...data.filter(f=>f.id));if(data.length<1000)break}return out}
 async function pdfUpload(name,file,overwrite){const {error}=await sb.storage.from('order-pdfs').upload(name,file,{contentType:'application/pdf',upsert:!!overwrite});if(error)throw error}
 /* Admin-only rental spend (table public.admin_spend; RLS: my_role()='admin'). Never stored in site_data. */
 async function adminSpend(){
  if(!live){if(C.LOCAL_DEV){try{const r=await fetch('data/admin_spend.json',{cache:'no-store'});if(r.ok)return r.json()}catch(e){}return null}
   return null}
  if(role!=='admin')return null;
  const {data,error}=await sb.from('admin_spend').select('data,built_at').eq('id','current').maybeSingle();
  if(error)throw error;return data?data.data:null}

 /* Tristen-only Service tab data (table public.tristen_service; RLS: tjacobs@ only). Never stored in site_data. */
 async function serviceData(){
  if(!live){if(C.LOCAL_DEV){try{const r=await fetch('data/tristen_service.json',{cache:'no-store'});if(r.ok)return r.json()}catch(e){}return null}
   return null}
  if(String(email||'').trim().toLowerCase()!=='tjacobs@powerwaveserv.com')return null;
  const {data,error}=await sb.from('tristen_service').select('data,built_at').eq('id','current').maybeSingle();
  if(error)throw error;return data?data.data:null}
 /* Site confirmations for assigned units (table equipment_confirmations). Does not edit the tracker xlsx. */
 async function listConfirmations(){
  if(!sb)return [];
  const {data,error}=await sb.from('equipment_confirmation_latest').select('unit,serial,tech_name,status,confirmed_at');
  if(error)throw error;
  return data||[]}
 /* Equipment transfers (table equipment_transfers). Live holder overlay; does not edit the tracker xlsx. */
 async function listTransferLatest(){
  if(!sb)return [];
  const {data,error}=await sb.from('equipment_transfer_latest').select('id,kind,unit,serial,barcode,rental_order,item_label,action,from_holder,to_holder,dest_type,source_type,source_detail,coming_from,going_to,note,actor_name,transferred_at');
  if(error)throw error;return data||[];
 }
 async function listTransfers(limit){
  if(!sb)return [];
  const {data,error}=await sb.from('equipment_transfers').select('id,created_at,actor_name,actor_email,actor_is_admin,action,kind,unit,serial,barcode,rental_order,item_label,from_holder,to_holder,dest_type,source_type,source_detail,coming_from,going_to,note').order('created_at',{ascending:false}).limit(limit||500);
  if(error)throw error;return data||[];
 }
 async function addTransfer(row){
  const coming_from=String(row.coming_from??'').trim(), going_to=String(row.going_to??'').trim();
  if(!coming_from||!going_to)throw new Error('Transfer blocked: say where it is coming from and where it is going.');
  const {error}=await sb.from('equipment_transfers').insert({...row,coming_from,going_to});
  if(error)throw error;
 }
 async function addConfirmation({unit,serial,tech_name,status}){
  if(!sb)throw new Error('Open the live site while signed in.');
  if(status!=='confirmed'&&status!=='not_mine')throw new Error('Invalid confirmation');
  const {error}=await sb.from('equipment_confirmations').insert({unit,serial:serial||'',tech_name,status});
  if(error)throw error}
 /* HR hours (table public.hr_hours; RLS: public.my_hr() = admin or profiles.can_hr). Never part of site_data. */
 const hasHr=()=>role==='admin'||(canHr&&(role==='user'||role==='software_access'));
 async function hrList(){if(!sb||!hasHr())return [];const out=[];for(let off=0;;off+=1000){const {data,error}=await sb.from('hr_hours').select('*').order('work_date',{ascending:false}).range(off,off+999);if(error)throw error;out.push(...data);if(data.length<1000)break}return out}
 async function hrSave(row){if(!sb)throw new Error('Open the live site while signed in.');const {id,...r}=row;const q=id?sb.from('hr_hours').update(r).eq('id',id):sb.from('hr_hours').insert(r);const {error}=await q;if(error)throw error}
 async function hrDel(id){const {error}=await sb.from('hr_hours').delete().eq('id',id);if(error)throw error}
 async function hrProfiles(){if(role!=='admin')return {};const {data,error}=await sb.from('profiles').select('id,can_hr');if(error)throw error;const m={};(data||[]).forEach(p=>m[p.id]=!!p.can_hr);return m}
 async function setHrAccess(id,v){const {error}=await sb.from('profiles').update({can_hr:!!v}).eq('id',id);if(error)throw error}
 /* File intake (tables intake_applied / intake_log, private bucket 'intake'). Server-side RLS: intake admins = role admin + profiles.can_intake;
    HR intake = can_hr users (hours only, sanitized CSV copies). The UI checks below only hide the drop boxes. */
 const intakeAdmin=()=>role==='admin'&&canIntake;
 const intakeHr=()=>intakeAdmin()||(canHr&&(role==='admin'||role==='user'||role==='software_access'));
 const throwIf=e=>{if(e)throw new Error(e.message||String(e))};
 const intake={
  async applied(){if(!sb)return [];const out=[];for(let off=0;;off+=1000){const {data,error}=await sb.from('intake_applied').select('id,kind,key,payload,file_name,applied_by_name,applied_at').eq('superseded',false).order('applied_at',{ascending:true}).range(off,off+999);throwIf(error);out.push(...data);if(data.length<1000)break}return out},
  async upload(path,blob,contentType){const {error}=await sb.storage.from('intake').upload(path,blob,{contentType,upsert:false});throwIf(error)},
  async certList(){if(role!=='admin')return [];const {data,error}=await sb.storage.from('order-pdfs').list('certs',{limit:1000,sortBy:{column:'name',order:'asc'}});throwIf(error);return (data||[]).filter(f=>f.id).map(f=>'certs/'+f.name)},
  async putPdf(name,file,replace){const {error}=await sb.storage.from('order-pdfs').upload(name,file,{contentType:'application/pdf',upsert:!!replace});throwIf(error)},
  async apply(row){const {error:e1}=await sb.from('intake_applied').update({superseded:true}).eq('kind',row.kind).eq('key',row.key).eq('superseded',false);throwIf(e1);
   const {error}=await sb.from('intake_applied').insert({...row,applied_by:uid,applied_by_name:name||email||''});throwIf(error)},
  async hours(rows){if(!rows.length)return;const {error}=await sb.from('hr_hours').insert(rows);throwIf(error)},
  async log(row){const {error}=await sb.from('intake_log').insert({...row,user_name:name||email||''});throwIf(error)},
  async logList(tab){let q=sb.from('intake_log').select('id,created_at,user_name,tab,file_name,kind,result,summary,resolved_at').order('created_at',{ascending:false}).limit(200);if(tab)q=q.eq('tab',tab);const {data,error}=await q;throwIf(error);return data||[]},
  async resolve(id){const {error}=await sb.from('intake_log').update({resolved_at:new Date().toISOString(),resolved_by:uid}).eq('id',id);throwIf(error)},
  async access(){if(role!=='admin')return {};const {data,error}=await sb.from('profiles').select('id,can_intake');throwIf(error);const m={};(data||[]).forEach(p=>m[p.id]=!!p.can_intake);return m},
  async setAccess(id,v){const {error}=await sb.from('profiles').update({can_intake:!!v}).eq('id',id);throwIf(error)}};
 /* Estimates (admin only; RLS my_role()='admin' on estimates, estimate_hour_sheets, estimate_standard_hours and the private 'estimates' bucket). Hours only. */
 const est={
  async sheet(){const {data,error}=await sb.from('estimate_hour_sheets').select('id,file_name,uploaded_by_name,uploaded_at,row_count,dropped_columns').eq('active',true).order('uploaded_at',{ascending:false}).limit(1);throwIf(error);return (data||[])[0]||null},
  async std(sheetId){if(!sheetId)return [];const {data,error}=await sb.from('estimate_standard_hours').select('id,task,category,unit,keywords,regular_hours,overtime_hours,travel_hours,setup_report_hours,notes,hourly_rate,ot_rate,travel_rate,unit_price').eq('sheet_id',sheetId).order('category').order('task').limit(5000);throwIf(error);return data||[]},
  async replaceSheet(file,path,dropped,rows){const {data,error}=await sb.rpc('estimate_replace_sheet',{p_file:file,p_path:path,p_dropped:dropped,p_rows:rows});throwIf(error);return data},
  async upload(path,file,type){const {error}=await sb.storage.from('estimates').upload(path,file,{contentType:type||file.type||'application/octet-stream',upsert:false});throwIf(error)},
  async fileUrl(path){const {data,error}=await sb.storage.from('estimates').createSignedUrl(path,600);throwIf(error);return data.signedUrl},
  async list(){const {data,error}=await sb.from('estimates').select('id,name,job_name,status,author_name,last_edited_name,created_at,updated_at,totals').order('updated_at',{ascending:false}).limit(500);throwIf(error);return data||[]},
  async forJob(job){const {data,error}=await sb.from('estimates').select('id,name,status,last_edited_name,updated_at,totals').eq('job_name',job).order('updated_at',{ascending:false}).limit(50);throwIf(error);return data||[]},
  async get(id){const {data,error}=await sb.from('estimates').select('*').eq('id',id).maybeSingle();throwIf(error);return data},
  async save(row){const {id,...r}=row;if(id){const {data,error}=await sb.from('estimates').update(r).eq('id',id).select('id').single();throwIf(error);return data.id}
   const {data,error}=await sb.from('estimates').insert({...r,author_name:name||email||''}).select('id').single();throwIf(error);return data.id},
  async del(id){const {error}=await sb.from('estimates').delete().eq('id',id);throwIf(error)}};
 /* Field operations: truck inspections (feature-flagged), gear checks, equipment problem reports, user-added items, and email notifications. */
 const field={
  async upload(folder,file){
   if(!sb||!uid)throw new Error('Not signed in');
   if(!file)return null;
   if(file.size>15728640)throw new Error('File must be 15 MB or smaller.');
   const ext=(String(file.name||'').split('.').pop()||'bin').toLowerCase().replace(/[^a-z0-9]/g,'')||'bin';
   const id=(crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now()+'-'+Math.random().toString(36).slice(2));
   const path=uid+'/'+folder+'/'+id+'.'+ext;
   const {error}=await sb.storage.from('field-uploads').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false});
   throwIf(error);return path;
  },
  async fileUrl(path){
   if(!sb||!path)throw new Error('No file');
   const {data,error}=await sb.storage.from('field-uploads').createSignedUrl(path,600);
   throwIf(error);return data.signedUrl;
  },
  async notify(kind,record_id){
   if(!sb||!record_id)return null;
   try{const {data}=await sb.functions.invoke('field-notify',{body:{kind,record_id}});return data}catch(e){return null}
  },
  async listInspections(limit){
   if(!sb)return [];
   const {data,error}=await sb.from('truck_inspections').select('id,created_at,inspection_date,user_id,tech_name,truck_number,mileage,items,has_problems,problem_count,photo_path,notes').order('created_at',{ascending:false}).limit(limit||500);
   throwIf(error);return data||[];
  },
  async addInspection(row){
   const {data,error}=await sb.from('truck_inspections').insert(row).select('id,has_problems').single();
   throwIf(error);return data;
  },
  async listGearChecks(limit){
   if(!sb)return [];
   const {data,error}=await sb.from('gear_checks').select('id,created_at,check_date,user_id,tech_name,items,total_count,missing_count,has_missing').order('created_at',{ascending:false}).limit(limit||500);
   throwIf(error);return data||[];
  },
  async addGearCheck(row){
   const {data,error}=await sb.from('gear_checks').insert(row).select('id,has_missing').single();
   throwIf(error);return data;
  },
  async listProblems(limit){
   if(!sb)return [];
   const all=[],size=500;
   for(let offset=0;;offset+=size){
    const {data,error}=await sb.from('equipment_problems').select('*').order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+size-1);
    throwIf(error);
    all.push(...(data||[]));
    if(!data||data.length<size)break;
    if(limit&&all.length>=limit)return all.slice(0,limit);
   }
   return all;
  },
  async setProblemStatus(id,status,resolution_note){
   if(!sb||role!=='admin'||String(email||'').trim().toLowerCase()!=='tjacobs@powerwaveserv.com')throw new Error('Not allowed');
   if(!['open','sent','resolved'].includes(status))throw new Error('Invalid status');
   const {data,error}=await sb.from('equipment_problems').update({status,resolution_note:resolution_note||null}).eq('id',id).select('*').single();
   throwIf(error);
   if(!data)throw new Error('Could not save status');
   return data;
  },
  async listOpenProblemFlags(){
   if(!sb)return [];
   const {data,error}=await sb.from('equipment_open_problem_flags').select('kind,unit,serial,own_item_id,open_count');
   throwIf(error);return data||[];
  },
  async addProblem(row){
   const {data,error}=await sb.from('equipment_problems').insert(row).select('id').single();
   throwIf(error);return data;
  },
  async resolveProblem(id,resolution_note){
   const {error}=await sb.from('equipment_problems').update({status:'resolved',resolution_note:resolution_note||null}).eq('id',id);
   throwIf(error);
  },
  async listScanPhotos(){
   if(!sb)return [];
   const {data,error}=await sb.from('serial_scan_photos').select('id,created_at,user_id,tech_name,kind,unit,serial,own_item_id,saved_as,photo_path').order('created_at',{ascending:false}).limit(2000);
   throwIf(error);return data||[];
  },
  async addScanPhoto(row){
   const {error}=await sb.from('serial_scan_photos').insert(row);
   throwIf(error);
  },
  async listOwnItems(){
   if(!sb)return [];
   const {data,error}=await sb.from('user_own_equipment').select('id,created_at,updated_at,user_id,tech_name,name,make_model,serial,cal_due,cert_path').order('created_at',{ascending:false}).limit(500);
   throwIf(error);return data||[];
  },
  async addOwnItem(row){
   const {data,error}=await sb.from('user_own_equipment').insert(row).select('id').single();
   throwIf(error);return data;
  },
  async updateOwnItem(id,row){
   const {error}=await sb.from('user_own_equipment').update(row).eq('id',id);
   throwIf(error);
  },
  async deleteOwnItem(id){
   const {error}=await sb.from('user_own_equipment').delete().eq('id',id);
   throwIf(error);
  }
 };
 return {start,signOut,admin,changePw,pdfUrl,certUrl,colors,saveColor,delColor,pdfList,pdfUpload,adminSpend,serviceData,listConfirmations,addConfirmation,listTransferLatest,listTransfers,addTransfer,hasHr,hrList,hrSave,hrDel,hrProfiles,setHrAccess,intake,est,field,get canIntakeAdmin(){return !!(live&&intakeAdmin())},get canIntakeHr(){return !!(live&&intakeHr())},get uid(){return uid},get name(){return name},get live(){return live},get role(){return role},get email(){return email},get isAdmin(){return role==='admin'}};
})();
