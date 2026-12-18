-- 草稿，禁止直接套用；本檔沒有在任何資料庫執行。
-- 套用前必要人工閘門：先以 pg_get_functiondef 比對正式函式與本檔基底版；兩者不一致不得套用。
-- 基底 migration 檔名：待確認（本 repo 歷史查無這兩個 CREATE FUNCTION 的 migration）。
-- ACL：待確認（本 repo 查無這兩函式既有 REVOKE/GRANT，確認正式 ACL 後才能明示重放）。
-- 建議索引（本檔不建立）：public.station_commands
--   (tenant_id, command_type, status, expected_order_no, expected_index_sn, expected_simulation_id, applied_at)。
-- 候選排除查詢先走 tenant_id/command_type/status，再以同單、同道及有值時的 simulation_id 比對，最後篩 applied_at。
-- 鎖順序沿用基底 claim/takeover：station_commands → station_stop_notes → work_order_processes；更新前先 FOR UPDATE。
-- 影響範圍：只重建 public.takeover_candidates(text) 的唯讀候選條件，及
-- public.machtile_finish_takeover_command(uuid,text,text,text,jsonb) 在 takeover 被
-- REVOKED 拒絕時，將對應且仍為 stopped 的 station_stop_notes 改為 revoked、關閉 allow_takeover 並寫 audit_logs。
-- 不改 schema、RLS、權限、其他指令狀態或已 taken/resumed/revoked 的停工單。
-- 還原 SQL：在 psql 執行 \i docs/sql/20261218090000_takeover_stale_guard.rollback.sql
-- （rollback 基底來源待確認；套用前同樣必須與正式 pg_get_functiondef 比對。）
-- PowerShell 5.1 請設 PGCLIENTENCODING=UTF8 並用 psql -f 執行，不以 Get-Content 管線或 > 轉碼。

begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.takeover_candidates(p_machine_code text)
 RETURNS SETOF public.station_stop_notes
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a record; v_machine text:=upper(btrim(coalesce(p_machine_code,'')));
begin
 select * into a from machtile_station_commands_private.takeover_actor();
 if not coalesce((select takeover_enabled from machtile_station_commands_private.settings where id),false) then raise exception 'TAKEOVER_DISABLED'; end if;
 if not exists(select 1 from public.machines m join public.machine_departments d on d.id=m.department_id and d.tenant_id=m.tenant_id
   where m.tenant_id=a.tenant_id and m.machine_code=v_machine and d.is_active
   and (coalesce((public.machine_department_context()->>'all_departments')::boolean,false) or coalesce((public.machine_department_context()->'department_codes')?d.department_code,false))) then raise exception 'NOT_ELIGIBLE'; end if;
 return query select n.* from public.station_stop_notes n where n.tenant_id=a.tenant_id and n.status='stopped'
  and exists(select 1 from public.station_commands c where c.command_uuid=n.command_uuid and c.status='applied') and
  (n.source_machine=v_machine or (n.allow_takeover and exists(select 1 from public.dispatch_pool_items i
    where i.tenant_id=n.tenant_id and i.work_order_no=n.order_no and i.process_order=n.index_sn
      and (n.part_no is null or i.part_no=n.part_no) and v_machine=any(i.eligible_machine_codes))))
  and not exists (
    select 1 from public.station_commands ended
    where ended.tenant_id=n.tenant_id and ended.command_type='close' and ended.status='applied'
      and ended.applied_at>n.stopped_at
      and ended.expected_order_no=n.order_no and ended.expected_index_sn=n.index_sn
      and (not exists(select 1 from public.station_commands origin
            where origin.command_uuid=n.command_uuid and nullif(btrim(origin.expected_simulation_id),'') is not null)
        or ended.expected_simulation_id=(select origin.expected_simulation_id from public.station_commands origin
            where origin.command_uuid=n.command_uuid))
  )
  order by n.stopped_at;
end $function$;

CREATE OR REPLACE FUNCTION public.machtile_finish_takeover_command(p_command_uuid uuid, p_status text, p_reject_code text DEFAULT NULL::text, p_reject_message text DEFAULT NULL::text, p_legacy_snapshot jsonb DEFAULT NULL::jsonb)
 RETURNS public.station_commands
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant uuid:=machtile_station_commands_private.applier_tenant(); c public.station_commands%rowtype; n public.station_stop_notes%rowtype;
 v_sim text; v_target_id uuid; v_proc_before public.work_order_processes%rowtype; v_proc_after public.work_order_processes%rowtype;
 v_skip text; v_target_mii text; v_rows integer; v_note_before jsonb;
begin
 if auth.uid() is null or v_tenant is null then raise exception 'STATION_COMMAND_APPLIER_REQUIRED'; end if;
 if p_status not in ('applied','rejected') then raise exception 'INVALID_FINISH_STATUS'; end if;
 select * into c from public.station_commands where command_uuid=p_command_uuid and tenant_id=v_tenant for update;
 if not found or c.command_type not in ('stop_report','takeover') then raise exception 'TAKEOVER_COMMAND_REQUIRED'; end if;
 if c.status<>'claimed' or c.claimed_by is distinct from auth.uid()::text then raise exception 'COMMAND_NOT_CLAIMED'; end if;
 if p_status='applied' and p_legacy_snapshot is null then raise exception 'LEGACY_SNAPSHOT_REQUIRED'; end if;
 if p_status='rejected' and nullif(btrim(coalesce(p_reject_code,'')),'') is null then raise exception 'INVALID_REJECT_CODE'; end if;
 if p_status='rejected' and p_reject_code !~ '^[A-Z][A-Z0-9_]{1,63}$' then raise exception 'INVALID_REJECT_CODE'; end if;
 if p_reject_message is not null and length(p_reject_message)>2000 then raise exception 'INVALID_REJECT_MESSAGE'; end if;
 if p_legacy_snapshot is not null and (jsonb_typeof(p_legacy_snapshot)<>'object' or octet_length(p_legacy_snapshot::text)>65536) then raise exception 'INVALID_LEGACY_SNAPSHOT'; end if;
 update public.station_commands set status=p_status,applied_at=case when p_status='applied' then now() end,
   reject_code=case when p_status='rejected' then p_reject_code end,
   reject_message=case when p_status='rejected' then p_reject_message end,legacy_snapshot=p_legacy_snapshot
 where id=c.id returning * into c;
 if not found then raise exception 'COMMAND_UPDATE_FAILED'; end if;
 if c.command_type='takeover' and p_status='rejected' and p_reject_code='REVOKED' then
   select * into n from public.station_stop_notes where id=c.stop_note_id and tenant_id=c.tenant_id for update;
   if not found then raise exception 'STOP_NOTE_REQUIRED'; end if;
   v_note_before:=to_jsonb(n);
   update public.station_stop_notes set status='revoked',allow_takeover=false,policy_changed_at=now()
   where id=c.stop_note_id and tenant_id=c.tenant_id and status='stopped';
   get diagnostics v_rows = row_count;
   if v_rows<>1 then raise exception 'STOP_NOTE_UPDATE_FAILED'; end if;
   insert into public.audit_logs(tenant_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
   values(c.tenant_id,c.operator_app_user_id,'station_command.takeover_stop_note_revoked','station_stop_note',n.id,
     v_note_before,jsonb_build_object('status','revoked','allow_takeover',false,'command_uuid',c.command_uuid,'reject_code',p_reject_code));
 end if;
 if p_status='applied' then
   if c.command_type='stop_report' then
     perform machtile_station_commands_private.process_lifecycle_on_command(c.id);
   end if;
   select * into n from public.station_stop_notes where id=c.stop_note_id for update;
   if c.command_type='takeover' then
     update public.station_stop_notes set status=case when c.machine_code=source_machine then 'resumed' else 'taken' end,
       taken_by_machine=c.machine_code,taken_by=c.operator_app_user_id,
       taken_by_name=(select name from public.app_users where id=c.operator_app_user_id),taken_at=now() where id=n.id;
     get diagnostics v_rows = row_count;
     if v_rows<>1 then raise exception 'STOP_NOTE_UPDATE_FAILED'; end if;

     -- Cross-machine takeover: move the process card, park it (pending), keep the first start time.
     -- Same-machine resume leaves processes untouched.
     if n.id is not null and c.machine_code<>n.source_machine then
      begin
       -- Simulation id of the originating stop_report (IndexSN has two numberings; SimulationId disambiguates).
       select nullif(btrim(s.expected_simulation_id),'') into v_sim from public.station_commands s
        where s.command_uuid=n.command_uuid and s.tenant_id=n.tenant_id;
       v_target_mii:=nullif(btrim(coalesce(p_legacy_snapshot->>'target_manufacture_ii_id','')),'');
       if length(v_target_mii)>100 then v_target_mii:=null; end if;
       select m.id into v_target_id from public.machines m where m.tenant_id=c.tenant_id and m.machine_code=c.machine_code;
       if v_target_id is null then
         v_skip:='TARGET_MACHINE_NOT_FOUND';
       else
         select p.* into v_proc_before from public.work_order_processes p
           join public.work_orders w on w.id=p.work_order_id and w.tenant_id=p.tenant_id
          where p.tenant_id=n.tenant_id and w.work_order_no=n.order_no and p.process_order=n.index_sn
            and (v_sim is null or p.simulation_id is null or p.simulation_id=v_sim)
          for update of p;
         if v_proc_before.id is null then
           v_skip:='PROCESS_NOT_FOUND';
         elsif v_proc_before.machine_id is not distinct from v_target_id and v_proc_before.off_station_at is null
           and v_proc_before.status::text not in ('running','paused')
           and (v_target_mii is null or v_proc_before.manufacture_ii_id is not distinct from v_target_mii) then
           v_skip:='ALREADY_ON_TARGET';
         else
           update public.work_order_processes set machine_id=v_target_id,off_station_at=null,
             status=case when status::text in ('running','paused') then 'pending' else status end,
             manufacture_ii_id=coalesce(v_target_mii,manufacture_ii_id)
            where id=v_proc_before.id returning * into v_proc_after;
           insert into public.audit_logs(tenant_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
           values(c.tenant_id,c.operator_app_user_id,'station_command.takeover_move_process','work_order_process',v_proc_before.id,
             jsonb_build_object('machine_id',v_proc_before.machine_id,'off_station_at',v_proc_before.off_station_at,'status',v_proc_before.status,
               'actual_start_at',v_proc_before.actual_start_at,'manufacture_ii_id',v_proc_before.manufacture_ii_id,
               'command_uuid',c.command_uuid,'stop_note_id',n.id,'source_machine',n.source_machine),
             jsonb_build_object('machine_id',v_proc_after.machine_id,'off_station_at',v_proc_after.off_station_at,'status',v_proc_after.status,
               'actual_start_at',v_proc_after.actual_start_at,'manufacture_ii_id',v_proc_after.manufacture_ii_id,
               'command_uuid',c.command_uuid,'stop_note_id',n.id,'target_machine',c.machine_code));
         end if;
       end if;
       if v_skip is not null then
         insert into public.audit_logs(tenant_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
         values(c.tenant_id,c.operator_app_user_id,'station_command.takeover_move_process_skipped','station_command',c.id,null,
           jsonb_build_object('reason',v_skip,'command_uuid',c.command_uuid,'stop_note_id',n.id,'order_no',n.order_no,
             'index_sn',n.index_sn,'simulation_id',v_sim,'source_machine',n.source_machine,'target_machine',c.machine_code));
       end if;
      exception when others then
       insert into public.audit_logs(tenant_id,actor_user_id,action,entity_type,entity_id,before_data,after_data)
       values(c.tenant_id,c.operator_app_user_id,'station_command.process_lifecycle_error','station_command',c.id,null,
         jsonb_build_object('sqlstate',sqlstate,'message',left(sqlerrm,500),'command_uuid',c.command_uuid,'command_type',c.command_type,
           'stage','takeover_move','stop_note_id',n.id,'target_machine',c.machine_code));
      end;
     end if;
   end if;
 end if;
 return c;
end $function$;

commit;
