begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback$
begin
  if exists (select 1 from public.station_stop_notes where reason_code = 'MACHINE_CHANGE') then
    update public.stop_reason_policy set is_enabled = false, updated_by = auth.uid(), updated_at = now() where code = 'MACHINE_CHANGE';
  else
    delete from public.stop_reason_policy where code = 'MACHINE_CHANGE';
  end if;
end $rollback$;

commit;
