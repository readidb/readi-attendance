# 재구축 점검 — 2026-09-10

## 확인 기준
- GitHub main: c60a411a1a4d81e7a92986a7c1911f76bffd99aa (2026-09-01)
- Vercel JONGSUNG 팀: 별도 `readi-attendance-preview` 프로젝트 생성 및 GitHub 연결 완료.
- 운영 배포: dpl_BstQB8V5kPBJegJnj4oCqB7m4Ftp, READY. 운영 URL HTTP 200 확인.
- 운영 앱 공개 JavaScript와 Airtable 현재 스키마를 읽기 전용으로 비교.
- Production, readi-erp, Airtable 구조·레코드·Automation 변경 없음.

## 기존 코드
개인키 인증, 재직자 제한, 서명 세션, 홈 요약, 공지 및 첨부 링크,
유연근무·잔업·연차/반차 신청 API와 UI, 내역 필터가 구현되어 있음.
코드의 테이블 및 필드 ID가 현재 Airtable 구조와 일치함.
이 목록은 코드 구현 확인이며 실제 인증·등록 성공을 의미하지 않음.

## 이번 수정
- 사번 부분 일치 FIND를 ARRAYJOIN 결과의 정확한 일치로 변경.
- 내역 조회의 테이블별 100건 제한 제거 후 createdTime 최신순으로 전체 중 100건 표시.
- 연차 중복 점검 시 100건 이후 신청이 누락되지 않도록 조회 제한 제거.
- 05:00, 05:30, 06:00, 06:30 근무시간 및 기존 공통 계산 적용.
- 유연근무 신청 버튼 아래 07시 이전 회사 지시·증빙 안내 추가.
- 잔업 신청 날짜가 속한 월~일 기준으로 기존 신청시간을 다시 합산하여 12시간 한도 검증.
- 잔업 날짜의 최신 유연근무 신청을 자동 적용하고, 미신청일은 08:00~17:00 기본 적용.
- 잔업 `등록일시` 필드 저장 추가.
- 리프레시·공가 유형 추가. 리프레시는 평일 5일, 두 유형 모두 연차 미차감으로 처리.
- 유연근무 기본 선택을 한국시간 현재 시각과 가장 가까운 30분 단위로 변경.

## 남은 차이와 문제
- 연차/반차 기간 및 중복 검증의 실데이터 비교, 동시 제출 검증 필요.
- 공지 이미지/PDF 미리보기, 원본 로고, 모바일 디자인·사용 흐름 비교 필요.
- 안전한 테스트 데이터로 실제 쓰기 통합 테스트, 직원별 격리 테스트, 모바일 브라우저 검증 필요.

## 환경변수 및 실행
- AIRTABLE_TOKEN: 별도 Vercel 프로젝트 Production·Preview에 Secret으로 등록 완료.
- AIRTABLE_BASE_ID: app4nAAb3cL0K8qmB
- SESSION_SECRET: 32자 이상 무작위 값을 별도 Vercel 프로젝트 Production·Preview에 Secret으로 등록 완료.
- Vercel 계정의 운영 환경변수 값은 조회하거나 복사하지 않았음.
- npm ci 성공. npm run build 및 TypeScript 검사 성공.
- node tests/regression.cjs 성공: 조기근무·식사 차감·주말 제외·사번 조건·최신 100건 회귀 검증.
- `readi-attendance-preview.vercel.app` 재배포 READY, HTTP 200 및 Airtable 인증 조회 경로 정상 확인.

## 다음 순서
1. GitHub 브랜치 반영 후 자동 Preview 배포 및 사용자별 읽기 흐름 검증.
2. 운영본 UI·공지 미리보기 재현, 안전한 테스트 데이터로 사용자별 신청 검증.
3. 모바일 비교와 오류 수정. 운영 전환은 별도 승인 후 진행.

## 전환 준비 기준
기존 운영 프로젝트 및 URL을 유지한 상태에서 Preview 검증을 완료한다.
도메인 연결/기존 프로젝트 소스 연결 중 실제 가능한 방법을 Vercel 설정에서 재확인하고,
중단 가능성, 이전 배포로의 롤백, 환경변수 복사, Airtable 영향과 개인키 유지 여부를
구체화한 후 사용자 승인 전에는 어떠한 Production 변경도 하지 않는다.

# portal 브랜치 — 포탈 DB(Supabase) 전환 (2026-12-18)

- `DATA_BACKEND=supabase` 일 때만 Supabase(readi-portal)에 읽고 쓴다. 값이 없으면 기존 Airtable 그대로 → main 운영 동작 변화 없음.
- 저장소 분기는 `lib/store.ts` 한 곳. 화면·API 검증·잔업 계산 규칙은 기존 코드 그대로.
- Supabase 기존 표(10월 설계: employees, flexible_work_requests, overtime_requests, leave_requests, leave_balances, notices)를 사용.
  추가분은 `supabase/migrations/20261218010000_attendance_app_portal_additions.sql` (employees.mobile_key, leave_requests.status, business_trips, business_trip_members, outside_work).
- 방문자 예약은 아직 Airtable 방문자 베이스 사용 (VISITOR_* 환경변수 유지).
- 세션 쿠키 이름을 저장소별로 분리(readi_session / readi_session_v2).
- 필요 환경변수(미리보기 전용): DATA_BACKEND=supabase, SUPABASE_URL, SUPABASE_SECRET_KEY(Secret).
- 확인: tsc, eslint, tests/regression.cjs 통과. tests/personal-links.cjs는 main에서도 실패하던 기존 상태.
- 저장소 선택: DATA_BACKEND가 없으면 SUPABASE_URL·SUPABASE_SECRET_KEY가 있을 때만 Supabase. **전환 전까지 Production에는 Supabase 변수를 넣지 않는다.**
- 미리보기 세션 비밀값: SESSION_SECRET → SESSION_SECRET_test → (미리보기 한정) Supabase 키에서 파생.
- service_role 권한은 10월 설계에서 회수되어 있어, 앱에 필요한 최소 권한만 20261218020000 마이그레이션으로 부여.
- /api/health: 설정 여부(true/false)와 배포 커밋만 표시.

## 포탈 관리자 /admin (2026-12-18, portal 브랜치)
- 접근: 직원 세션 + employees.system_role = 'admin' (현재 박종성). 페이지·API마다 확인, 요청마다 렌더링(connection).
- 화면: 홈(어긋난 건·확인 대기·CAPS 반영일), 근태 대조(주간, 엔진 lib/engine.js = 포탈 시안과 동일), 신청 관리(잔업·연차 확인/반려/되돌리기, 잔업 확정 시간), CAPS 입력(붙여넣기 → attendance_records 덮어쓰기).
- DB: holidays 표(2026-08 ~ 2027-12), attendance_records (employee_id, work_date) 고유, 확인·반려용 열 단위 update 권한. 2026 상반기 휴일은 아직 없음.
- 테스트: tests/admin-crosscheck.cjs (네트워크 없이 가짜 데이터로 누락·신청>지문·휴가인데 출근·확인 처리·CAPS 저장 검증).

## 인사기록·월 정산 (2026-12-18)
- /admin/close: 월별 잔업·특근·출장일·통상임금, 확인서 인쇄(/api/admin/report), 서명본(overtime_signoffs, Storage signoffs/), 서명 후 변경 감지(문서번호 비교).
- /admin/people: 인사기록 목록(필터·빈칸 찾기·검색·엑셀 복사), 상세 카드(기본·개인·급여·근태 관리·업무·연차, 사진), 수정 이력(통상임금은 금액 대신 '변경'만 기록).
- 직원 동기화(DB 직접 작업, 저장소에는 데이터 없음): Airtable 마스터 기준으로 신규 9명(대표 포함) 추가, 부서명 변경(PQT→EHM, RND→연구소) 반영, 퇴사 2명, 휴대전화 이관. 신규 부서 EHM·PMM·QCA·연구소·READi 추가 (기존 코드는 남겨 둠).
- 출장 복명서: 관리자 화면에서는 업로드하지 않음. 직원 개별 로그인 후 첨부 기능은 추후 개발.

## 가오픈 준비 (2026-12-18)
- 권한: 전체 관리자(system_role admin) = 전부. 나머지는 portal_roles(메뉴 권한) + portal_user_roles. 권한 설정 화면(/admin/settings)은 전체 관리자만. 통상임금은 'wage' 권한이 있어야 보임.
- 신청 자동 대조: 잔업은 CAPS로 신청 시간이 다 인정되면 자동 통과, 아니면 '검토 필요'이고 확인 전까지 정산 제외. 유연근무는 출근 ≤ 시작, 퇴근 ≥ 종료면 통과. 연차는 휴가일 출퇴근 기록이 있으면 검토.
- 통상임금 일괄 붙여넣기(인사기록). 현재 DB 값은 직급별 더미(사원 10,000원부터 +5,000원) — 실제 값으로 교체 필요.
- 가오픈: 직원 신청 원본은 Airtable. lib/sync.ts가 Airtable → 포탈 DB를 따라감(관리자 화면 열 때 10분 간격, 데이터 입력 화면에서 수동). 포탈에서 확인·반려한 상태는 덮어쓰지 않음.
- lib/mode.ts SOFT_OPEN = true: 포탈 DB 환경에서는 앱 신청을 막고, Airtable 쓰기(방문 예약 포함)도 lib/airtable.ts에서 차단 — 토큰에 쓰기 권한이 있어도 읽기만. 운영 전환 때 false.
- 포탈 바로가기 링크: /?key=개인키&next=/admin
