import "server-only";

// 포탈 관리자(/admin) 데이터: Supabase 전용. 직원 앱과 같은 세션을 쓰고, 관리자 여부는 employees.system_role로 판단.
import { connection } from "next/server";
import { ApiError } from "@/lib/api";
import { cache } from "react";
import { sessionRecordId } from "@/lib/auth";
import * as Engine from "@/lib/engine.js";
import type { EngineCaps, EngineDay, EngineMonthRow, EngineRequest } from "@/lib/engine";
import { backend } from "@/lib/store";
import { eq, insert, removeRows, select, signedFileUrl, update, uploadFile, upsert } from "@/lib/supabase";

/** 포탈 메뉴 권한. 전체 관리자(employees.system_role = 'admin')는 전부 가진다. */
export const PERMS = [
  ["check", "근태 대조"], ["trips", "출장·외근"], ["requests", "신청 관리"], ["close", "월 정산·서명"],
  ["people", "인사기록"], ["wage", "통상임금 보기·입력"], ["caps", "CAPS 입력·Airtable 동기화"], ["settings", "권한 설정"],
] as const;
export type PermKey = (typeof PERMS)[number][0];
export interface Admin { recordId: string; employeeNo: number; name: string; superAdmin: boolean; roleName: string; perms: PermKey[] }

// 쿠키 → 직원 1건 + (일반 관리자면) 역할 권한. 같은 요청 안에서는 결과를 재사용.
const loadAccess = cache(async (): Promise<Admin | null> => {
  await connection(); // 빌드 때 미리 그리지 않고, 요청마다 새로 읽는다
  if (backend !== "supabase") return null;
  const id = await sessionRecordId();
  if (!id || !/^\d+$/.test(id)) return null;
  const rows = await select<{ id: number; employee_no: string; name: string; status: string | null; system_role: string; account_enabled: boolean; portal_user_roles: { portal_roles: { name: string; portal_role_permissions: Array<{ perm_key: string }> } | null } | null }>(
    "employees", { id: eq(id), select: "id,employee_no,name,status,system_role,account_enabled,portal_user_roles(portal_roles(name,portal_role_permissions(perm_key)))", limit: "1" });
  const r = rows[0];
  if (!r || r.status !== "재직중" || !r.account_enabled) return null;
  const base = { recordId: String(r.id), employeeNo: Number(r.employee_no), name: r.name };
  if (r.system_role === "admin") return { ...base, superAdmin: true, roleName: "전체 관리자", perms: PERMS.map(([k]) => k) };
  const role = r.portal_user_roles?.portal_roles;
  const valid = new Set<string>(PERMS.map(([k]) => k));
  // 권한 설정은 전체 관리자만 (스스로 권한을 늘리는 것을 막기 위해 역할로는 줄 수 없음)
  const perms = (role?.portal_role_permissions ?? []).map((p) => p.perm_key).filter((k): k is PermKey => valid.has(k) && k !== "settings");
  return perms.length ? { ...base, superAdmin: false, roleName: role?.name ?? "", perms } : null;
});

/** 포탈 접근 확인. perm을 주면 그 메뉴 권한까지 확인한다. */
export async function requireAdmin(perm?: PermKey): Promise<Admin | null> {
  const a = await loadAccess();
  if (!a) return null;
  return !perm || a.perms.includes(perm) ? a : null;
}

/* ---------- 직원 ---------- */
export interface StaffRow { id: number; employeeNo: number; name: string; department: string; position: string; status: string; attMode: string; attFrom: string | null; attTo: string | null }
export const listStaff = cache(async (): Promise<StaffRow[]> => {
  const rows = await select<{ id: number; employee_no: string; name: string; position: string | null; status: string | null; att_mode: string; att_from: string | null; att_to: string | null; departments: { department_name: string } | null }>(
    "employees", { select: "id,employee_no,name,position,status,att_mode,att_from,att_to,departments(department_name)", order: "employee_no" });
  return rows
    .filter((r) => /^\d+$/.test(r.employee_no))
    .map((r) => ({ id: r.id, employeeNo: Number(r.employee_no), name: r.name, department: r.departments?.department_name ?? "", position: r.position ?? "", status: r.status ?? "재직중", attMode: r.att_mode, attFrom: r.att_from, attTo: r.att_to }));
});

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

export interface Review { state: "auto" | "review" | "wait"; note: string }

/** 기간의 CAPS·신청·출장·휴일로 판정 엔진을 만든다 (근태 대조·월 정산 공용) */
export async function engineFor(from: string, to: string) {
  const staff = await listStaff();
  const byId = new Map(staff.map((s) => [s.id, s]));
  const pad = Engine.addDays(from, -7);
  const [caps, hol, reqs, trips, cards] = await Promise.all([
    select<{ employee_id: number; work_date: string; clock_in_time: string | null; clock_out_time: string | null; note: string | null }>(
      "attendance_records", { work_date: `gte.${from}`, and: `(work_date.lte.${to})`, select: "employee_id,work_date,clock_in_time,clock_out_time,note" }),
    select<{ holiday_date: string; name: string }>("holidays", { select: "holiday_date,name" }),
    listRequests(pad, to),
    listTrips(pad, to),
    select<{ employee_id: number; flat_override: boolean | null; hourly_wage: number | null }>("employee_hr_cards", { select: "employee_id,flat_override,hourly_wage" }),
  ]);
  const cardBy = new Map(cards.map((c) => [c.employee_id, c]));
  const capsRows: EngineCaps[] = caps.flatMap((c) => {
    const s = byId.get(c.employee_id);
    return s ? [{ emp: s.employeeNo, date: c.work_date, kind: c.note, in: c.clock_in_time?.slice(0, 5) ?? null, out: c.clock_out_time?.slice(0, 5) ?? null, name: s.name }] : [];
  });
  const requests: EngineRequest[] = reqs.flatMap((r): EngineRequest[] => {
    if (r.kind === "flexible") return [];
    // 기본은 인정. 잔업 중 CAPS와 안 맞는 '신청' 건은 아래 자동 대조 뒤 '신청'(미확인)으로 돌린다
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
  for (const t of trips) {
    for (const m of t.members) {
      requests.push({ id: `trip-${t.code}-${m.employeeNo}`, emp: m.employeeNo, type: t.tripType, from: t.startDate, to: t.endDate, status: t.status === "취소" ? "취소" : "확인", in: t.departTime ?? undefined, reason: `${t.code} ${t.purpose}`, src: "출장" });
    }
  }
  const build = () => Engine.build({
    employees: staff.map((s) => ({ id: s.employeeNo, name: s.name, dept: s.department, rank: s.position, status: s.status, attMode: s.attMode, attFrom: s.attFrom ?? undefined, attTo: s.attTo ?? undefined, flatOverride: cardBy.get(s.id)?.flat_override ?? undefined })),
    holidays: hol.map((h) => ({ date: h.holiday_date, name: h.name })),
    caps: capsRows,
    requests,
  });
  let eng = build();
  // 앱 신청 ↔ CAPS 자동 대조: 일치하면 자동 통과, 아니면 검토 필요 (잔업은 확인 전까지 정산 제외)
  const capsMap = new Map(capsRows.map((c) => [`${c.emp}|${c.date}`, c]));
  const reviews = new Map<string, Review>();
  for (const r of reqs) {
    if (r.status === "반려" || r.status === "취소") continue;
    const cap = capsMap.get(`${r.employeeNo}|${r.from}`);
    if (r.kind === "overtime") {
      if (!cap) { reviews.set(r.key, { state: "wait", note: "CAPS 기록 전" }); continue; }
      const o = eng.day(r.employeeNo, r.from).ots.find((x) => x.r.id === r.key);
      if (o && o.finH >= o.reqH) reviews.set(r.key, { state: "auto", note: `CAPS ${cap.out ?? "—"} 퇴근 · ${o.finH}h 일치` });
      else reviews.set(r.key, { state: "review", note: `신청 ${o?.reqH ?? r.hours}h · CAPS 기준 ${o?.finH ?? 0}h (퇴근 ${cap.out ?? "기록 없음"})` });
    } else if (r.kind === "flexible") {
      if (!cap) { reviews.set(r.key, { state: "wait", note: "CAPS 기록 전" }); continue; }
      const [start, end] = (r.detail.match(/\d{1,2}:\d{2}/g) ?? []);
      const okIn = !!cap.in && !!start && cap.in <= start.padStart(5, "0");
      const okOut = !cap.out || !end || cap.out >= end.padStart(5, "0");
      reviews.set(r.key, okIn && okOut ? { state: "auto", note: `출근 ${cap.in} · 퇴근 ${cap.out ?? "—"}` } : { state: "review", note: `신청 ${r.detail} · CAPS ${cap.in ?? "출근 없음"} ~ ${cap.out ?? "퇴근 없음"}` });
    } else if (r.kind === "leave") {
      let conflict = false;
      for (let d = r.from, g = 0; d <= r.to && g < 60; d = Engine.addDays(d, 1), g++) if (eng.day(r.employeeNo, d).chkCat === "conflict") conflict = true;
      reviews.set(r.key, conflict ? { state: "review", note: "휴가일에 출퇴근 기록 있음" } : { state: "auto", note: "" });
    } else {
      reviews.set(r.key, { state: "auto", note: "" });
    }
  }
  let changed = false;
  for (const q of requests) {
    const src = reqs.find((r) => r.key === q.id);
    if (src?.kind === "overtime" && src.status === "신청" && reviews.get(q.id)?.state !== "auto") { q.status = "신청"; changed = true; }
  }
  if (changed) eng = build();
  const wages = new Map(staff.map((s) => [s.employeeNo, cardBy.get(s.id)?.hourly_wage ?? null]));
  return { eng, staff, capsRows, requests, wages, reviews };
}

export async function crossCheck(from: string, to: string): Promise<{ rows: CheckRow[]; lastCaps: string | null }> {
  const { eng, staff, capsRows, requests } = await engineFor(from, to);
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

/* ---------- 출장 ---------- */
export interface TripFile { path: string; name: string; size: number; at: string }
export interface Trip {
  code: string; tripType: string; startDate: string; endDate: string; departTime: string | null; returnTime: string | null;
  purpose: string; place: string; memo: string; status: string; planFile: TripFile | null; reportFile: TripFile | null;
  members: Array<{ id: number; employeeNo: number; name: string; department: string }>; createdAt: string;
}
export const TRIP_STAGES = ["예정", "진행 중", "복명서 대기", "완료", "취소"] as const;
export function tripStage(t: Trip, today: string): (typeof TRIP_STAGES)[number] {
  if (t.status === "취소") return "취소";
  if (t.reportFile) return "완료";
  if (today > t.endDate) return "복명서 대기";
  if (today >= t.startDate) return "진행 중";
  return "예정";
}

export const listTrips = cache(async (from?: string, to?: string): Promise<Trip[]> => {
  const filter: Record<string, string> = { select: "code,trip_type,start_date,end_date,depart_time,return_time,purpose,place,memo,status,plan_file,report_file,created_at,business_trip_members(employee_id)", order: "start_date.desc" };
  if (from && to) { filter.start_date = `lte.${to}`; filter.end_date = `gte.${from}`; }
  const [rows, staff] = await Promise.all([
    select<{ code: string; trip_type: string; start_date: string; end_date: string; depart_time: string | null; return_time: string | null; purpose: string; place: string; memo: string; status: string; plan_file: TripFile | null; report_file: TripFile | null; created_at: string; business_trip_members: Array<{ employee_id: number }> }>("business_trips", filter),
    listStaff(),
  ]);
  const byId = new Map(staff.map((s) => [s.id, s]));
  return rows.map((r) => ({
    code: r.code, tripType: r.trip_type, startDate: r.start_date, endDate: r.end_date,
    departTime: r.depart_time?.slice(0, 5) ?? null, returnTime: r.return_time?.slice(0, 5) ?? null,
    purpose: r.purpose, place: r.place, memo: r.memo, status: r.status, planFile: r.plan_file, reportFile: r.report_file, createdAt: r.created_at,
    members: r.business_trip_members.map((m) => { const s = byId.get(m.employee_id); return { id: m.employee_id, employeeNo: s?.employeeNo ?? 0, name: s?.name ?? `#${m.employee_id}`, department: s?.department ?? "" }; }),
  }));
});

export async function nextTripCode(startDate: string): Promise<string> {
  const pre = `BT-${startDate.slice(2, 4)}${startDate.slice(5, 7)}-`;
  const rows = await select<{ code: string }>("business_trips", { code: `like.${pre}*`, select: "code" });
  const n = rows.reduce((max, r) => Math.max(max, Number(r.code.slice(pre.length)) || 0), 0);
  return pre + String(n + 1).padStart(2, "0");
}

export interface TripInput {
  code?: string; tripType: string; startDate: string; endDate: string; departTime: string | null; returnTime: string | null;
  purpose: string; place: string; memo: string; memberNos: number[];
}
async function storeFile(code: string, kind: "plan" | "report", file: File): Promise<TripFile> {
  if (file.size > 20 * 1024 * 1024) throw new ApiError("파일은 20MB까지 올릴 수 있습니다.");
  const ext = (file.name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] ?? "").toLowerCase();
  const path = `trips/${code}/${kind}-${Date.now()}${ext}`;
  await uploadFile(path, await file.arrayBuffer(), file.type);
  return { path, name: file.name, size: file.size, at: new Date().toISOString() };
}

export async function saveTrip(admin: Admin, input: TripInput, files: { plan?: File | null; report?: File | null }): Promise<string> {
  const staff = await listStaff();
  const ids = input.memberNos.map((no) => staff.find((s) => s.employeeNo === no)?.id).filter((x): x is number => !!x);
  if (!ids.length) throw new ApiError("인원을 한 명 이상 넣어 주세요.");
  // 코드는 항상 자동 부여 (수정할 때만 기존 코드를 받는다)
  const existing = input.code ? (await listTrips()).find((t) => t.code === input.code) : undefined;
  if (input.code && !existing) throw new ApiError("출장을 찾지 못했습니다.", 404);
  if (!existing && files.report) throw new ApiError("복명서는 출장을 등록한 뒤 다녀와서 첨부해 주세요.");
  const code = existing?.code ?? (await nextTripCode(input.startDate));
  const row: Record<string, unknown> = {
    trip_type: input.tripType, start_date: input.startDate, end_date: input.endDate, depart_time: input.departTime, return_time: input.returnTime,
    purpose: input.purpose, place: input.place, memo: input.memo, updated_at: new Date().toISOString(),
  };
  if (files.plan) row.plan_file = await storeFile(code, "plan", files.plan);
  if (files.report) row.report_file = await storeFile(code, "report", files.report);
  if (existing) {
    await update("business_trips", { code: eq(code) }, row);
    await removeRows("business_trip_members", { trip_code: eq(code) });
  } else {
    await insert("business_trips", { ...row, code, created_by: Number(admin.recordId) });
  }
  await upsert("business_trip_members", ids.map((id) => ({ trip_code: code, employee_id: id })), "trip_code,employee_id");
  return code;
}

export async function setTripCancelled(code: string, cancelled: boolean): Promise<void> {
  const n = await update("business_trips", { code: eq(code) }, { status: cancelled ? "취소" : "정상", updated_at: new Date().toISOString() });
  if (!n) throw new ApiError("출장을 찾지 못했습니다.", 404);
}

export async function tripFilePath(code: string, kind: "plan" | "report"): Promise<string | null> {
  const t = (await listTrips()).find((x) => x.code === code);
  return (kind === "plan" ? t?.planFile?.path : t?.reportFile?.path) ?? null;
}

/* ---------- 외근 ---------- */
export async function addOutside(admin: Admin, input: { memberNos: number[]; date: string; departTime: string | null; returnTime: string | null; purpose: string; place: string }): Promise<number> {
  const staff = await listStaff();
  let n = 0;
  for (const no of input.memberNos) {
    const s = staff.find((x) => x.employeeNo === no);
    if (!s) continue;
    await insert("outside_work", { employee_id: s.id, work_date: input.date, depart_time: input.departTime, return_time: input.returnTime, purpose: input.purpose, place: input.place, created_by: Number(admin.recordId) });
    n++;
  }
  if (!n) throw new ApiError("인원을 한 명 이상 넣어 주세요.");
  return n;
}

/* ---------- 월 정산·서명 ---------- */
export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
/** 확인서 문서번호: 내용이 바뀌면 번호도 바뀐다 (서명본과 현재 숫자 비교용) */
export function docNo(month: string, r: EngineMonthRow): string {
  let h = 0;
  const s = `${month}|${r.emp}|${r.ot}|${r.hol}|${r.lines.map((d) => d.date + d.finH).join(",")}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return `OT-${month.replace("-", "")}-${r.emp}-${h.toString(36).toUpperCase().slice(0, 5)}`;
}
export interface Signoff { employeeNo: number; month: string; docNo: string; file: TripFile; snapshot: { ot: number; hol: number; total: number }; uploadedAt: string }

export async function settlement(month: string): Promise<{ rows: EngineMonthRow[]; signoffs: Map<number, Signoff>; months: string[]; wages: Map<number, number | null> }> {
  const [{ eng, staff, wages }, signs, capsInfo] = await Promise.all([
    engineFor(`${month}-01`, monthEnd(month)),
    select<{ employee_id: number; month: string; doc_no: string; file: TripFile; snapshot: Signoff["snapshot"]; uploaded_at: string }>("overtime_signoffs", { month: eq(month), select: "employee_id,month,doc_no,file,snapshot,uploaded_at" }),
    capsSummary(),
  ]);
  const byId = new Map(staff.map((s) => [s.id, s.employeeNo]));
  const signoffs = new Map<number, Signoff>();
  for (const x of signs) {
    const no = byId.get(x.employee_id);
    if (no) signoffs.set(no, { employeeNo: no, month: x.month, docNo: x.doc_no, file: x.file, snapshot: x.snapshot, uploadedAt: x.uploaded_at });
  }
  return { rows: eng.monthly(month), signoffs, months: capsInfo.months.map((m) => m.month).sort(), wages };
}

export async function saveSignoff(admin: Admin, month: string, employeeNo: number, file: File): Promise<void> {
  if (file.size > 20 * 1024 * 1024) throw new ApiError("파일은 20MB까지 올릴 수 있습니다.");
  const { rows } = await settlement(month);
  const r = rows.find((x) => x.emp === employeeNo);
  if (!r) throw new ApiError("이 달의 정산 대상이 아닙니다.", 404);
  const staff = (await listStaff()).find((s) => s.employeeNo === employeeNo);
  if (!staff) throw new ApiError("직원을 찾지 못했습니다.", 404);
  const ext = (file.name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] ?? "").toLowerCase();
  const path = `signoffs/${month}/${employeeNo}-${Date.now()}${ext}`;
  await uploadFile(path, await file.arrayBuffer(), file.type);
  await upsert("overtime_signoffs", [{
    employee_id: staff.id, month, doc_no: docNo(month, r), file: { path, name: file.name, size: file.size, at: new Date().toISOString() },
    snapshot: { ot: r.ot, hol: r.hol, total: r.total }, uploaded_by: Number(admin.recordId), uploaded_at: new Date().toISOString(),
  }], "employee_id,month");
}

export async function signoffUrl(month: string, employeeNo: number): Promise<string | null> {
  const staff = (await listStaff()).find((s) => s.employeeNo === employeeNo);
  if (!staff) return null;
  const rows = await select<{ file: TripFile }>("overtime_signoffs", { employee_id: eq(staff.id), month: eq(month), select: "file", limit: "1" });
  return rows[0] ? signedFileUrl(rows[0].file.path) : null;
}

/* ---------- 권한 설정 (전체 관리자 전용) ---------- */
export const ROLE_PERMS = PERMS.filter(([k]) => k !== "settings");
export interface RoleRow { id: number; name: string; description: string; perms: string[]; members: Array<{ employeeNo: number; name: string; department: string }> }

export async function listRoles(): Promise<{ roles: RoleRow[]; supers: Array<{ employeeNo: number; name: string }> }> {
  const [roles, links, staff, supers] = await Promise.all([
    select<{ id: number; name: string; description: string; portal_role_permissions: Array<{ perm_key: string }> }>("portal_roles", { select: "id,name,description,portal_role_permissions(perm_key)", order: "id" }),
    select<{ employee_id: number; role_id: number }>("portal_user_roles", { select: "employee_id,role_id" }),
    listStaff(),
    select<{ employee_no: string; name: string }>("employees", { system_role: "eq.admin", select: "employee_no,name" }),
  ]);
  const byId = new Map(staff.map((s) => [s.id, s]));
  return {
    roles: roles.map((r) => ({
      id: r.id, name: r.name, description: r.description, perms: r.portal_role_permissions.map((p) => p.perm_key),
      members: links.filter((l) => l.role_id === r.id).map((l) => byId.get(l.employee_id)).filter((s): s is StaffRow => !!s).map((s) => ({ employeeNo: s.employeeNo, name: s.name, department: s.department })),
    })),
    supers: supers.map((x) => ({ employeeNo: Number(x.employee_no), name: x.name })),
  };
}

export async function saveRole(input: { id?: number; name: string; description: string; perms: string[] }): Promise<number> {
  const name = input.name.trim();
  if (!name || name.length > 40) throw new ApiError("역할 이름을 1~40자로 넣어 주세요.");
  const valid = new Set<string>(ROLE_PERMS.map(([k]) => k));
  const perms = [...new Set(input.perms)].filter((p) => valid.has(p));
  let id = input.id;
  try {
    if (id) {
      if (!(await update("portal_roles", { id: eq(id) }, { name, description: input.description.trim().slice(0, 200) }))) throw new ApiError("역할을 찾지 못했습니다.", 404);
    } else {
      id = (await insert<{ id: number }>("portal_roles", { name, description: input.description.trim().slice(0, 200) })).id;
    }
  } catch (error) {
    if (error instanceof Error && /이미 같은 내용/.test(error.message)) throw new ApiError("같은 이름의 역할이 있습니다.", 409);
    throw error;
  }
  await removeRows("portal_role_permissions", { role_id: eq(id) });
  if (perms.length) await upsert("portal_role_permissions", perms.map((p) => ({ role_id: id, perm_key: p })), "role_id,perm_key");
  return id;
}

export async function deleteRole(id: number): Promise<void> {
  await removeRows("portal_roles", { id: eq(id) });
}

export async function assignRole(admin: Admin, employeeNo: number, roleId: number | null): Promise<void> {
  const s = (await listStaff()).find((x) => x.employeeNo === employeeNo);
  if (!s) throw new ApiError("직원을 찾지 못했습니다.", 404);
  if (roleId === null) { await removeRows("portal_user_roles", { employee_id: eq(s.id) }); return; }
  await upsert("portal_user_roles", [{ employee_id: s.id, role_id: roleId, assigned_by: Number(admin.recordId), assigned_at: new Date().toISOString() }], "employee_id");
}

/** 신청 관리용: 기간의 신청별 자동 대조 결과 */
export async function requestReviews(from: string, to: string): Promise<Map<string, Review>> {
  return (await engineFor(from, to)).reviews;
}
