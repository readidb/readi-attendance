import "server-only";

// 인사기록 (관리자 전용): employees 기본 정보 + employee_hr_cards 개인 정보 + leave_balances 연차
import { ApiError } from "@/lib/api";
import type { Admin } from "@/lib/admin";
import { eq, insert, select, signedFileUrl, update, uploadFile, upsert } from "@/lib/supabase";

export interface Person {
  id: number; employeeNo: number; name: string; department: string; position: string; email: string; hireDate: string; status: string;
  attMode: string; attFrom: string; attTo: string;
  birthDate: string; gender: string; phone: string; personalEmail: string; ext: string; address: string;
  emergencyName: string; emergencyRelation: string; emergencyPhone: string; duty: string; memo: string;
  hourlyWage: string; flatOverride: string; leftDate: string; hasPhoto: boolean;
  leaveGranted: number; leaveAdjust: number; leaveUsed: number;
}
export const CARD_KEYS = ["birthDate", "gender", "phone", "personalEmail", "ext", "address", "emergencyName", "emergencyRelation", "emergencyPhone", "duty", "memo", "hourlyWage", "flatOverride", "leftDate"] as const;
export const BASE_KEYS = ["name", "department", "position", "email", "hireDate", "attMode", "attFrom", "attTo"] as const;
const CARD_COL: Record<(typeof CARD_KEYS)[number], string> = {
  birthDate: "birth_date", gender: "gender", phone: "phone", personalEmail: "personal_email", ext: "ext", address: "address",
  emergencyName: "emergency_name", emergencyRelation: "emergency_relation", emergencyPhone: "emergency_phone", duty: "duty", memo: "memo",
  hourlyWage: "hourly_wage", flatOverride: "flat_override", leftDate: "left_date",
};
const BASE_COL: Record<(typeof BASE_KEYS)[number], string> = {
  name: "name", department: "department_code", position: "position", email: "email", hireDate: "hire_date", attMode: "att_mode", attFrom: "att_from", attTo: "att_to",
};
/** 인사기록 채움 정도 계산에 쓰는 항목 */
export const GAP_KEYS: Array<[keyof Person, string]> = [["phone", "휴대전화"], ["birthDate", "생년월일"], ["hireDate", "입사일"], ["emergencyPhone", "비상연락처"], ["address", "주소"], ["duty", "담당업무"]];
export const completeness = (p: Person) => Math.round((GAP_KEYS.filter(([k]) => p[k]).length / GAP_KEYS.length) * 100);

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

export async function listPeople(year: number): Promise<Person[]> {
  const [emps, cards, balances, leaves] = await Promise.all([
    select<Row>("employees", { select: "id,employee_no,name,department_code,position,email,hire_date,status,att_mode,att_from,att_to", order: "employee_no" }),
    select<Row>("employee_hr_cards", { select: "*" }),
    select<{ employee_id: number; granted_days: number; adjustment_days: number }>("leave_balances", { year: eq(year), select: "employee_id,granted_days,adjustment_days" }),
    select<{ employee_id: number; leave_type: string; used_days: number }>("leave_requests", { status: "not.in.(반려,취소)", start_date: `gte.${year}-01-01`, and: `(start_date.lte.${year}-12-31)`, select: "employee_id,leave_type,used_days" }),
  ]);
  const cardBy = new Map(cards.map((c) => [Number(c.employee_id), c]));
  const balBy = new Map(balances.map((b) => [b.employee_id, b]));
  return emps.filter((e) => /^\d+$/.test(s(e.employee_no))).map((e) => {
    const id = Number(e.id), c = cardBy.get(id) ?? {}, b = balBy.get(id);
    const used = leaves.filter((l) => l.employee_id === id && ["연차", "오전반차", "오후반차"].includes(l.leave_type)).reduce((t, l) => t + Number(l.used_days), 0);
    return {
      id, employeeNo: Number(e.employee_no), name: s(e.name), department: s(e.department_code), position: s(e.position), email: s(e.email), hireDate: s(e.hire_date), status: s(e.status) || "재직중",
      attMode: s(e.att_mode) || "일반", attFrom: s(e.att_from), attTo: s(e.att_to),
      birthDate: s(c.birth_date), gender: s(c.gender), phone: s(c.phone), personalEmail: s(c.personal_email), ext: s(c.ext), address: s(c.address),
      emergencyName: s(c.emergency_name), emergencyRelation: s(c.emergency_relation), emergencyPhone: s(c.emergency_phone), duty: s(c.duty), memo: s(c.memo),
      hourlyWage: s(c.hourly_wage), flatOverride: c.flat_override == null ? "" : c.flat_override ? "예" : "아니오", leftDate: s(c.left_date), hasPhoto: !!c.photo,
      leaveGranted: Number(b?.granted_days ?? 0), leaveAdjust: Number(b?.adjustment_days ?? 0), leaveUsed: used,
    };
  });
}

export async function listDepartments(): Promise<string[]> {
  const rows = await select<{ department_code: string }>("departments", { active: "not.is.false", select: "department_code", order: "department_code" });
  return rows.map((r) => r.department_code);
}

export async function personHistory(id: number): Promise<Array<{ at: string; by: string; changes: Record<string, [string, string]> }>> {
  const [rows, emps] = await Promise.all([
    select<{ changed_at: string; changed_by: number | null; changes: Record<string, [string, string]> }>("employee_hr_history", { employee_id: eq(id), select: "changed_at,changed_by,changes", order: "changed_at.desc", limit: "30" }),
    select<{ id: number; name: string }>("employees", { select: "id,name" }),
  ]);
  const names = new Map(emps.map((e) => [e.id, e.name]));
  return rows.map((r) => ({ at: r.changed_at, by: r.changed_by ? names.get(r.changed_by) ?? "" : "", changes: r.changes }));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function check(key: string, value: string) {
  if (!value) return;
  if (["birthDate", "hireDate", "attFrom", "attTo", "leftDate"].includes(key) && !DATE.test(value)) throw new ApiError("날짜는 2026-01-31 형식으로 넣어 주세요.");
  if (key === "gender" && !["남", "여"].includes(value)) throw new ApiError("성별을 확인해 주세요.");
  if (key === "attMode" && !["일반", "해외상주", "근태 관리 제외"].includes(value)) throw new ApiError("근태 관리 방식을 확인해 주세요.");
  if (key === "hourlyWage" && !/^\d{1,7}$/.test(value)) throw new ApiError("통상임금(시급)은 숫자만 넣어 주세요.");
  if (key === "flatOverride" && !["예", "아니오"].includes(value)) throw new ApiError("포괄임금 여부를 확인해 주세요.");
  if ((key === "email" || key === "personalEmail") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new ApiError("이메일 형식을 확인해 주세요.");
  if (value.length > 500) throw new ApiError("입력이 너무 깁니다.");
}

export async function savePerson(admin: Admin, employeeNo: number, input: Record<string, string>, leave: { granted: number; adjust: number }, year: number): Promise<number> {
  const before = (await listPeople(year)).find((p) => p.employeeNo === employeeNo);
  if (!before) throw new ApiError("직원을 찾지 못했습니다.", 404);
  if (!input.name?.trim()) throw new ApiError("이름은 비울 수 없습니다.");
  const changes: Record<string, [string, string]> = {};
  const base: Row = {}, card: Row = {};
  for (const k of BASE_KEYS) {
    const v = (input[k] ?? "").trim();
    check(k, v);
    if (v !== String(before[k] ?? "")) { changes[k] = [String(before[k] ?? ""), v]; base[BASE_COL[k]] = v || (k === "attMode" ? "일반" : null); }
  }
  for (const k of CARD_KEYS) {
    if (!(k in input) && k === "hourlyWage") continue; // 권한 없는 사람이 저장할 때 기존 값 유지
    const v = (input[k] ?? "").trim();
    check(k, v);
    if (v !== String(before[k] ?? "")) {
      changes[k] = [k === "hourlyWage" ? (before[k] ? "(기존 값)" : "") : String(before[k] ?? ""), k === "hourlyWage" ? (v ? "(변경)" : "") : v];
      card[CARD_COL[k]] = k === "hourlyWage" ? (v ? Number(v) : null) : k === "flatOverride" ? (v ? v === "예" : null) : v || null;
    }
  }
  if (base.department_code && !(await listDepartments()).includes(String(base.department_code))) throw new ApiError("등록된 부서가 아닙니다.");
  if (leave.granted !== before.leaveGranted || leave.adjust !== before.leaveAdjust) {
    if (![leave.granted, leave.adjust].every((n) => Number.isFinite(n) && Math.abs(n) <= 400)) throw new ApiError("연차 일수를 확인해 주세요.");
    changes.leave = [`부여 ${before.leaveGranted} / 조정 ${before.leaveAdjust}`, `부여 ${leave.granted} / 조정 ${leave.adjust}`];
  }
  if (!Object.keys(changes).length) return 0;
  if (Object.keys(base).length) await update("employees", { id: eq(before.id) }, base);
  if (Object.keys(card).length) await upsert("employee_hr_cards", [{ employee_id: before.id, ...card, updated_at: new Date().toISOString(), updated_by: Number(admin.recordId) }], "employee_id");
  if (changes.leave) {
    const has = (await select("leave_balances", { employee_id: eq(before.id), year: eq(year), select: "id", limit: "1" })).length > 0;
    if (has) await update("leave_balances", { employee_id: eq(before.id), year: eq(year) }, { granted_days: leave.granted, adjustment_days: leave.adjust, updated_at: new Date().toISOString() });
    else await insert("leave_balances", { employee_id: before.id, year, granted_days: leave.granted, adjustment_days: leave.adjust });
  }
  await insert("employee_hr_history", { employee_id: before.id, changed_by: Number(admin.recordId), changes });
  return Object.keys(changes).length;
}

export async function savePhoto(admin: Admin, employeeNo: number, file: File): Promise<void> {
  if (!file.type.startsWith("image/")) throw new ApiError("사진 파일(이미지)만 올릴 수 있습니다.");
  if (file.size > 5 * 1024 * 1024) throw new ApiError("사진은 5MB까지 올릴 수 있습니다.");
  const rows = await select<{ id: number }>("employees", { employee_no: eq(employeeNo), select: "id", limit: "1" });
  if (!rows[0]) throw new ApiError("직원을 찾지 못했습니다.", 404);
  const ext = (file.name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] ?? ".jpg").toLowerCase();
  const path = `people/${employeeNo}-${Date.now()}${ext}`;
  await uploadFile(path, await file.arrayBuffer(), file.type);
  await upsert("employee_hr_cards", [{ employee_id: rows[0].id, photo: { path, name: file.name, at: new Date().toISOString() }, updated_at: new Date().toISOString(), updated_by: Number(admin.recordId) }], "employee_id");
  await insert("employee_hr_history", { employee_id: rows[0].id, changed_by: Number(admin.recordId), changes: { photo: ["", "사진 변경"] } });
}

export async function photoUrl(employeeNo: number): Promise<string | null> {
  const rows = await select<{ id: number }>("employees", { employee_no: eq(employeeNo), select: "id", limit: "1" });
  if (!rows[0]) return null;
  const cards = await select<{ photo: { path: string } | null }>("employee_hr_cards", { employee_id: eq(rows[0].id), select: "photo", limit: "1" });
  return cards[0]?.photo?.path ? signedFileUrl(cards[0].photo.path) : null;
}

/** 통상임금 일괄 입력: [{ key: 사번 또는 이름, wage }] */
export async function saveWages(admin: Admin, rows: Array<{ key: string; wage: number }>): Promise<{ saved: number; unknown: string[] }> {
  const emps = await select<{ id: number; employee_no: string; name: string; status: string }>("employees", { select: "id,employee_no,name,status" });
  const unknown: string[] = [];
  const payload: Row[] = [];
  const history: Row[] = [];
  for (const r of rows) {
    const key = r.key.trim();
    const hits = /^\d+$/.test(key) ? emps.filter((e) => e.employee_no === key) : emps.filter((e) => e.name === key && e.status !== "퇴사");
    if (hits.length !== 1 || !Number.isInteger(r.wage) || r.wage < 0 || r.wage > 9_999_999) { unknown.push(key); continue; }
    payload.push({ employee_id: hits[0].id, hourly_wage: r.wage, updated_at: new Date().toISOString(), updated_by: Number(admin.recordId) });
    history.push({ employee_id: hits[0].id, changed_by: Number(admin.recordId), changes: { hourlyWage: ["", "(일괄 입력)"] } });
  }
  for (let i = 0; i < payload.length; i += 200) await upsert("employee_hr_cards", payload.slice(i, i + 200), "employee_id");
  for (const h of history) await insert("employee_hr_history", h);
  return { saved: payload.length, unknown };
}
