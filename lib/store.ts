import "server-only";

// 근태 데이터 저장소. DATA_BACKEND=supabase 이면 포탈 DB(Supabase), 아니면 기존 Airtable.
// 화면·API·계산 규칙은 그대로 두고 읽기/쓰기만 이 파일에서 갈라진다.
import { ApiError } from "@/lib/api";
import { createRecord, formulaString, getRecord, listRecords, selectName } from "@/lib/airtable";
import { FIELDS, SEOUL_TIME_ZONE, TABLES } from "@/lib/constants";
import { eq, insert, select, SupabaseConflict } from "@/lib/supabase";
import { weekBounds } from "@/lib/dates";
import type { Employee, Notice, RequestItem } from "@/lib/types";

// DATA_BACKEND로 정하고, 값이 없으면 Supabase 접속정보가 있을 때만 Supabase (운영 환경에는 Supabase 정보를 두지 않음)
const explicit = process.env.DATA_BACKEND;
export const backend: "supabase" | "airtable" = explicit
  ? (explicit === "supabase" ? "supabase" : "airtable")
  : (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY ? "supabase" : "airtable");
const sb = backend === "supabase";

// 가오픈: 직원 신청은 기존 앱(Airtable)이 원본. 포탈 DB 쪽 앱에서 신청하면 Airtable에 안 남으므로 막는다.
// 운영 전환 때 false로 바꾼다.
export const SOFT_OPEN = true;
function blockSoftOpen() {
  if (sb && SOFT_OPEN) throw new ApiError("가오픈 기간입니다. 근태 신청은 기존 근태 앱(개인 링크)에서 해 주세요.", 409);
}

const text = (value: unknown): string => (value == null ? "" : String(value));
const timeFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: SEOUL_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function overtimeLabel(schedule: string, endAt: string, hours: number, reason: string): string {
  const start = schedule.match(/^\s*(\d{2}:\d{2})/)?.[1];
  const end = new Date(endAt);
  const time = start && !Number.isNaN(end.valueOf()) ? `${start}~${timeFormatter.format(end)}(${hours}h)` : `${hours}h`;
  return [time, reason].filter(Boolean).join(" ");
}
async function conflictAs<T>(work: Promise<T>, message: string): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof SupabaseConflict) throw new ApiError(message, 409);
    throw error;
  }
}

/* ---------------- 직원 ---------------- */
interface EmployeeRow { id: number; employee_no: string; name: string; position: string | null; status: string | null; departments: { department_name: string } | null }
const EMP_COLS = "id,employee_no,name,position,status,departments(department_name)";
const LEAVE_COUNTED = ["연차", "오전반차", "오후반차"];

async function withBalances(row: EmployeeRow): Promise<Employee> {
  idCache.set(Number(row.employee_no), row.id);
  const year = new Date().toLocaleString("en-CA", { timeZone: SEOUL_TIME_ZONE }).slice(0, 4);
  const [balances, leaves, overtime] = await Promise.all([
    select<{ granted_days: number; adjustment_days: number }>("leave_balances", { employee_id: eq(row.id), year: eq(year), select: "granted_days,adjustment_days" }),
    select<{ leave_type: string; used_days: number }>("leave_requests", { employee_id: eq(row.id), status: "not.in.(반려,취소)", start_date: `gte.${year}-01-01`, and: `(start_date.lte.${year}-12-31)`, select: "leave_type,used_days" }),
    listOvertimeHours(Number(row.employee_no)),
  ]);
  const granted = balances.reduce((t, b) => t + Number(b.granted_days) + Number(b.adjustment_days), 0);
  const used = leaves.filter((l) => LEAVE_COUNTED.includes(l.leave_type)).reduce((t, l) => t + Number(l.used_days), 0);
  const week = weekBounds(new Date().toLocaleString("en-CA", { timeZone: SEOUL_TIME_ZONE }).slice(0, 10));
  const weekly = week ? overtime.filter((o) => o.date >= week.start && o.date <= week.end).reduce((t, o) => t + o.hours, 0) : 0;
  const left = Math.max(0, 12 - weekly);
  return {
    recordId: String(row.id),
    employeeNo: Number(row.employee_no),
    name: row.name,
    department: row.departments?.department_name ?? "",
    position: row.position ?? "",
    weeklyOvertime: weekly,
    remainingOvertimeLabel: `${left <= 0 ? "🔴" : left <= 4 ? "🟡" : "🟢"} ${left}h 남음`,
    remainingLeave: granted - used,
  };
}

/** 사번 → employees.id (쓰기용) */
const idCache = new Map<number, number>(); // 사번 → id 는 바뀌지 않으므로 서버가 떠 있는 동안 기억
async function employeeId(employeeNo: number): Promise<number> {
  const known = idCache.get(employeeNo);
  if (known) return known;
  const rows = await select<{ id: number }>("employees", { employee_no: eq(employeeNo), select: "id", limit: "1" });
  if (!rows[0]) throw new ApiError("직원 정보를 찾지 못했습니다.", 404);
  idCache.set(employeeNo, rows[0].id);
  return rows[0].id;
}
const empFilter = async (employeeNo: number) => ({ employee_id: eq(await employeeId(employeeNo)) });

function fromAirtable(record: { id: string; fields: Record<string, unknown> }): Employee {
  const f = record.fields;
  return {
    recordId: record.id,
    employeeNo: Number(f[FIELDS.master.employeeNo] ?? 0),
    name: text(f[FIELDS.master.name]),
    department: selectName(f[FIELDS.master.department]),
    position: selectName(f[FIELDS.master.position]),
    weeklyOvertime: Number(f[FIELDS.master.weeklyOvertime] ?? 0),
    remainingOvertimeLabel: text(f[FIELDS.master.remainingOvertimeLabel] ?? "🟢 12h 남음"),
    remainingLeave: Number(f[FIELDS.master.remainingLeave] ?? 0),
  };
}

export async function findActiveEmployeeByKey(key: string): Promise<Employee | null> {
  if (sb) {
    const rows = await select<EmployeeRow>("employees", { select: EMP_COLS, mobile_key: eq(key), status: "eq.재직중", account_enabled: "eq.true", limit: "1" });
    return rows[0] ? withBalances(rows[0]) : null;
  }
  const formula = `AND({${FIELDS.master.mobileKey}}=${formulaString(key)},{${FIELDS.master.status}}='재직중')`;
  const records = await listRecords(TABLES.master, { filterByFormula: formula, maxRecords: 1 });
  return records[0] ? fromAirtable(records[0]) : null;
}

export async function getActiveEmployee(recordId: string): Promise<Employee | null> {
  if (sb) {
    if (!/^\d+$/.test(recordId)) return null;
    const rows = await select<EmployeeRow>("employees", { select: EMP_COLS, id: eq(recordId), status: "eq.재직중", account_enabled: "eq.true", limit: "1" });
    return rows[0] ? withBalances(rows[0]) : null;
  }
  if (!/^rec/.test(recordId)) return null;
  const record = await getRecord(TABLES.master, recordId);
  if (!record || selectName(record.fields[FIELDS.master.status]) !== "재직중") return null;
  return fromAirtable(record);
}

/* ---------------- 신청 내역 ---------------- */
export async function getEmployeeRequests(employeeNo: number): Promise<RequestItem[]> {
  if (sb) {
    const who = await empFilter(employeeNo);
    const no = (prefix: string, legacy: string | null, id: number) => legacy || `${prefix}${String(id).padStart(6, "0")}`;
    const [flexible, overtime, leave] = await Promise.all([
      select<{ id: number; legacy_request_no: string | null; work_date: string; schedule_code: string; note: string | null; submitted_at: string }>("flexible_work_requests", { ...who, select: "id,legacy_request_no,work_date,schedule_code,note,submitted_at" }),
      select<{ id: number; legacy_request_no: string | null; work_date: string; schedule_code: string; planned_end_at: string; requested_hours: number; reason: string | null; verification_status: string | null; submitted_at: string }>("overtime_requests", { ...who, select: "id,legacy_request_no,work_date,schedule_code,planned_end_at,requested_hours,reason,verification_status,submitted_at" }),
      select<{ id: number; legacy_request_no: string | null; leave_type: string; start_date: string; end_date: string; used_days: number; reason: string | null; submitted_at: string }>("leave_requests", { ...who, select: "id,legacy_request_no,leave_type,start_date,end_date,used_days,reason,submitted_at" }),
    ]);
    const items: RequestItem[] = [
      ...flexible.map((r) => ({ id: `f${r.id}`, createdAt: r.submitted_at, requestNo: no("F", r.legacy_request_no, r.id), category: "flexible" as const, typeLabel: "유연근무", dateLabel: r.work_date, detail: [r.schedule_code, r.note].filter(Boolean).join(" · ") })),
      ...overtime.map((r) => ({ id: `o${r.id}`, createdAt: r.submitted_at, requestNo: no("O", r.legacy_request_no, r.id), category: "overtime" as const, typeLabel: "잔업", dateLabel: r.work_date, detail: overtimeLabel(r.schedule_code, r.planned_end_at, Number(r.requested_hours), text(r.reason)), status: text(r.verification_status) })),
      ...leave.map((r) => ({ id: `l${r.id}`, createdAt: r.submitted_at, requestNo: no("L", r.legacy_request_no, r.id), category: "leave" as const, typeLabel: r.leave_type, dateLabel: r.start_date === r.end_date ? r.start_date : `${r.start_date} ~ ${r.end_date}`, detail: `${Number(r.used_days)}일 · ${text(r.reason)}` })),
    ];
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
  }
  const who = (field: string) => `ARRAYJOIN({${field}})=${formulaString(String(employeeNo))}`;
  const [flexible, overtime, leave] = await Promise.all([
    listRecords(TABLES.flexible, { filterByFormula: who(FIELDS.flexible.employee), fields: [FIELDS.flexible.requestNo, FIELDS.flexible.date, FIELDS.flexible.schedule, FIELDS.flexible.note] }),
    listRecords(TABLES.overtime, { filterByFormula: who(FIELDS.overtime.employee), fields: [FIELDS.overtime.requestNo, FIELDS.overtime.date, FIELDS.overtime.schedule, FIELDS.overtime.endAt, FIELDS.overtime.hours, FIELDS.overtime.reason, FIELDS.overtime.validationStatus] }),
    listRecords(TABLES.leave, { filterByFormula: who(FIELDS.leave.employee), fields: [FIELDS.leave.requestNo, FIELDS.leave.type, FIELDS.leave.startDate, FIELDS.leave.endDate, FIELDS.leave.days, FIELDS.leave.reason] }),
  ]);
  const items: RequestItem[] = [
    ...flexible.map((r) => ({ id: r.id, createdAt: r.createdTime, requestNo: text(r.fields[FIELDS.flexible.requestNo]), category: "flexible" as const, typeLabel: "유연근무", dateLabel: text(r.fields[FIELDS.flexible.date]), detail: [selectName(r.fields[FIELDS.flexible.schedule]), text(r.fields[FIELDS.flexible.note])].filter(Boolean).join(" · ") })),
    ...overtime.map((r) => ({ id: r.id, createdAt: r.createdTime, requestNo: text(r.fields[FIELDS.overtime.requestNo]), category: "overtime" as const, typeLabel: "잔업", dateLabel: text(r.fields[FIELDS.overtime.date]), detail: overtimeLabel(selectName(r.fields[FIELDS.overtime.schedule]), text(r.fields[FIELDS.overtime.endAt]), Number(r.fields[FIELDS.overtime.hours] ?? 0), text(r.fields[FIELDS.overtime.reason])), status: text(r.fields[FIELDS.overtime.validationStatus]) })),
    ...leave.map((r) => {
      const start = text(r.fields[FIELDS.leave.startDate]), end = text(r.fields[FIELDS.leave.endDate]);
      return { id: r.id, createdAt: r.createdTime, requestNo: text(r.fields[FIELDS.leave.requestNo]), category: "leave" as const, typeLabel: selectName(r.fields[FIELDS.leave.type]) || "연차", dateLabel: start === end || !end ? start : `${start} ~ ${end}`, detail: `${Number(r.fields[FIELDS.leave.days] ?? 0)}일 · ${text(r.fields[FIELDS.leave.reason])}` };
    }),
  ];
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
}

/* ---------------- 공지 ---------------- */
export async function getPublishedNotices(): Promise<Notice[]> {
  if (sb) {
    const rows = await select<{ id: number; title: string; content: string; is_important: boolean; published_on: string | null }>("notices", { is_published: "eq.true", select: "id,title,content,is_important,published_on", order: "published_on.desc.nullslast", limit: "20" });
    return rows.map((r) => ({ id: String(r.id), title: r.title, content: r.content, important: r.is_important, publishDate: text(r.published_on), attachments: [] }));
  }
  const records = await listRecords(TABLES.notices, { filterByFormula: `{${FIELDS.notices.published}}=1`, maxRecords: 20, sortField: FIELDS.notices.publishDate });
  return records.map((record) => ({
    id: record.id,
    title: text(record.fields[FIELDS.notices.title]),
    content: text(record.fields[FIELDS.notices.content]),
    important: Boolean(record.fields[FIELDS.notices.important]),
    publishDate: text(record.fields[FIELDS.notices.publishDate]),
    attachments: Array.isArray(record.fields[FIELDS.notices.attachments])
      ? (record.fields[FIELDS.notices.attachments] as Array<Record<string, unknown>>).map((file) => ({ id: text(file.id), filename: text(file.filename), url: text(file.url) }))
      : [],
  }));
}

/* ---------------- 유연근무 ---------------- */
/** 그날 등록된 유연근무 시간 (가장 최근 것), 없으면 null */
export async function getFlexibleSchedule(employeeNo: number, date: string): Promise<string | null> {
  if (sb) {
    const rows = await select<{ schedule_code: string }>("flexible_work_requests", { ...(await empFilter(employeeNo)), work_date: eq(date), select: "schedule_code", order: "submitted_at.desc", limit: "1" });
    return rows[0]?.schedule_code ?? null;
  }
  const formula = `AND(ARRAYJOIN({${FIELDS.flexible.employee}})=${formulaString(String(employeeNo))},{${FIELDS.flexible.date}}=${formulaString(date)})`;
  const records = await listRecords(TABLES.flexible, { filterByFormula: formula, fields: [FIELDS.flexible.schedule] });
  const latest = records.toSorted((a, b) => b.createdTime.localeCompare(a.createdTime))[0];
  return latest ? selectName(latest.fields[FIELDS.flexible.schedule]) || null : null;
}

export async function createFlexible(employee: Employee, date: string, schedule: string, note: string): Promise<void> {
  blockSoftOpen();
  if ((await getFlexibleSchedule(employee.employeeNo, date)) !== null) {
    throw new ApiError("해당 날짜에 이미 등록된 유연근무 신청이 있습니다.", 409);
  }
  if (sb) {
    await conflictAs(insert("flexible_work_requests", { employee_id: Number(employee.recordId), work_date: date, schedule_code: schedule, note, legacy_source: null }), "해당 날짜에 이미 등록된 유연근무 신청이 있습니다.");
    return;
  }
  await createRecord(TABLES.flexible, {
    [FIELDS.flexible.employee]: [employee.recordId],
    [FIELDS.flexible.createdAt]: new Date().toISOString(),
    [FIELDS.flexible.date]: date,
    [FIELDS.flexible.schedule]: schedule,
    [FIELDS.flexible.note]: note,
  });
}

/* ---------------- 잔업 ---------------- */
/** 직원의 잔업 신청 (날짜, 신청시간) — 주간 한도 계산용 */
export async function listOvertimeHours(employeeNo: number): Promise<Array<{ date: string; hours: number }>> {
  if (sb) {
    const rows = await select<{ work_date: string; requested_hours: number }>("overtime_requests", { ...(await empFilter(employeeNo)), select: "work_date,requested_hours,verification_status", or: "(verification_status.is.null,verification_status.neq.반려)" });
    return rows.map((r) => ({ date: r.work_date, hours: Number(r.requested_hours) }));
  }
  const records = await listRecords(TABLES.overtime, { filterByFormula: `ARRAYJOIN({${FIELDS.overtime.employee}})=${formulaString(String(employeeNo))}`, fields: [FIELDS.overtime.date, FIELDS.overtime.hours] });
  return records.map((r) => ({ date: text(r.fields[FIELDS.overtime.date]), hours: Number(r.fields[FIELDS.overtime.hours] ?? 0) }));
}

export async function createOvertime(employee: Employee, input: { date: string; schedule: string; endTime: string; hours: number; internalMeal: boolean; externalMeal: boolean; weekendHoliday: boolean; reason: string }): Promise<void> {
  blockSoftOpen();
  const duplicate = sb
    ? (await select("overtime_requests", { employee_id: eq(Number(employee.recordId)), work_date: eq(input.date), select: "id", limit: "1" })).length > 0
    : (await listRecords(TABLES.overtime, { filterByFormula: `AND(ARRAYJOIN({${FIELDS.overtime.employee}})=${formulaString(String(employee.employeeNo))},{${FIELDS.overtime.date}}=${formulaString(input.date)})`, maxRecords: 1 })).length > 0;
  if (duplicate) throw new ApiError("해당 날짜에 이미 등록된 잔업 신청이 있습니다.", 409);
  const endAt = `${input.date}T${input.endTime}:00+09:00`;
  if (sb) {
    await conflictAs(insert("overtime_requests", {
      employee_id: Number(employee.recordId), work_date: input.date, schedule_code: input.schedule, planned_end_at: endAt, requested_hours: input.hours,
      meal_internal: input.internalMeal, meal_external: input.externalMeal, is_holiday_work: input.weekendHoliday, reason: input.reason, legacy_source: null,
    }), "해당 날짜에 이미 등록된 잔업 신청이 있습니다.");
    return;
  }
  await createRecord(TABLES.overtime, {
    [FIELDS.overtime.employee]: [employee.recordId],
    [FIELDS.overtime.schedule]: input.schedule,
    [FIELDS.overtime.date]: input.date,
    [FIELDS.overtime.endAt]: endAt,
    [FIELDS.overtime.internalMeal]: input.internalMeal,
    [FIELDS.overtime.externalMeal]: input.externalMeal,
    [FIELDS.overtime.weekendHoliday]: input.weekendHoliday,
    [FIELDS.overtime.reason]: input.reason,
    [FIELDS.overtime.createdAt]: new Date().toISOString(),
  });
}

/* ---------------- 연차 ---------------- */
export async function listLeaves(employeeNo: number): Promise<Array<{ type: string; start: string; end: string }>> {
  if (sb) {
    const rows = await select<{ leave_type: string; start_date: string; end_date: string }>("leave_requests", { ...(await empFilter(employeeNo)), status: "not.in.(반려,취소)", select: "leave_type,start_date,end_date" });
    return rows.map((r) => ({ type: r.leave_type, start: r.start_date, end: r.end_date }));
  }
  const records = await listRecords(TABLES.leave, { filterByFormula: `ARRAYJOIN({${FIELDS.leave.employee}})=${formulaString(String(employeeNo))}` });
  return records.map((r) => {
    const start = text(r.fields[FIELDS.leave.startDate]);
    return { type: selectName(r.fields[FIELDS.leave.type]), start, end: text(r.fields[FIELDS.leave.endDate]) || start };
  });
}

export async function createLeave(employee: Employee, input: { type: string; startDate: string; endDate: string; days: number; reason: string; today: string }): Promise<void> {
  blockSoftOpen();
  if (sb) {
    await insert("leave_requests", { employee_id: Number(employee.recordId), leave_type: input.type, start_date: input.startDate, end_date: input.endDate, used_days: input.days, reason: input.reason, legacy_source: null });
    return;
  }
  await createRecord(TABLES.leave, {
    [FIELDS.leave.employee]: [employee.recordId],
    [FIELDS.leave.type]: input.type,
    [FIELDS.leave.startDate]: input.startDate,
    [FIELDS.leave.endDate]: input.endDate,
    [FIELDS.leave.reason]: input.reason,
    [FIELDS.leave.createdAt]: input.today,
  });
}
