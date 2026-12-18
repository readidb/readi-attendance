# READi 업무포탈 — 작업 인계서

> Claude Code가 "업무포탈" 작업을 이어받을 때 읽는 문서. 마지막 갱신: 2026-12-18.
> 이 저장소는 **공개(public)** 상태다. 개인정보·토큰·키 값은 절대 커밋하지 않는다.

## 1. 한 줄 요약
기존 직원 근태 앱(이 저장소, Next.js) 안에 **관리자용 업무포탈 `/admin`** 을 만들고 있다.
저장소는 Airtable(운영) → Supabase(포탈 DB)로 옮기는 중이며, 지금은 **가오픈(soft open)** 단계.

- 작업 브랜치: **`portal`** (main = 운영 앱, 직원 사용 중. 직접 건드리지 않는다)
- 테스트 주소: `https://readi-attendance-git-portal-read-i-database.vercel.app`
  - 포탈 바로가기: `/?key=개인키&next=/admin`
  - 환경 점검: `/api/health` (설정 여부만 true/false)
- 운영 주소: `https://readi-attendance.vercel.app` (main, Airtable)

## 2. 사용자
- 종성 (BSC팀 운영기획, 이 프로젝트 담당). **개발 지식이 거의 없다.**
- 본인만 할 수 있는 일(로그인, 결제, 토큰·비밀값 입력, Vercel 대시보드 설정)을 빼고는 **Claude가 전부 직접** 한다.
  사용자에게 시킬 때는 "어느 화면 → 어느 버튼 → 무엇을 입력"까지 구체적으로 적는다.
- 답변은 **한국어**, **결론 → 근거 → 실행** 순서, 표 활용, 비판적 의견 포함, 선택지는 하나를 추천.
- 비밀값을 채팅에 붙이지 않도록 안내한다. 붙였으면 다시 적지 말고 교체를 권한다.

## 3. 구조
```
직원 → 근태 앱 (/) ──저장──▶ Airtable (운영, 가오픈 중 원본)
                                 │ 읽기 전용 동기화 (lib/sync.ts, 10분 간격)
                                 ▼
관리자 → 업무포탈 (/admin) ◀──▶ Supabase "readi-portal" (서울, ap-northeast-2)
```
| 파일 | 역할 |
|---|---|
| `lib/mode.ts` | `SOFT_OPEN`(가오픈 스위치), `usesSupabase()`, `airtableReadOnly()` |
| `lib/store.ts` | 직원 앱의 저장소 분기 (Airtable / Supabase). 가오픈 중 Supabase 쪽 앱 신청은 막음 |
| `lib/airtable.ts` | Airtable 호출. **가오픈 중 포탈 환경에서는 쓰기 차단** |
| `lib/supabase.ts` | Supabase REST(PostgREST)·Storage 호출 (서버 전용, 비밀 키) |
| `lib/admin.ts` | 포탈 권한(`requireAdmin(perm)`), 신청 목록, CAPS 저장, 판정 엔진 연결(`engineFor`), 자동 대조, 출장, 월 정산, 권한 설정 |
| `lib/people.ts` | 인사기록(카드·이력·사진·연차·통상임금 일괄) |
| `lib/sync.ts` | Airtable → Supabase 동기화 (신청 3종 + 직원 접속키) |
| `lib/engine.js` | 근태 판정 엔진 (claude.ai 시안과 같은 파일, UMD). 타입은 `lib/engine.d.ts` |
| `lib/report.ts` | 월 잔업·특근 확인서(인쇄용 HTML) |
| `app/admin/*` | 포탈 화면. 모든 페이지·API가 `requireAdmin("권한키")` 로 막혀 있음 |
| `supabase/migrations/*` | DB 변경 기록 (Supabase에 이미 적용됨. 새 변경도 여기에 파일로 남긴다) |
| `REBUILD_STATUS.md` | 날짜별 작업 기록 |

### 포탈 메뉴와 권한 키
| 메뉴 | 주소 | 권한 키 |
|---|---|---|
| 홈 | `/admin` | (포탈 접근 가능하면) |
| 근태 대조 | `/admin/check` | `check` |
| 출장·외근 | `/admin/trips` | `trips` |
| 신청 관리 | `/admin/requests` | `requests` |
| 월 정산·서명 | `/admin/close` | `close` |
| 인사기록 | `/admin/people` | `people` (통상임금은 `wage` 추가 필요) |
| 데이터 입력 (Airtable 동기화·CAPS) | `/admin/caps` | `caps` |
| 권한 설정 | `/admin/settings` | 전체 관리자만 |

- 전체 관리자 = `employees.system_role = 'admin'` (현재 사용자 본인 1명). 나머지는 `portal_roles` / `portal_role_permissions` / `portal_user_roles`.
- 미리 만든 역할: `인사담당` (wage 제외 전부). 사람은 아직 안 넣음 — 사용자가 요청하면 넣는다.

## 4. 업무 규칙 (사용자가 정한 것)
- 결재는 Teams로 각 팀이 받는다(포탈 밖). MS 관리자 권한 없음. CAPS(지문)는 엑셀만 내려받을 수 있다 → 붙여넣기로 입력. **어제 날짜까지** 받아야 오탐이 없다.
- **출장**: 출장 신청이 있으면 지문 없어도 정상. 출장 코드 자동 부여(`BT-연월-번호`). 계획서는 등록 때 첨부. **복명서는 다녀온 뒤 직원이 개별 로그인해서 첨부(미개발)** — 관리자 화면에 업로드 칸 없음.
- **외근**: 구두 보고 후 출발. 지문 없으면 출발·복귀 시각으로 계산.
- **잔업 수당 계산은 재무 몫.** 포탈은 통상임금·출장 여부·잔업 시간까지만.
- **자동 대조**: 앱 신청 시간(유연근무·잔업)이 CAPS와 맞으면 자동 통과, 아니면 '검토 필요'. 검토 필요한 잔업은 관리자가 확인해야 정산 포함. 인정 시간 = min(신청, CAPS).
- 일본 상주 지사장 1명 → `att_mode = '해외상주'` (인사기록 카드 '근태 관리'에서 설정).
- 통상임금은 현재 **더미값**(사원 10,000원부터 직급당 +5,000원). 실제 값은 사용자가 나중에 일괄 붙여넣기로 넣는다.

## 5. 반드시 지킬 것
1. **운영 Airtable 베이스(`app4nAAb3cL0K8qmB`)에 쓰지 않는다.** 읽기만. (코드에서도 가오픈 중 차단됨)
2. **main 브랜치·운영 배포·Vercel Production 환경변수는 사용자 승인 없이 바꾸지 않는다.** 배포는 보류 상태.
3. **Production 환경에 `SUPABASE_URL`/`SUPABASE_SECRET_KEY`를 넣으면 운영 앱이 Supabase로 바뀐다** (`usesSupabase()`가 접속정보로 판단). 운영 전환 전까지 금지.
4. 개인정보(전화번호·생년월일·통상임금 등)·키·토큰을 저장소·커밋·로그에 넣지 않는다. 데이터 작업은 DB에서 직접.
5. Supabase `service_role` 권한은 10월 설계에서 회수되어 있다. 새 표·열을 쓰면 **필요한 최소 grant를 마이그레이션에 같이** 넣는다.
6. `employees`의 재직상태·권한 변경과 직원 추가는 DB 보호 트리거(`readi_rbac_guard_employees`)가 서비스 키로는 막는다(의도된 설계). 필요하면 DB 소유자 연결(SQL)로 처리하고 사용자에게 알린다.
7. 이 Next.js(16)는 학습 데이터와 다르다 → `AGENTS.md` 참고. `params`/`searchParams`/`cookies`는 await, 관리자 페이지는 `connection()`으로 요청마다 렌더링(`requireAdmin`이 처리).
8. Vercel 함수 지역은 서울(`vercel.json` → `icn1`). DB 조회는 한 화면에서 반복하지 않는다(`cache()` 사용).

## 6. 작업 방법
```bash
git checkout portal && git pull
npm ci
npx tsc --noEmit && npm run lint          # 타입·코드 검사
node tests/regression.cjs                  # 직원 앱 회귀 (Airtable 모의)
node tests/admin-crosscheck.cjs            # 포탈: 대조·출장·정산·인사·동기화 (네트워크 없음)
npm run build                              # 빌드 때 DB 조회가 일어나면 실패하는지 확인
git push origin portal                     # 미리보기 자동 배포 (1~2분)
```
- `tests/personal-links.cjs`는 main에서도 실패하던 기존 상태(손대지 않음).
- DB 변경: `supabase/migrations/YYYYMMDDHHMMSS_이름.sql` 파일로 남기고 Supabase에도 적용. 데이터(개인정보)는 파일에 넣지 않는다.
- 변경 뒤 `REBUILD_STATUS.md`에 한 단락 추가.

## 7. 현재 상태 (2026-12-18)
| 구분 | 상태 |
|---|---|
| 포탈 메뉴 7개 + 권한 설정 | ✅ 미리보기에서 동작 확인 (인사기록 이력·사진 확인됨) |
| 직원 명단 | ✅ Airtable과 일치 (재직 42, 퇴사 2) |
| Airtable 동기화 | ⏳ 미리보기 환경에 `AIRTABLE_TOKEN`·`AIRTABLE_BASE_ID`가 아직 없음. 사용자가 기존 변수에 Preview 체크 예정 → 그 뒤 재배포하고 '올해 전체 맞추기' 실행·검증 |
| 테스트 신청 3건 (12/18, 사용자 본인, legacy_source 없음) | 남아 있음. 사용자 확인 후 삭제 |

## 8. 남은 일 (우선순위)
1. 동기화 검증: 올해 전체 동기화 → 직원별 잔여 연차를 Airtable 값과 대조
2. 인사담당자 초대 (사용자가 요청하면): 권한 설정에 추가 + `/?key=그분키&next=/admin` 링크 안내. Vercel Deployment Protection(미리보기 로그인 요구) 해제 필요할 수 있음
3. 직원용 기능: 출장 복명서 개별 첨부, 직원 본인 출장 신청
4. 재직상태 변경(퇴사 처리) 기능 — 보호 트리거 때문에 방식 결정 필요
5. 2026 상반기 휴일 입력 (`holidays` 표는 2026-08 이후만 있음)
6. 운영 전환(날짜 미정, 결제·배포 보류): Vercel Pro, 저장소 비공개, 2026 신청·공지 이관, `SOFT_OPEN=false`, main 병합, 1월 병행 운영
7. 전사 포탈 확장: 게시판, 규정·매뉴얼, 일정, 직원 검색, 이메일 로그인(10월 설계의 Supabase Auth)

## 9. 참고
- 근태 판정 규칙·화면 흐름의 원본 시안: claude.ai 아티팩트 "READi 업무포탈"(시안 역할 종료, 참고용).
- 10월에 만든 기존 Supabase 구조(직원·부서·RBAC·차량·방문·프로젝트)는 그대로 두고 덧붙이는 방식으로 작업한다.
