-- 포탈 관리자 기능: 휴일, CAPS 일별 기록, 신청 확인·반려
create table if not exists public.holidays (
  holiday_date date primary key,
  name         text not null
);
alter table public.holidays enable row level security;
insert into public.holidays (holiday_date, name) values ('2026-08-17','대체공휴일(광복절)'),('2026-09-24','추석 연휴'),('2026-09-25','추석'),('2026-10-05','대체공휴일(개천절)'),('2026-10-09','한글날'),('2026-12-25','성탄절'),('2027-01-01','신정'),('2027-02-08','설날 연휴'),('2027-02-09','대체공휴일(설날)'),('2027-03-01','삼일절'),('2027-05-03','대체공휴일(노동절)'),('2027-05-05','어린이날'),('2027-05-13','부처님오신날'),('2027-07-19','대체공휴일(제헌절)'),('2027-08-16','대체공휴일(광복절)'),('2027-09-14','추석 연휴'),('2027-09-15','추석'),('2027-09-16','추석 연휴'),('2027-10-04','대체공휴일(개천절)'),('2027-10-11','대체공휴일(한글날)'),('2027-12-27','대체공휴일(성탄절)') on conflict (holiday_date) do nothing;

-- CAPS 붙여넣기는 직원·날짜당 한 줄 (다시 붙이면 덮어씀)
create unique index if not exists attendance_records_employee_date on public.attendance_records (employee_id, work_date);

grant select on public.holidays to service_role;
grant select, insert, update on public.attendance_records to service_role;
grant usage, select on sequence public.attendance_records_id_seq to service_role;
-- 확인·반려: 상태와 확정 시간 열만 수정 허용
grant update (verification_status, confirmed_hours) on public.overtime_requests to service_role;
grant update (status) on public.leave_requests to service_role;
