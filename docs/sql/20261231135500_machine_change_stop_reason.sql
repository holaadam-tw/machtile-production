begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $migration$
declare v_existing public.stop_reason_policy%rowtype;
begin
  select * into v_existing from public.stop_reason_policy where code = 'MACHINE_CHANGE' for update;
  if found then
    if v_existing.label_zh is distinct from U&'\63DB\6A5F\53F0' or v_existing.label_vi is distinct from U&'Chuy\1ec3n m\00e1y kh\00e1c'
       or v_existing.default_allow is distinct from true or v_existing.note_required is distinct from false or v_existing.sort is distinct from 25 then
      raise exception 'STOP_REASON_POLICY_CONTENT_MISMATCH: MACHINE_CHANGE';
    end if;
    update public.stop_reason_policy set is_enabled = true, updated_by = auth.uid(), updated_at = now() where code = 'MACHINE_CHANGE';
  else
    insert into public.stop_reason_policy
      (code, label_zh, label_vi, default_allow, note_required, sort, is_enabled, updated_by, updated_at)
    values ('MACHINE_CHANGE', U&'\63DB\6A5F\53F0', U&'Chuy\1ec3n m\00e1y kh\00e1c', true, false, 25, true, auth.uid(), now());
  end if;
end $migration$;

commit;
