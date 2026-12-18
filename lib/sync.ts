import "server-only";

// 가오픈 기간: 직원 앱은 그대로 Airtable에 저장하고, 포탈 DB는 Airtable을 주기적으로 따라간다.
// 신청 3종(유연근무·잔업·연차)과 직원 접속키만 옮긴다. Airtable은 읽기만 한다.
import { listRecords, selectName } from "@/lib/airtable";
import { FIELDS, TABLES } from "@/lib/constants";
import { eq, insert, removeRows, select, update, upsert } from "@/lib/supabase";

const SRC = "airtable_attendance";
const text = (v: unknown) => (v == null ? "" : String(v));
export const airtableConfigured = () => Boolean(process.env.AIRTABLE_TOKEN && process.env.AIRTABLE_BASE_ID);

export interface SyncResult { from: string; flexible: number; overtime: number; leave: number; removed: number; keys: number; skipped: number; ms: number }

/** 이 날짜 이후 신청을 Airtable과 똑같이 맞춘다 */
export async function syncFromAirtable(from: string): Promise<SyncResult> {
  const started = Date.now();
  if (!airtableConfigured()) throw new Error("Airtable 연결 정보(AIRTABLE_TOKEN)가 없습니다.");
  const log = await insert<{ id: number }>("portal_sync_log", { source: "airtable", result: { from, state: "running" } });
  try {
    const sinceFormula = (field: string) => `NOT(IS_BEFORE({${field}}, '${from}'))`;
    const [master, flex, ot, lv, emps] = await Promise.all([
      listRecords(TABLES.master, { fields: [FIELDS.master.employeeNo, FIELDS.master.mobileKey] }),
      listRecords(TABLES.flexible, { filterByFormula: sinceFormula(FIELDS.flexible.date), fields: [FIELDS.flexible.requestNo, FIELDS.flexible.employee, FIELDS.flexible.date, FIELDS.flexible.schedule, FIELDS.flexible.note] }),
      listRecords(TABLES.overtime, { filterByFormula: sinceFormula(FIELDS.overtime.date), fields: [FIELDS.overtime.requestNo, FIELDS.overtime.employee, FIELDS.overtime.schedule, FIELDS.overtime.date, FIELDS.overtime.endAt, FIELDS.overtime.hours, FIELDS.overtime.internalMeal, FIELDS.overtime.externalMeal, FIELDS.overtime.weekendHoliday, FIELDS.overtime.reason, FIELDS.overtime.validationStatus] }),
      listRecords(TABLES.leave, { filterByFormula: sinceFormula(FIELDS.leave.startDate), fields: [FIELDS.leave.requestNo, FIELDS.leave.employee, FIELDS.leave.type, FIELDS.leave.startDate, FIELDS.leave.endDate, FIELDS.leave.days, FIELDS.leave.reason] }),
      select<{ id: number; employee_no: string; mobile_key: string | null }>("employees", { select: "id,employee_no,mobile_key" }),
    ]);
    // Airtable 직원 레코드 → 사번 → 포탈 직원 id
    const noByRec = new Map(master.map((r) => [r.id, text(r.fields[FIELDS.master.employeeNo])]));
    const idByNo = new Map(emps.map((e) => [e.employee_no, e.id]));
    let skipped = 0;
    const who = (linked: unknown): number | null => {
      const rec = Array.isArray(linked) ? linked[0] : null;
      const no = typeof rec === "string" ? noByRec.get(rec) : rec && typeof rec === "object" && "name" in rec ? String((rec as { name: unknown }).name) : undefined;
      const id = no ? idByNo.get(no) : undefined;
      if (!id) skipped++;
      return id ?? null;
    };
    const key = (r: { id: string; fields: Record<string, unknown> }, field: string) => text(r.fields[field]) || r.id;

    const flexRows = flex.flatMap((r) => {
      const id = who(r.fields[FIELDS.flexible.employee]);
      const date = text(r.fields[FIELDS.flexible.date]);
      return id && date ? [{ employee_id: id, work_date: date, schedule_code: selectName(r.fields[FIELDS.flexible.schedule]) || "08:00 ~ 17:00", note: text(r.fields[FIELDS.flexible.note]) || null, submitted_at: r.createdTime, legacy_request_no: key(r, FIELDS.flexible.requestNo), legacy_source: SRC }] : [];
    });
    const otRows = ot.flatMap((r) => {
      const id = who(r.fields[FIELDS.overtime.employee]);
      const date = text(r.fields[FIELDS.overtime.date]);
      const end = text(r.fields[FIELDS.overtime.endAt]);
      if (!id || !date || !end) return [];
      const v = text(r.fields[FIELDS.overtime.validationStatus]);
      return [{
        employee_id: id, work_date: date, schedule_code: selectName(r.fields[FIELDS.overtime.schedule]) || "08:00 ~ 17:00", planned_end_at: end,
        requested_hours: Number(r.fields[FIELDS.overtime.hours] ?? 0) || 0, meal_internal: Boolean(r.fields[FIELDS.overtime.internalMeal]), meal_external: Boolean(r.fields[FIELDS.overtime.externalMeal]),
        is_holiday_work: Boolean(r.fields[FIELDS.overtime.weekendHoliday]), reason: text(r.fields[FIELDS.overtime.reason]) || null,
        // Airtable에서 반려된 건만 반려로 가져오고, 나머지는 포탈의 자동 대조·확인을 따른다
        ...(/반려/.test(v) ? { verification_status: "반려" } : {}),
        submitted_at: r.createdTime, legacy_request_no: key(r, FIELDS.overtime.requestNo), legacy_source: SRC,
      }];
    });
    const lvRows = lv.flatMap((r) => {
      const id = who(r.fields[FIELDS.leave.employee]);
      const start = text(r.fields[FIELDS.leave.startDate]);
      const type = selectName(r.fields[FIELDS.leave.type]) || "연차";
      if (!id || !start) return [];
      return [{
        employee_id: id, leave_type: type === "취소" ? "연차" : type, start_date: start, end_date: text(r.fields[FIELDS.leave.endDate]) || start,
        used_days: Number(r.fields[FIELDS.leave.days] ?? 0) || 0, reason: text(r.fields[FIELDS.leave.reason]) || null,
        // 포탈에서 확인·반려한 상태를 덮어쓰지 않도록, Airtable에서 취소된 건만 상태를 보낸다
        ...(type === "취소" ? { status: "취소" } : {}), submitted_at: r.createdTime, legacy_request_no: key(r, FIELDS.leave.requestNo), legacy_source: SRC,
      }];
    });
    // 같은 키가 두 번 오면 마지막 것만 (PostgREST 일괄 upsert는 중복 키를 거부)
    const uniq = <T extends { legacy_request_no: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.legacy_request_no, r])).values()];
    // 일괄 upsert는 모든 줄의 열이 같아야 하므로, 상태 열이 있는 줄과 없는 줄을 나눠 보낸다
    const put = async (table: string, rows: Record<string, unknown>[]) => {
      const groups = new Map<string, Record<string, unknown>[]>();
      for (const r of rows) { const sig = Object.keys(r).sort().join(","); (groups.get(sig) ?? groups.set(sig, []).get(sig)!).push(r); }
      for (const g of groups.values()) for (let i = 0; i < g.length; i += 500) await upsert(table, g.slice(i, i + 500), "legacy_request_no");
    };
    const f = uniq(flexRows), o = uniq(otRows), l = uniq(lvRows);
    await put("flexible_work_requests", f);
    await put("overtime_requests", o);
    await put("leave_requests", l);

    // Airtable에서 지워진 신청: 동기화 범위 안의 Airtable 출신 기록만 정리
    let removed = 0;
    for (const [table, dateCol, keep] of [["flexible_work_requests", "work_date", f], ["overtime_requests", "work_date", o], ["leave_requests", "start_date", l]] as const) {
      const existing = await select<{ legacy_request_no: string }>(table, { legacy_source: eq(SRC), [dateCol]: `gte.${from}`, select: "legacy_request_no" });
      const keepSet = new Set(keep.map((r) => r.legacy_request_no));
      const gone = existing.map((x) => x.legacy_request_no).filter((k) => !!k && !keepSet.has(k));
      for (let i = 0; i < gone.length; i += 100) {
        await removeRows(table, { legacy_source: eq(SRC), legacy_request_no: `in.(${gone.slice(i, i + 100).map((k) => `"${k.replace(/"/g, "")}"`).join(",")})` });
      }
      removed += gone.length;
    }

    // 직원 개인 접속키 (가오픈 기간에도 같은 링크로 포탈·테스트 앱에 들어올 수 있게)
    let keys = 0;
    const keyByNo = new Map(master.map((r) => [text(r.fields[FIELDS.master.employeeNo]), text(r.fields[FIELDS.master.mobileKey])]));
    for (const e of emps) {
      const k = keyByNo.get(e.employee_no);
      if (k && k !== e.mobile_key) { await update("employees", { id: eq(e.id) }, { mobile_key: k }); keys++; }
    }

    const result: SyncResult = { from, flexible: f.length, overtime: o.length, leave: l.length, removed, keys, skipped, ms: Date.now() - started };
    await update("portal_sync_log", { id: eq(log.id) }, { finished_at: new Date().toISOString(), result: { ...result, state: "done" } });
    return result;
  } catch (error) {
    await update("portal_sync_log", { id: eq(log.id) }, { finished_at: new Date().toISOString(), result: { from, state: "failed", message: error instanceof Error ? error.message : String(error) } }).catch(() => 0);
    throw error;
  }
}

export interface SyncState { lastDone: string | null; running: boolean; last: Record<string, unknown> | null }
export async function syncState(): Promise<SyncState> {
  const rows = await select<{ started_at: string; finished_at: string | null; result: Record<string, unknown> | null }>("portal_sync_log", { select: "started_at,finished_at,result", order: "started_at.desc", limit: "10" });
  const running = rows.some((r) => !r.finished_at && Date.now() - new Date(r.started_at).valueOf() < 3 * 60_000);
  const done = rows.find((r) => r.result?.state === "done");
  return { lastDone: done?.finished_at ?? null, running, last: rows[0]?.result ?? null };
}

/** 마지막 성공이 오래됐으면 최근 두 달만 다시 맞춘다 (화면을 연 뒤 백그라운드로) */
export async function syncIfStale(today: string, maxAgeMin = 10): Promise<void> {
  if (!airtableConfigured()) return;
  const st = await syncState();
  if (st.running) return;
  if (st.lastDone && Date.now() - new Date(st.lastDone).valueOf() < maxAgeMin * 60_000) return;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 62);
  await syncFromAirtable(d.toISOString().slice(0, 10));
}
