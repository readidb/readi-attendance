import "server-only";

// 포탈 관리자(/admin) 데이터: Supabase 전용. 직원 앱과 같은 세션을 쓰고, 관리자 여부는 employees.system_role로 판단.
import { connection } from "next/server";
import { ApiError } from "@/lib/api";
import { requireActiveEmployee } from "@/lib/auth";
import * as Engine from "@/lib/engine.js";
import type { EngineCaps, EngineDay, EngineRequest } from "@/lib/engine";
import { backend } from "@/lib/store";
import { eq, select, update, upsert } from "@/lib/supabase";
import type { Employee } from "@/lib/types";

export type Admin = Employee & { role: "admin" };

export async function requireAdmin(): Promise<Admin | null> {
  await connection(); // 빌드 때 미리 그리지 않고, 요청마다 새로 읽는다
  if (backend !== "supabase") return null;
  const employee = await requireActiveEmployee();
  if (!employee) return null;
  const rows = await select<{ system_role: string }>("employees", { id: eq(employee.recordId), select: "system_role", limit: "1" });
  return rows[0]?.system_role === "admin" ? { ...employee, role: "admin" } : null;
}

/* ---------- 직원 ---------- */
export interface StaffRow { id: number; employeeNo: number; name: string; department: string; position: string; status: string }
export async function listStaff(): Promise<StaffRow[]> {
  const rows = await select<{ id: number; employee_no: string; name: string; position: string | null; status: string | null; departments: { department_name: string } | null }>(
    "employees", { select: "id,employee_no,name,position,status,departments(department_name)", order: "employee_no" });
  return rows
    .filter((r) => /^\d+$/.test(r.employee_no))
    .map((r) => ({ id: r.id, employeeNo: Number(r.employee_no), name: r.name, department: r.departments?.department_name ?? "", position: r.position ?? "", status: r.status ?? "재직중" }));
}

/* ---------- 신청 ---------- */
export type RequestKind = "overtime" | "leave" | "flexible" | "outside";
export interface AdminRequest {
  key: string; kind: RequestKind; id: number; employeeNo: number; name: string; department: string;
  type: string; from: string; to: string; detail: string; reason: string; status: string; submittedAt: string;
  hours?: number; confirmedHours?: number | null;
}

const KST = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const KST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
function endLabel(iso: string, day: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.valueOf())) return "";
  return (KST_DAY.format(d) > day ? "+" : "") + KST.format(d);
}

export async function listRequests(from: string, to: string): Promise<AdminRequest[]> {
  const staff = new Map((await listStaff()).map((s) => [s.id, s]));
  const range = (col: string) => ({ [col]: `gte.${from}`, and: `(${col}.lte.${to})` });
  const [ot, lv, fx, ow] = await Promise.all([
    select<{ id: number; employee_id: number; work_date: string; schedule_code: string; planned_end_at: string; requested_hours: number; confirmed_hours: number | null; meal_internal: boolean; meal_external: boolean; is_holiday_work: boolean; reason: string | null; verification_status: string | null; submitted_at: string }>(
      "overtime_requests", { ...range("work_date"), select: "id,employee_id,work_date,schedule_code,planned_end_at,requested_hours,confirmed_hours,meal_internal,meal_external,is_holiday_work,reason,verification_status,submitted_at" }),
    select<{ id: number; employee_id: number; leave_type: string; start_date: string; end_date: string; used_days: number; reason: string | null; status: string; submitted_at: string }>(
      "leave_requests", { start_date: `lte.${to}`, end_date: `gte.${from}`, select: "id,employee_id,leave_type,start_date,end_date,used_days,reason,status,submitted_at" }),
    select<{ id: number; employee_id: number; work_date: string; schedule_code: string; note: string | null; submitted_at: string }>(
      "flexible_work_requests", { ...range("work_date"), select: "id,employee_id,work_date,schedule_code,note,submitted_at" }),
    select<{ id: number; employee_id: number; work_date: string; depart_time: string | null; return_time: string | null; purpose: string; place: string; created_at: string }>(
      "outside_work", { ...range("work_date"), select: "id,employee_id,work_date,depart_time,return_time,purpose,place,created_at" }),
  ]);
  const who = (id: number) => staff.get(id) ?? { employeeNo: 0, name: `#${id}`, department: "" };
  const base = (kind: RequestKind, id: number, employeeId: number) => {
    const s = who(employeeId);
    return { key: `${kind}-${id}`, kind, id, employeeNo: s.employeeNo, name: s.name, department: s.department };
  };
  const hm = (t: string | null) => (t ? t.slice(0, 5) : "");
  return [
    ...ot.map((r) => ({
      ...base("overtime", r.id, r.employee_id), type: r.is_holiday_work ? "특근" : "잔업", from: r.work_date, to: r.work_date,
      detail: `${r.schedule_code.replace(/\s/g, "")} → ${endLabel(r.planned_end_at, r.work_date)} · ${Number(r.requested_hours)}h${r.meal_external ? " · 외부식사" : r.meal_internal ? " · 사내식사" : ""}`,
      reason: r.reason ?? "", status: r.verification_status || "신청", submittedAt: r.submitted_at,
      hours: Number(r.requested_hours), confirmedHours: r.confirmed_hours == null ? null : Number(r.confirmed_hours),
    })),
    ...lv.map((r) => ({
      ...base("leave", r.id, r.employee_id), type: r.leave_type, from: r.start_date, to: r.end_date,
      detail: `${Number(r.used_days)}일`, reason: r.reason ?? "", status: r.status, submittedAt: r.submitted_at,
    })),
    ...fx.map((r) => ({
      ...base("flexible", r.id, r.employee_id), type: "유연근무", from: r.work_date, to: r.work_date,
      detail: r.schedule_code, reason: r.note ?? "", status: "등록", submittedAt: r.submitted_at,
    })),
    ...ow.map((r) => ({
      ...base("outside", r.id, r.employee_id), type: "외근", from: r.work_date, to: r.work_date,
      detail: `${hm(r.depart_time) || "—"} ~ ${hm(r.return_time) || "—"}`, reason: [r.purpose, r.place].filter(Boolean).join(" / "), status: "등록", submittedAt: r.created_at,
    })),
  ].sort((a, b) => b.from.localeCompare(a.from) || a.name.localeCompare(b.name, "ko"));
}

export async function setRequestStatus(kind: RequestKind, id: number, status: "확인" | "반려" | "신청", confirmedHours?: number | null): Promise<void> {
  let changed = 0;
  if (kind === "overtime") {
    const values: Record<string, unknown> = { verification_status: status === "신청" ? null : status };
    if (confirmedHours !== undefined) values.confirmed_hours = confirmedHours;
    changed = await update("overtime_requests", { id: eq(id) }, values);
  } else if (kind === "leave") {
    changed = await update("leave_requests", { id: eq(id) }, { status });
  } else {
    throw new ApiError("이 신청은 확인 절차가 없습니다.");
  }
  if (!changed) throw new ApiError("신청을 찾지 못했습니다.", 404);
}

/* ---------- CAPS ---------- */
export async function saveCaps(rows: EngineCaps[]): Promise<{ saved: number; unknown: number[]; from: string; to: string }> {
  const idByNo = new Map((await listStaff()).map((s) => [s.employeeNo, s.id]));
  const unknown = new Set<number>();
  const hms = (t: string | null) => (t && /^\d{1,2}:\d{2}/.test(t) ? t.slice(0, 5) : null);
  const payload: Record<string, unknown>[] = [];
  for (const r of rows) {
    const id = idByNo.get(r.emp);
    if (!id) { unknown.add(r.emp); continue; }
    payload.push({ employee_id: id, work_date: r.date, clock_in_time: hms(r.in), clock_out_time: hms(r.out), note: r.kind ?? null, legacy_source: "caps", legacy_match_key: `${r.emp}|${r.date}` });
  }
  let saved = 0;
  for (let i = 0; i < payload.length; i += 500) saved += await upsert("attendance_records", payload.slice(i, i + 500), "employee_id,work_date");
  const dates = rows.map((r) => r.date).sort();
  return { saved, unknown: [...unknown], from: dates[0] ?? "", to: dates[dates.length - 1] ?? "" };
}

export async function capsSummary(): Promise<{ last: string | null; months: Array<{ month: string; rows: number }> }> {
  const rows = await select<{ work_date: string }>("attendance_records", { select: "work_date", order: "work_date.desc", limit: "5000" });
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.work_date.slice(0, 7), (by.get(r.work_date.slice(0, 7)) ?? 0) + 1);
  return { last: rows[0]?.work_date ?? null, months: [...by].map(([month, n]) => ({ month, rows: n })) };
}

/* ---------- 근태 대조 (엔진) ---------- */
export interface CheckRow { day: EngineDay; name: string; department: string; issues: string[]; nocaps: boolean }
export const ISSUES = [
  ["miss", "지문 누락"], ["noreq", "신청 없음"], ["over", "신청 > 지문"], ["conflict", "휴가인데 출근"], ["nocaps", "CAPS에 없음"],
] as const;

export async function crossCheck(from: string, to: string): Promise<{ rows: CheckRow[]; lastCaps: string | null }> {
  const staff = await listStaff();
  const byId = new Map(staff.map((s) => [s.id, s]));
  const pad = Engine.addDays(from, -7);
  const [caps, hol, reqs] = await Promise.all([
    select<{ employee_id: number; work_date: string; clock_in_time: string | null; clock_out_time: string | null; note: string | null }>(
      "attendance_records", { work_date: `gte.${from}`, and: `(work_date.lte.${to})`, select: "employee_id,work_date,clock_in_time,clock_out_time,note" }),
    select<{ holiday_date: string; name: string }>("holidays", { select: "holiday_date,name" }),
    listRequests(pad, to),
  ]);
  const capsRows: EngineCaps[] = caps.flatMap((c) => {
    const s = byId.get(c.employee_id);
    return s ? [{ emp: s.employeeNo, date: c.work_date, kind: c.note, in: c.clock_in_time?.slice(0, 5) ?? null, out: c.clock_out_time?.slice(0, 5) ?? null, name: s.name }] : [];
  });
  const requests: EngineRequest[] = reqs.flatMap((r): EngineRequest[] => {
    if (r.kind === "flexible") return [];
    const status = r.status === "반려" || r.status === "취소" ? r.status : "확인";
    if (r.kind === "overtime") {
      const m = r.detail.match(/^(\S+)\s→\s(\+?\d{2}:\d{2})/);
      const meal = r.detail.includes("외부식사") ? "외부" : r.detail.includes("사내식사") ? "사내" : null;
      return [{ id: r.key, emp: r.employeeNo, type: "잔업", from: r.from, to: r.to, status, flex: m?.[1], end: m?.[2], meal, reason: r.reason, src: "앱" }];
    }
    if (r.kind === "outside") {
      const [i, o] = r.detail.split(" ~ ").map((t) => (t === "—" ? undefined : t));
      return [{ id: r.key, emp: r.employeeNo, type: "외근", from: r.from, to: r.to, status, in: i, out: o, reason: r.reason, src: "포탈" }];
    }
    return [{ id: r.key, emp: r.employeeNo, type: r.type, from: r.from, to: r.to, status, reason: r.reason, src: "앱" }];
  });
  const eng = Engine.build({
    employees: staff.map((s) => ({ id: s.employeeNo, name: s.name, dept: s.department, rank: s.position, status: s.status })),
    holidays: hol.map((h) => ({ date: h.holiday_date, name: h.name })),
    caps: capsRows,
    requests,
  });
  const lastCaps = capsRows.map((c) => c.date).sort().at(-1) ?? null;
  const capsKeys = new Set(capsRows.map((c) => `${c.emp}|${c.date}`));
  const rows: CheckRow[] = [];
  const info = (emp: number) => staff.find((s) => s.employeeNo === emp);
  for (const d of eng.days(from, to)) {
    if (!d.warn) continue;
    const issues = [
      d.cat === "miss" && "지문 누락",
      (d.cat === "noreq" || d.chkCat === "noreq") && "신청 없음",
      d.chkCat === "over" && "신청 > 지문",
      d.chkCat === "conflict" && "휴가인데 출근",
    ].filter(Boolean) as string[];
    rows.push({ day: d, name: info(d.emp)?.name ?? String(d.emp), department: info(d.emp)?.department ?? "", issues: issues.length ? issues : [d.judge.replace("⚠ ", "")], nocaps: false });
  }
  // 신청은 있는데 CAPS에 그 직원·날짜 줄이 없는 경우 (CAPS 반영일 이전 근무일만)
  const seen = new Set(rows.map((r) => `${r.day.emp}|${r.day.date}`));
  for (const r of requests) {
    if (r.status === "반려" || r.status === "취소") continue;
    for (let d = r.from, g = 0; d <= r.to && g < 60; d = Engine.addDays(d, 1), g++) {
      const k = `${r.emp}|${d}`;
      if (d < from || d > to || !lastCaps || d > lastCaps || eng.isHoliday(d) || capsKeys.has(k) || seen.has(k)) continue;
      seen.add(k);
      rows.push({ day: eng.day(r.emp, d), name: info(r.emp)?.name ?? String(r.emp), department: info(r.emp)?.department ?? "", issues: ["CAPS에 없음"], nocaps: true });
    }
  }
  rows.sort((a, b) => a.day.date.localeCompare(b.day.date) || a.name.localeCompare(b.name, "ko"));
  return { rows, lastCaps };
}
