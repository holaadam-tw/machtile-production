-- Additive, read-only card display RPC. Do not replace batch_report_progress.
create or replace function public.card_step_total_progress(
  p_process_ids uuid[],
  p_pending_since timestamp with time zone default null::timestamp with time zone
)
returns table(
  process_id uuid,
  machine_output integer,
  other_output integer,
  total_output integer,
  machine_fail integer,
  total_fail integer
)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with requested as (
    select p.id as process_id, p.tenant_id, p.work_order_id, p.process_order, m.machine_code
    from public.work_order_processes p
    join public.work_orders wo on wo.id = p.work_order_id and wo.tenant_id = p.tenant_id
    left join public.machines m on m.id = p.machine_id and m.tenant_id = p.tenant_id
    where p.id = any(coalesce(p_process_ids, '{}'::uuid[]))
      and p.tenant_id = public.current_tenant_id()
      and cardinality(coalesce(p_process_ids, '{}'::uuid[])) <= 200
  ), step_processes as (
    select rq.process_id as requested_process_id, rq.machine_code as requested_machine_code,
           p.id as member_process_id, rq.tenant_id, wo.work_order_no, rq.process_order,
           m.machine_code as member_machine_code
    from requested rq
    join public.work_order_processes p
      on p.tenant_id = rq.tenant_id and p.work_order_id = rq.work_order_id
     and p.process_order = rq.process_order
    join public.work_orders wo on wo.id = p.work_order_id and wo.tenant_id = p.tenant_id
    left join public.machines m on m.id = p.machine_id and m.tenant_id = p.tenant_id
  ), legacy_rows as (
    select sp.requested_process_id,
           coalesce(sum(lp.legacy_output) filter (where lp.machine_code = sp.requested_machine_code), 0)::integer as machine_output,
           coalesce(sum(lp.legacy_output), 0)::integer as total_output,
           coalesce(sum(lp.legacy_fail) filter (where lp.machine_code = sp.requested_machine_code), 0)::integer as machine_fail,
           coalesce(sum(lp.legacy_fail), 0)::integer as total_fail
    from (select distinct requested_process_id, requested_machine_code, tenant_id, work_order_no, process_order from step_processes) sp
    left join public.legacy_station_progress lp
      on lp.tenant_id = sp.tenant_id and lp.work_order_no = sp.work_order_no
     and lp.process_order = sp.process_order
    group by sp.requested_process_id, sp.requested_machine_code
  ), written as (
    select sp.requested_process_id,
           coalesce(array_agg(distinct u) filter (where u is not null), '{}'::uuid[]) as uuids
    from (select distinct requested_process_id, tenant_id, work_order_no from step_processes) sp
    left join public.legacy_station_progress lp
      on lp.tenant_id = sp.tenant_id and lp.work_order_no = sp.work_order_no
    left join lateral unnest(lp.written_report_uuids) u on true
    group by sp.requested_process_id
  ), pending_once as (
    select distinct on (sp.requested_process_id, r.report_uuid)
           sp.requested_process_id, sp.requested_machine_code, sp.member_machine_code,
           r.report_uuid, coalesce(r.completed_qty, 0)::integer as completed_qty,
           coalesce(r.defect_qty, 0)::integer as defect_qty
    from step_processes sp
    join public.production_reports r
      on r.process_id = sp.member_process_id and r.tenant_id = sp.tenant_id
    join written w on w.requested_process_id = sp.requested_process_id
    where r.report_uuid is not null
      and coalesce(r.completed_qty, 0) + coalesce(r.defect_qty, 0) > 0
      and (p_pending_since is null or r.created_at >= p_pending_since)
      and not (r.report_uuid = any(w.uuids))
    order by sp.requested_process_id, r.report_uuid, r.created_at desc
  ), pending as (
    select requested_process_id,
           coalesce(sum(completed_qty) filter (where member_machine_code = requested_machine_code), 0)::integer as machine_output,
           coalesce(sum(completed_qty), 0)::integer as total_output,
           coalesce(sum(defect_qty) filter (where member_machine_code = requested_machine_code), 0)::integer as machine_fail,
           coalesce(sum(defect_qty), 0)::integer as total_fail
    from pending_once
    group by requested_process_id
  )
  select rq.process_id,
         (coalesce(l.machine_output, 0) + coalesce(p.machine_output, 0))::integer,
         (coalesce(l.total_output, 0) + coalesce(p.total_output, 0)
          - coalesce(l.machine_output, 0) - coalesce(p.machine_output, 0))::integer,
         (coalesce(l.total_output, 0) + coalesce(p.total_output, 0))::integer,
         (coalesce(l.machine_fail, 0) + coalesce(p.machine_fail, 0))::integer,
         (coalesce(l.total_fail, 0) + coalesce(p.total_fail, 0))::integer
  from requested rq
  left join legacy_rows l on l.requested_process_id = rq.process_id
  left join pending p on p.requested_process_id = rq.process_id;
$function$;

revoke all on function public.card_step_total_progress(uuid[], timestamp with time zone) from public, anon;
grant execute on function public.card_step_total_progress(uuid[], timestamp with time zone) to authenticated;
grant execute on function public.card_step_total_progress(uuid[], timestamp with time zone) to service_role;
