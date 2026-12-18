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

/** 같은 키(onConflict)가 있으면 덮어쓰기 */
export async function upsert(table: string, rows: Record<string, unknown>[], onConflict: string): Promise<number> {
  if (!rows.length) return 0;
  await request(`${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
    method: "POST",
    body: JSON.stringify(rows),
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
  return rows.length;
}

/** 조건에 맞는 행의 일부 열 수정. 수정된 행 수를 돌려준다. */
export async function update(table: string, filter: Record<string, string>, values: Record<string, unknown>): Promise<number> {
  const params = new URLSearchParams(filter);
  const response = await request(`${table}?${params.toString()}`, {
    method: "PATCH",
    body: JSON.stringify(values),
    headers: { Prefer: "return=representation" },
  });
  return ((await response.json()) as unknown[]).length;
}

/* ---------- 파일 (Storage, 비공개 버킷 portal-files) ---------- */
const BUCKET = "portal-files";

export async function uploadFile(path: string, data: ArrayBuffer, contentType: string): Promise<void> {
  const { url } = config();
  const response = await fetch(`${url}/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST",
    headers: { ...headers({ "Content-Type": contentType || "application/octet-stream" }), "x-upsert": "true" },
    body: data,
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("Supabase upload failed", response.status, (await response.text()).slice(0, 300));
    throw new Error("파일을 올리지 못했습니다.");
  }
}

/** 5분짜리 내려받기 주소 */
export async function signedFileUrl(path: string): Promise<string> {
  const { url } = config();
  const response = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ expiresIn: 300 }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("파일을 찾지 못했습니다.");
  const data = (await response.json()) as { signedURL?: string };
  if (!data.signedURL) throw new Error("파일을 찾지 못했습니다.");
  return `${url}/storage/v1${data.signedURL}`;
}

export async function removeRows(table: string, filter: Record<string, string>): Promise<void> {
  const params = new URLSearchParams(filter);
  await request(`${table}?${params.toString()}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}
