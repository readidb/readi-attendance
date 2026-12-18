-- 직원별 근태 관리 방식 (해외상주 등), 계획서·복명서 보관 버킷, 출장 인원 수정 권한
alter table public.employees add column if not exists att_mode text not null default '일반' check (att_mode in ('일반', '해외상주', '근태 관리 제외'));
alter table public.employees add column if not exists att_from date;
alter table public.employees add column if not exists att_to date;
update public.employees set att_mode = '해외상주' where employee_no = '37412';
insert into storage.buckets (id, name, public, file_size_limit) values ('portal-files', 'portal-files', false, 20971520) on conflict (id) do nothing;
grant delete on public.business_trip_members to service_role;
