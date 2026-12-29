// stepBinding.browser.test.mjs 用的本機假後端（B01–B07＋A01）。只開 127.0.0.1；其他網址一律擋掉。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const pwPath = process.env.MACHTILE_PLAYWRIGHT_MODULE;
if (!pwPath) throw new Error('請先設 MACHTILE_PLAYWRIGHT_MODULE');
const pwm = await import(pathToFileURL(pwPath).href);
export const { chromium } = pwm.default || pwm;
export const T='a5b73213-3b81-43cf-9e88-dfaa7d3fcd1f';
export const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const AU=id(801),U=id(901);
export const MC=['B01','B02','B03','B04','B05','B06','B07','A01'];
export const machines=MC.map((c,i)=>({id:id(200+i),machine_id:id(200+i),machine_code:c,machine_name:c,name:c,machine_type:c==='A01'?'lathe':i<2?'臥式加工中心':'立式加工中心',department_name:c==='A01'?'車床課':'銑床課',location:'',status:'idle',display_order:i}));
export const net={blocked:[],api:0};
// 每台：同一張單兩道（第3、5道）＋舊 MES 已開工單＋前道委外單＋另一張；B01/B02 補到 9 張
export function build(m){
  const i=MC.indexOf(m),rows=[];let n=0;
  const add=(wo,step,o={})=>{n++;rows.push({id:id(3000+i*100+n),wo_id:id(5000+i*100+Number(wo.slice(-2))),work_order_no:wo,process_order:step,process_name:`銑床加工-${step}`,process_type:'cnc',machine_code:m,
    status:'pending',off_station_at:null,queue_order:null,qty:400+i*10+n,out:20+i*3+n,fail:0,actual_start_at:null,created_at:'2026-12-18T01:00:00Z',last_report_at:null,wo_status:'in_progress',part:`PART-${m}-${wo.slice(-2)}`,mii:`MII-${m}-${wo.slice(-2)}-${step}`,sim:`S${m}${wo.slice(-2)}N${step}`,...o})};
  const W=k=>`XX0120261218${i+1}0${String(k).padStart(2,'0')}`;
  add(W(1),3);add(W(1),5);rows[1].qty=rows[0].qty;
  add(W(2),2,{status:'running',legacyOpened:true});
  add(W(3),4,{outsource:true});
  add(W(4),2);
  for(let k=5;n<(i<2?9:5);k++)add(W(k),2);
  return rows;
}
export const poolRow=(m,wo,step,n)=>({source_key:`01|${wo}|SIM${n}`,work_order_no:wo,process_order:step,operation_name:`銑床加工-${step}`,part_no:`POOL-${m}-${n}`,part_name:'待做池件',quantity:600+n,due_date:'2026-12-31',planned_start:'2026-12-21T00:00:00Z',urgency:2,department_code:'MILL',eligible_machine_codes:[m],source_status:'pending',synced_at:'2026-12-21T00:00:00Z'});
export function backend(rows,o={}){
  const iso=()=>new Date(Date.now()+(b.off||0)).toISOString();
  const b={rows,off:0,pool:[],submits:[],reports:[],claims:[],writes:[],prod:[],reads:{},cmds:new Map(),fail:new Set(),delay:{},prevOpen:false,...o};
  b.finals=()=>b.reports.filter(r=>r.p_preview===false);
  b.clear=()=>{b.submits.length=0;b.reports.length=0;b.claims.length=0;b.writes.length=0};
  const find=(mc,no,sn)=>rows.find(r=>r.machine_code===mc&&r.work_order_no===no&&r.process_order===sn);
  const full=r=>({id:r.id,tenant_id:T,process_order:r.process_order,process_name:r.process_name,process_type:r.process_type,status:r.status,off_station_at:r.off_station_at,qty_completed:r.out,qty_defect:r.fail,qty_planned:r.qty,queue_order:r.queue_order,actual_start_at:r.actual_start_at,created_at:r.created_at,legacy_index_sn:r.process_order,manufacture_ii_id:r.mii,simulation_id:r.sim,updated_at:r.created_at,
    work_orders:{id:r.wo_id,work_order_no:r.work_order_no,part_no:r.part,part_name:'料件'+r.work_order_no.slice(-2),quantity:r.qty,due_date:'2026-12-31',status:r.wo_status,legacy_mes_source:r.source_key?'dispatch_pool':null,external_ref:r.source_key||null},
    machines:machines.find(m=>m.machine_code===r.machine_code)});
  const inList=v=>v.replace(/^in\.\(|\)$/g,'').split(',').map(s=>s.replace(/"/g,''));
  b.handle=async(req,u,body)=>{
    const p=u.pathname,q=u.searchParams,m=req.method;net.api++;
    const sel=q.get('select')||'';const key=p.split('/').pop();b.reads[key]=(b.reads[key]||0)+1;
    if(b.delay[key])await new Promise(r=>setTimeout(r,b.delay[key]));
    if(b.fail.has(key))return[503,{message:'fixture fail '+key}];
    if(p.startsWith('/auth/v1/user'))return[200,{id:AU,email:'op@test.invalid'}];
    if(key==='machine_department_context')return[200,{tenant_id:T,role:b.role||'operator',is_bridge:false,all_departments:true,department_codes:['LATHE','MILL']}];
    if(key==='v_machine_management_cards'||key==='machines')return[200,machines];
    if(key==='app_users')return[200,[{id:U,name:'測試員',legacy_user_id:'TEST01',auth_user_id:AU,role:b.role||'operator',is_active:true}]];
    if(key==='v_work_order_cards'){ // 雲端 view：一張單只有一列（在站、道次最小）
      const by=new Map();[...rows].sort((a,c)=>(!!a.off_station_at)-(!!c.off_station_at)||a.process_order-c.process_order).forEach(r=>by.has(r.work_order_no)||by.set(r.work_order_no,r));
      return[200,[...by.values()].map(r=>({id:r.wo_id,tenant_id:T,work_order_no:r.work_order_no,part_no:r.part,part_name:'料件'+r.work_order_no.slice(-2),quantity:r.qty,due_date:'2026-12-31',priority:'normal',work_order_status:r.wo_status,current_process_id:r.id,current_process_name:r.process_name,current_process_status:r.status,machine_name:r.machine_code,qty_completed:r.out,qty_defect:r.fail,progress_percent:0,current_process_off_station:!!r.off_station_at}))];}
    if(key==='work_order_processes'&&m==='GET'){
      let x=rows;
      for(const[k,v]of q){
        if(k==='id')x=x.filter(r=>v.startsWith('eq.')?r.id===v.slice(3):inList(v).includes(r.id));
        if(k==='off_station_at'&&v==='is.null')x=x.filter(r=>!r.off_station_at);
        if(k==='status'&&v.startsWith('in.'))x=x.filter(r=>inList(v).includes(r.status));
        if(k==='queue_order'&&v==='not.is.null')x=x.filter(r=>r.queue_order!=null);
        if(k==='work_orders.status'&&v.startsWith('not.in.')){const l=inList(v.slice(4));x=x.filter(r=>!l.includes(r.wo_status));}
        if(k==='work_orders.work_order_no')x=x.filter(r=>v==='eq.'+r.work_order_no);
        if(k==='work_order_id')x=x.filter(r=>v==='eq.'+r.wo_id);
        if(k==='machines.machine_code')x=x.filter(r=>v.startsWith('eq.')?v.slice(3)===r.machine_code:inList(v).includes(r.machine_code));
      }
      if((q.get('order')||'').startsWith('id.'))x=[...x].sort((a,c)=>a.id.localeCompare(c.id));
      const off=Number(q.get('offset')||0);return[200,x.slice(off,off+Number(q.get('limit')||1e3)).map(full)];}
    if(key==='legacy_station_progress'){const w=q.get('work_order_no'),l=w?(w.startsWith('eq.')?[w.slice(3)]:inList(w)):null,po=q.get('process_order');
      return[200,rows.filter(r=>(!l||l.includes(r.work_order_no))&&(!po||po==='eq.'+r.process_order)).map(r=>({work_order_no:r.work_order_no,process_order:r.process_order,machine_code:r.machine_code,legacy_output:r.out,legacy_fail:r.fail,legacy_updated_at:'2026-12-18T08:00:00Z',legacy_snapshot_at:iso()}))];}
    if(key==='batch_report_progress')return[200,rows.filter(r=>(body.p_process_ids||[]).includes(r.id)).map(r=>({process_id:r.id,work_order_no:r.work_order_no,process_order:r.process_order,legacy_output:r.out,legacy_input:0,legacy_fail:r.fail,legacy_updated_at:'2026-12-18T08:00:00Z',last_report_at:r.last_report_at,actual_start_at:r.actual_start_at,pending_output:0,pending_fail:0,pending_count:0,oldest_pending_at:null}))];
    if(key==='station_commands'){const c=q.get('command_uuid');if(c)return[200,b.cmds.has(c.slice(3))?[b.cmds.get(c.slice(3))]:[]];
      let l=[...b.cmds.values()].filter(r=>!/report/.test(r.command_type));const ct=q.get('command_type'),st=q.get('status'),at=q.get('applied_at');
      if(ct?.startsWith('in.'))l=l.filter(r=>inList(ct).includes(r.command_type));if(ct?.startsWith('eq.'))l=l.filter(r=>r.command_type===ct.slice(3));
      if(st?.startsWith('eq.'))l=l.filter(r=>r.status===st.slice(3));if(at?.startsWith('gte.'))l=l.filter(r=>r.applied_at>=at.slice(4));
      return[200,l.sort((x,y)=>y.requested_at.localeCompare(x.requested_at))];}
    if(key==='machtile_submit_station_command'){b.submits.push(body);
      const row={id:id(9000+b.cmds.size),command_uuid:body.p_command_uuid,command_type:body.p_command_type,machine_code:body.p_machine_code,expected_order_no:body.p_expected_order_no,expected_index_sn:body.p_expected_index_sn,expected_part_no:body.p_expected_part_no,manufacture_ii_id:body.p_manufacture_ii_id,expected_simulation_id:body.p_expected_simulation_id||null,status:'applied',requested_at:iso(),applied_at:iso(),reject_code:null,reject_message:null};
      if(b.cmds.has(row.command_uuid))return[200,b.cmds.get(row.command_uuid)];
      b.cmds.set(row.command_uuid,row);const r=find(row.machine_code,row.expected_order_no,row.expected_index_sn);
      if(r&&row.command_type==='start'){r.status='running';r.actual_start_at||=iso();}
      if(r&&row.command_type==='stop')r.status='paused';
      if(r&&row.command_type==='close'){r.status='completed';r.off_station_at=iso();}
      return[200,{...row,status:'pending',applied_at:null}];}
    if(key==='machtile_get_station_report_guard_config')return[200,{factory_synced:true,machine_code:body.p_machine_code,report_enabled_machines:Object.fromEntries([...MC,body.p_machine_code].map(c=>[c,true])),report_enabled:true,fail_reason_codes:['其他','尺寸不良']}];
    if(key==='machtile_submit_station_report'){b.reports.push(body);
      const r=find(body.p_machine_code,body.p_expected_order_no,body.p_expected_index_sn),req=Number(body.p_good_qty)+Number(body.p_fail_qty),acks=body.p_acks||[];
      let gc='',hard=false,msg='',extra={};
      if(r?.outsource&&!r.received&&body.p_previous_outsource_receipt_qty==null){gc='PREV_OUTSOURCE_RECEIPT_REQUIRED';hard=true;msg='請確認前道委外已收貨。';extra={previous_outsource_step_name:'表面處理',previous_outsource_doc4_numbers:['D4-1'],outsource_unconfirmed_qty:r.qty,expected_doc4_fingerprint:'a'.repeat(64),receipt_mode:'material_confirm',receipt_required_qty:r.qty,receipt_steps:[{index_sn:3,process_name:'表面處理',vendor_name:'甲廠',unconfirmed_qty:r.qty}]};}
      else if(r&&(b.softNow||r.out+Number(body.p_good_qty)>r.qty)&&!acks.includes('EXCEEDS_ORDER_QTY')){gc='EXCEEDS_ORDER_QTY';msg='超過工單量';extra={requested:req,over_order_qty:r.out+req-r.qty};}
      if(b.softOnFinal&&body.p_preview===false&&!acks.includes(b.softOnFinal)){b.softNow=true;const row={command_uuid:body.p_command_uuid,command_type:'report',status:'rejected',reject_code:b.softOnFinal,reject_message:'正式送出時超過工單量',requested_at:iso(),legacy_snapshot:{report:{guard:{code:b.softOnFinal,hard:false,message:'正式送出時超過工單量',Details:{order_qty:r?.qty,done_c:r?.out,requested:req,over_order_qty:1}}}}};b.cmds.set(row.command_uuid,row);return[200,row];}
      const row=body.p_preview?{command_uuid:body.p_command_uuid,command_type:'report_preview',status:'previewed',requested_at:iso(),reject_code:null,legacy_snapshot:null,preview_result:{command_uuid:body.p_command_uuid,status:'previewed',allowed:!gc,hard,guard_code:gc||null,message:msg,available:9999,supply:9999,done_c:r?.out||0,order_qty:r?.qty||0,order_start:'2026-12-01',prev_index_sn:1,prev_kind:'INHOUSE',predicted_ac03_qty:0,shown_at:iso(),...extra,legacy_snapshot:{report:{guard:{code:gc,hard,message:msg,Details:{available:9999,order_qty:r?.qty,done_c:r?.out,...extra}}}}}}
        :{command_uuid:body.p_command_uuid,command_type:'report',status:'applied',requested_at:iso(),applied_at:iso(),expected_order_no:body.p_expected_order_no,expected_index_sn:body.p_expected_index_sn,machine_code:body.p_machine_code};
      if(!body.p_preview&&r&&!b.cmds.has(row.command_uuid)){r.out+=Number(body.p_good_qty);r.fail+=Number(body.p_fail_qty);r.last_report_at=iso();if(body.p_previous_outsource_receipt_qty!=null)r.received=true;}
      b.cmds.set(row.command_uuid,row);return[200,row];}
    if(key==='dispatch_pool_items')return[200,sel==='source_key,status'?rows.filter(r=>r.source_key).map(r=>({source_key:r.source_key,status:b.poolStatus||'claimed'})):b.pool];
    if(key==='dispatch_pool_claim'){b.claims.push(body);const k=b.pool.findIndex(x=>x.source_key===body.p_source_key);if(k<0)return[409,{message:'ALREADY_CLAIMED'}];const x=b.pool.splice(k,1)[0];
      const same=rows.find(r=>r.work_order_no===x.work_order_no);
      rows.push({id:id(7000+rows.length+MC.indexOf(body.p_machine_code)*50),wo_id:same?.wo_id||id(7500+rows.length),work_order_no:x.work_order_no,process_order:x.process_order,process_name:x.operation_name,process_type:'cnc',machine_code:body.p_machine_code,status:'pending',off_station_at:null,queue_order:null,qty:x.quantity,out:0,fail:0,actual_start_at:null,created_at:iso(),last_report_at:null,wo_status:'in_progress',part:same?.part||x.part_no,mii:`MII-POOL-${x.process_order}`,sim:`SP${x.work_order_no.slice(-4)}N${x.process_order}`,source_key:same?null:x.source_key});
      return[200,{action:'claimed',source_key:body.p_source_key,machine_code:body.p_machine_code}];}
    if(key==='production_reports'&&m==='POST'){b.writes.push({key,body});b.prod.push({id:id(8000+b.prod.length),created_at:iso(),started_at:null,ended_at:null,operator_ids:[],...body});return[201,[b.prod.at(-1)]];}
    if(key==='field_report_upsert'){b.writes.push({key,body});return[200,{inserted:true,report_id:id(8500+b.writes.length)}];}
    if(m!=='GET'&&m!=='HEAD')b.writes.push({key,body});
    return[200,p.includes('/rpc/')?null:p.startsWith('/rest/')?[]:{}];
  };
  return b;
}
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.webmanifest':'application/manifest+json','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
export async function open(browser,root,b,{vp={width:800,height:1280},cfg={},at='2026-12-21T08:30:00+08:00'}={}){
  root=path.resolve(root);let base;
  const server=createServer(async(req,res)=>{const u=new URL(req.url,'http://x');
    if(/^\/(rest|auth|storage|functions|realtime)\/v1/.test(u.pathname)){let s='';for await(const c of req)s+=c;let body={};try{body=s?JSON.parse(s):{}}catch{}
      const[st,d]=await b.handle(req,u,body);res.writeHead(st,{'Content-Type':'application/json'});res.end(JSON.stringify(d));return;}
    const f=path.join(root,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname));
    if(!f.startsWith(root)){res.writeHead(403);res.end();return}
    try{let d=await readFile(f);
      if(u.pathname==='/config.js')d=d+`\n;for(const k of ['stationCommandMachines','finishCloseMachines','shortCompletionMachines','closeShortGuardMachines','standardFinishFlowMachines','pausedResumeMachines','stickyCardPickMachines','stationReportMachines'])window.MACHTILE_CONFIG[k]=[...new Set([...window.MACHTILE_CONFIG[k],'B01','B02'])];window.MACHTILE_CONFIG.hmcAllOrdersMachines=[];window.MACHTILE_CONFIG.takeoverMachines=['A01','A02','A03','A04','A05'];Object.assign(window.MACHTILE_CONFIG,${JSON.stringify({supabaseUrl:base.slice(0,-1),supabaseAnonKey:'fixture',oauthEnabled:false,disableServiceWorker:true,enableFaceStatus:false,faceAdminUrl:'',autoDataRefreshMs:0,...cfg})});`;
      res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(d)}catch{res.writeHead(404);res.end()}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}/`;
  const ctx=await browser.newContext({viewport:vp,serviceWorkers:'block',timezoneId:'Asia/Taipei',locale:'zh-TW',hasTouch:false});
  b.off=Date.parse(at)-Date.now();
  const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok=`${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:AU,email:'op@test.invalid',exp:Math.floor((Date.now()+b.off)/1000)+864000,role:'authenticated',app_metadata:{tenant_id:T,role:b.role||'operator',systems:['cloud']}})}.sig`;
  await ctx.addInitScript(([t,off])=>{off=Number(localStorage.getItem('__off')||off);const D=Date;class X extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}}window.Date=X;
    sessionStorage.setItem('machtileAuthSession',JSON.stringify({version:1,accessToken:t,refreshToken:'',email:'op@test.invalid',authMethod:'password',mode:'session',createdAt:Date.now(),rememberUntil:0}));},[tok,b.off]);
  await ctx.route('**/*',r=>{const x=r.request().url();if(x.startsWith(base)||x.startsWith('data:')||x.startsWith('blob:'))return r.continue();net.blocked.push(new URL(x).origin);return r.abort();});
  const s={ctx,base,errors:[],dialogs:[],b,close:async()=>{await ctx.close();server.closeAllConnections();server.close();}};
  const page=await ctx.newPage();page.on('pageerror',e=>s.errors.push(String(e)));page.on('dialog',d=>{s.dialogs.push(d.message());d.accept(d.type()==='prompt'?'測試':undefined)});page.setDefaultTimeout(9000);
  s.page=page;await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});await settled(page);
  s.reload=async()=>{await page.reload({waitUntil:'domcontentloaded'});await settled(page)};
  s.setTime=async at=>{b.off=Date.parse(at)-Date.now();await page.evaluate(o=>localStorage.setItem('__off',String(o)),b.off);await s.reload()};
  return s;
}
export async function settled(page){
  await page.waitForFunction(()=>typeof state!=='undefined'&&state.source==='supabase'&&machtileDeferredLoadsSettled===true&&['ready','idle'].includes(machtileCardPickState.status)&&document.querySelectorAll('#workOrderGrid .machine-tile-card').length>0,null,{timeout:30000});
  await page.waitForTimeout(250);
}
