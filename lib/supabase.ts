import "server-only";

// Supabase REST(PostgREST)를 서버에서만 호출한다. 비밀 키는 브라우저로 나가지 않는다.
function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase 환경변수가 설정되지 않았습니다.");
  return { url: url.replace(/\/$/, ""), key };
}

function headers(extra?: Record<string, string>): Record<string, string> {
  const { key } = config();
  return {
    apikey: key,
    ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
    "Content-Type": "application/json",
    ...extra,
  };
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const { url } = config();
  const response = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: headers(init.headers as Record<string, string>), cache: "no-store" });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Supabase request failed", response.status, detail.slice(0, 500));
    if (response.status === 409) throw new SupabaseConflict();
    throw new Error("근태 데이터 서버와 통신하지 못했습니다.");
  }
  return response;
}

export class SupabaseConflict extends Error {
  constructor() {
    super("이미 같은 내용이 등록되어 있습니다.");
  }
}

/** 예: select("overtime_requests", { emp_no: "eq.37516", select: "work_date,hours" }) */
export async function select<T>(table: string, query: Record<string, string>): Promise<T[]> {
  const params = new URLSearchParams(query);
  const response = await request(`${table}?${params.toString()}`);
  return (await response.json()) as T[];
}

export async function insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const response = await request(table, {
    method: "POST",
    body: JSON.stringify(row),
    headers: { Prefer: "return=representation" },
  });
  const rows = (await response.json()) as T[];
  return rows[0];
}

/** PostgREST 필터 값에 넣을 문자열 (쉼표·괄호가 있으면 따옴표로 감싼다) */
export function eq(value: string | number): string {
  const text = String(value);
  return `eq.${/[,()"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text}`;
}
