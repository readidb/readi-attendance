// 운영 모드 스위치 (서버 전용 모듈들이 같이 쓴다)
// 가오픈: 직원 신청·방문 예약의 원본은 Airtable(운영 앱). 포탈 DB를 쓰는 환경에서는 Airtable을 읽기만 한다.
// 운영 전환 때 false로 바꾼다.
export const SOFT_OPEN = true;

/** 이 배포가 포탈 DB(Supabase)를 쓰는지: DATA_BACKEND가 없으면 Supabase 접속정보 유무로 판단 */
export function usesSupabase(): boolean {
  const explicit = process.env.DATA_BACKEND;
  if (explicit) return explicit === "supabase";
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

/** 가오픈 중 포탈 DB 환경에서는 Airtable 쓰기 금지 (운영 앱은 해당 없음) */
export const airtableReadOnly = () => SOFT_OPEN && usesSupabase();
