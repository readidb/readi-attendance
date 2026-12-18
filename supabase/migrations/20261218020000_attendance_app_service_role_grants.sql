-- 근태 앱 서버(서비스 키)가 쓰는 최소 권한. 10월 설계에서 service_role 권한을 기본 회수했으므로 필요한 것만 다시 준다.
-- 신청: 읽기·추가만 (수정·삭제는 포탈 관리자 기능에서 별도 함수로)
grant select, insert on public.flexible_work_requests, public.overtime_requests, public.leave_requests to service_role;
grant select on public.leave_balances, public.notices to service_role;
grant select, insert, update on public.business_trips, public.business_trip_members, public.outside_work to service_role;
grant usage, select on sequence public.flexible_work_requests_id_seq, public.overtime_requests_id_seq, public.leave_requests_id_seq, public.outside_work_id_seq to service_role;
