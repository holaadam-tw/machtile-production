-- 回復 20261217010000_hmc_day_plan.sql。會刪掉所有「今天白天做」的勾選紀錄（只是標註，不影響報工）。
-- 先把 APP 旗標 hmcAllOrdersMachines 關掉再跑；沒關也只會看到「讀不到白天安排」。
begin;
set local lock_timeout = '5s';
drop function if exists public.hmc_day_plan_set(jsonb);
drop function if exists public.hmc_day_plan_read(text, date);
drop function if exists machtile_hmc_day_plan_private.actor(text);
drop schema if exists machtile_hmc_day_plan_private;
drop table if exists public.hmc_day_plan_commands;
drop table if exists public.hmc_day_plan_lines;
drop table if exists public.hmc_day_plans;
notify pgrst, 'reload schema';
commit;
