-- B01/B02「今天白天做」勾選（2026-12-17）。只寫檔、尚未套用任何資料庫；套用前要先在影子庫演練。
-- 只是標註：不影響報工、開停工、工時、派工。沒有這支 RPC 時，APP 顯示「讀不到白天安排」，報工照常。
-- 新物件：hmc_day_plans（每台每個工廠日一份）、hmc_day_plan_lines（勾了哪幾道）、hmc_day_plan_commands（同一編號重送不重寫）、
--         RPC hmc_day_plan_read(text, date)、hmc_day_plan_set(jsonb)。不改任何既有表、函式或權限。
-- 工廠日 06:00 換日。回復：20261217010000_hmc_day_plan.rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $precondition$
begin
  if to_regclass('public.machines') is null or to_regclass('public.machine_departments') is null or to_regclass('public.tenants') is null
     or to_regclass('public.work_orders') is null or to_regclass('public.work_order_processes') is null
     or to_regprocedure('public.machine_department_context()') is null
     or to_regprocedure('machtile_department_private.request_context()') is null
     or to_regprocedure('machtile_department_private.row_allowed(text,jsonb,integer,jsonb)') is null then
    raise exception 'HMC_DAY_PLAN_BASELINE_MISSING';
  end if;
  if num_nonnulls(to_regclass('public.hmc_day_plans'), to_regclass('public.hmc_day_plan_lines'), to_regclass('public.hmc_day_plan_commands')) not in (0, 3) then
    raise exception 'HMC_DAY_PLAN_STRUCTURE_MISMATCH: partial tables';
  end if;
  if to_regclass('public.hmc_day_plans') is not null and (
    (select count(*) from information_schema.columns where table_schema='public' and table_name='hmc_day_plans') <> 6
    or (select count(*) from information_schema.columns where table_schema='public' and table_name='hmc_day_plan_lines') <> 6
    or (select count(*) from information_schema.columns where table_schema='public' and table_name='hmc_day_plan_commands') <> 6
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='hmc_day_plans' and column_name='tenant_id' and data_type='uuid' and is_nullable='NO')
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='hmc_day_plan_lines' and column_name='process_id' and data_type='uuid' and is_nullable='NO')
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='hmc_day_plan_commands' and column_name='command_uuid' and data_type='uuid' and is_nullable='NO')
    or (select count(*) from pg_constraint where conrelid in ('public.hmc_day_plans'::regclass,'public.hmc_day_plan_lines'::regclass,'public.hmc_day_plan_commands'::regclass) and contype='p') <> 3
  ) then
    raise exception 'HMC_DAY_PLAN_STRUCTURE_MISMATCH';
  end if;
end $precondition$;

create table if not exists public.hmc_day_plans (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  machine_code text not null check (machine_code ~ '^[A-Z0-9_-]{1,30}$'),
  work_date date not null,
  version integer not null check (version > 0),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, machine_code, work_date)
);
-- 不掛 work_order_processes 的外鍵：工序之後被刪或換掉，不可以因為一個標註擋住
create table if not exists public.hmc_day_plan_lines (
  tenant_id uuid not null,
  machine_code text not null,
  work_date date not null,
  process_id uuid not null,
  work_order_no text not null,
  process_order integer not null,
  primary key (tenant_id, machine_code, work_date, process_id),
  foreign key (tenant_id, machine_code, work_date) references public.hmc_day_plans(tenant_id, machine_code, work_date) on delete cascade
);
create table if not exists public.hmc_day_plan_commands (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  command_uuid uuid not null,
  request_hash text not null,
  result jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, command_uuid)
);

-- 直接讀寫表一律不開；只能走下面兩支 RPC
do $lockdown$
declare v_t text;
begin
  foreach v_t in array array['hmc_day_plans', 'hmc_day_plan_lines', 'hmc_day_plan_commands'] loop
    execute format('alter table public.%I enable row level security', v_t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', v_t);
  end loop;
end $lockdown$;

create schema if not exists machtile_hmc_day_plan_private;
revoke all on schema machtile_hmc_day_plan_private from public, anon, authenticated, service_role;

-- 跟報工同一批角色：作業員以上；機台要在自己的課別；橋接帳號不可用
create or replace function machtile_hmc_day_plan_private.actor(p_machine text) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare v_ctx jsonb; v_machine jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  v_ctx := machtile_department_private.request_context();
  if coalesce((v_ctx ->> 'is_bridge')::boolean, false) then raise exception 'BRIDGE_NOT_ALLOWED'; end if;
  if coalesce(v_ctx ->> 'role', '') not in ('operator', 'planner', 'manager', 'admin') then raise exception 'ROLE_NOT_ALLOWED'; end if;
  if p_machine is null or p_machine !~ '^[A-Z0-9_-]{1,30}$' then raise exception 'INVALID_MACHINE_CODE'; end if;
  select to_jsonb(m) into v_machine from public.machines m
    where m.tenant_id = (v_ctx ->> 'tenant_id')::uuid and m.machine_code = p_machine;
  if v_machine is null or not machtile_department_private.row_allowed('machines', v_machine, 0, v_ctx) then
    raise exception 'MACHINE_NOT_ALLOWED';
  end if;
  return jsonb_build_object('tenant_id', v_ctx ->> 'tenant_id', 'uid', auth.uid());
end $function$;
revoke all on function machtile_hmc_day_plan_private.actor(text) from public, anon, authenticated, service_role;

create or replace function public.hmc_day_plan_read(p_machine_code text, p_work_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare
  v_machine text := upper(btrim(coalesce(p_machine_code, '')));
  v_tenant uuid := (machtile_hmc_day_plan_private.actor(upper(btrim(coalesce(p_machine_code, '')))) ->> 'tenant_id')::uuid;
  v_version integer;
  v_previous date;
begin
  if p_work_date is null then raise exception 'INVALID_WORK_DATE'; end if;
  select p.version into v_version from public.hmc_day_plans p where p.tenant_id = v_tenant and p.machine_code = v_machine and p.work_date = p_work_date;
  select max(p.work_date) into v_previous from public.hmc_day_plans p where p.tenant_id = v_tenant and p.machine_code = v_machine and p.work_date < p_work_date;
  return jsonb_build_object('machine_code', v_machine, 'work_date', to_char(p_work_date, 'YYYY-MM-DD'),
    'saved', v_version is not null, 'version', coalesce(v_version, 0),
    'process_ids', coalesce((select jsonb_agg(l.process_id order by l.process_id) from public.hmc_day_plan_lines l
      where l.tenant_id = v_tenant and l.machine_code = v_machine and l.work_date = p_work_date), '[]'::jsonb),
    'previous_process_ids', coalesce((select jsonb_agg(l.process_id order by l.process_id) from public.hmc_day_plan_lines l
      where l.tenant_id = v_tenant and l.machine_code = v_machine and l.work_date = v_previous), '[]'::jsonb));
end $function$;

-- p_payload：{command_uuid, machine_code, work_date, expected_version, lines:[{process_id, work_order_no, process_order}]}
-- 整份覆蓋今天這台的勾選；expected_version 跟現在不同＝別台平板先存了 → VERSION_CONFLICT，什麼都不寫
create or replace function public.hmc_day_plan_set(p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $function$
declare
  v_machine text := upper(btrim(coalesce(p_payload ->> 'machine_code', '')));
  v_actor jsonb := machtile_hmc_day_plan_private.actor(upper(btrim(coalesce(p_payload ->> 'machine_code', ''))));
  v_tenant uuid := (v_actor ->> 'tenant_id')::uuid;
  v_uuid uuid := (p_payload ->> 'command_uuid')::uuid;
  v_date date := (p_payload ->> 'work_date')::date;
  v_expected integer := (p_payload ->> 'expected_version')::integer;
  v_lines jsonb := p_payload -> 'lines';
  v_hash text := md5(jsonb_build_array(v_machine, v_date, v_expected, p_payload -> 'lines')::text);
  v_version integer;
  v_old public.hmc_day_plan_commands%rowtype;
  v_result jsonb;
begin
  if v_uuid is null then raise exception 'INVALID_COMMAND_UUID'; end if;
  if v_expected is null or v_expected < 0 then raise exception 'INVALID_EXPECTED_VERSION'; end if;
  if jsonb_typeof(v_lines) is distinct from 'array' then raise exception 'INVALID_LINES'; end if;
  if jsonb_array_length(v_lines) > 100 then raise exception 'INVALID_LINES'; end if;
  perform pg_advisory_xact_lock(hashtextextended('hmc_day_plan:' || v_tenant::text || ':' || v_machine, 0));

  select * into v_old from public.hmc_day_plan_commands c where c.tenant_id = v_tenant and c.command_uuid = v_uuid;
  if found then
    if v_old.request_hash <> v_hash then raise exception 'COMMAND_UUID_REUSED'; end if;
    return v_old.result;
  end if;
  -- 只能存今天（工廠日 06:00 換日）；平板時鐘不對就不寫
  if v_date is distinct from ((now() at time zone 'Asia/Taipei') - interval '6 hours')::date then raise exception 'WORK_DATE_MISMATCH'; end if;

  select p.version into v_version from public.hmc_day_plans p where p.tenant_id = v_tenant and p.machine_code = v_machine and p.work_date = v_date for update;
  if coalesce(v_version, 0) <> v_expected then raise exception 'VERSION_CONFLICT'; end if;
  -- 每一道都要真的掛在這台；單號與道次以資料庫為準，對不上就整筆不寫
  if exists(select 1 from jsonb_array_elements(v_lines) e where not exists(
      select 1 from public.work_order_processes w join public.work_orders o on o.id = w.work_order_id and o.tenant_id = w.tenant_id
        join public.machines m on m.id = w.machine_id and m.tenant_id = w.tenant_id
      where w.tenant_id = v_tenant and w.id = (e ->> 'process_id')::uuid and m.machine_code = v_machine
        and o.work_order_no = e ->> 'work_order_no' and w.process_order = (e ->> 'process_order')::integer)) then
    raise exception 'PROCESS_NOT_ON_MACHINE';
  end if;

  v_version := v_expected + 1;
  insert into public.hmc_day_plans(tenant_id, machine_code, work_date, version, updated_by) values (v_tenant, v_machine, v_date, v_version, (v_actor ->> 'uid')::uuid)
    on conflict (tenant_id, machine_code, work_date) do update set version = excluded.version, updated_by = excluded.updated_by, updated_at = now();
  delete from public.hmc_day_plan_lines l where l.tenant_id = v_tenant and l.machine_code = v_machine and l.work_date = v_date;
  insert into public.hmc_day_plan_lines(tenant_id, machine_code, work_date, process_id, work_order_no, process_order)
    select distinct on ((e ->> 'process_id')::uuid) v_tenant, v_machine, v_date, (e ->> 'process_id')::uuid, e ->> 'work_order_no', (e ->> 'process_order')::integer
    from jsonb_array_elements(v_lines) e order by (e ->> 'process_id')::uuid;
  v_result := jsonb_build_object('machine_code', v_machine, 'work_date', to_char(v_date, 'YYYY-MM-DD'), 'version', v_version);
  insert into public.hmc_day_plan_commands(tenant_id, command_uuid, request_hash, result, created_by) values (v_tenant, v_uuid, v_hash, v_result, (v_actor ->> 'uid')::uuid);
  return v_result;
end $function$;

revoke all on function public.hmc_day_plan_read(text, date) from public, anon, authenticated, service_role;
revoke all on function public.hmc_day_plan_set(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.hmc_day_plan_read(text, date) to authenticated;
grant execute on function public.hmc_day_plan_set(jsonb) to authenticated;

do $postcheck$
declare v_t text;
begin
  foreach v_t in array array['public.hmc_day_plans', 'public.hmc_day_plan_lines', 'public.hmc_day_plan_commands'] loop
    if has_table_privilege('authenticated', v_t, 'select') or has_table_privilege('anon', v_t, 'select') then raise exception 'HMC_DAY_PLAN_AFTER_GRANT_MISMATCH %', v_t; end if;
  end loop;
  if has_function_privilege('anon', 'public.hmc_day_plan_set(jsonb)', 'execute') or not has_function_privilege('authenticated', 'public.hmc_day_plan_set(jsonb)', 'execute') then
    raise exception 'HMC_DAY_PLAN_AFTER_FUNCTION_GRANT_MISMATCH';
  end if;
end $postcheck$;
notify pgrst, 'reload schema';
commit;
