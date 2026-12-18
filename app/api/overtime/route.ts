import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireActiveEmployee } from "@/lib/auth";
import { FLEXIBLE_SCHEDULES, STANDARD_SCHEDULE } from "@/lib/constants";
import { createOvertime, getFlexibleSchedule, listOvertimeHours } from "@/lib/store";
import { calculateOvertimeHours, isIsoDate, isTime, weekBounds } from "@/lib/dates";

async function getOvertimeContext(employeeNo: number, date: string) {
  const [selectedSchedule, overtime] = await Promise.all([
    getFlexibleSchedule(employeeNo, date),
    listOvertimeHours(employeeNo),
  ]);
  const schedule = FLEXIBLE_SCHEDULES.some((item) => item === selectedSchedule)
    ? (selectedSchedule as string)
    : STANDARD_SCHEDULE;
  const bounds = weekBounds(date);
  const weeklyOvertime = bounds
    ? overtime.reduce((total, item) => (item.date < bounds.start || item.date > bounds.end ? total : total + item.hours), 0)
    : 0;
  return { schedule, weeklyOvertime };
}

export async function GET(request: NextRequest) {
  try {
    const employee = await requireActiveEmployee();
    if (!employee) return unauthorized();
    const date = request.nextUrl.searchParams.get("date");
    if (!isIsoDate(date)) throw new ApiError("잔업 날짜를 확인해 주세요.");
    const context = await getOvertimeContext(employee.employeeNo, date);
    return NextResponse.json({ ok: true, ...context }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const employee = await requireActiveEmployee();
    if (!employee) return unauthorized();
    const body = (await request.json()) as Record<string, unknown>;
    const date = body.date;
    const endTime = body.endTime;
    if (body.weekendHoliday !== undefined && typeof body.weekendHoliday !== "boolean") {
      throw new ApiError("주말/공휴일 여부를 확인해 주세요.");
    }
    const weekendHoliday = body.weekendHoliday === true;
    if (body.mealChoice !== "internal" && body.mealChoice !== "external" && body.mealChoice !== "none") {
      throw new ApiError("식사 종류를 선택해 주세요.");
    }
    const internalMeal = body.mealChoice === "internal";
    const externalMeal = body.mealChoice === "external";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!isIsoDate(date)) throw new ApiError("잔업 날짜를 확인해 주세요.");
    if (body.schedule !== undefined && (typeof body.schedule !== "string" || !FLEXIBLE_SCHEDULES.some((item) => item === body.schedule))) {
      throw new ApiError("출근시간을 선택해 주세요.");
    }
    if (!isTime(endTime) || !/:(?:00|30)$/.test(endTime)) {
      throw new ApiError("퇴근시간은 30분 단위로 선택해 주세요.");
    }
    if (!reason) throw new ApiError("장소/사유를 입력해 주세요.");
    if (reason.length > 300) throw new ApiError("장소/사유는 300자 이내로 입력해 주세요.");

    const context = await getOvertimeContext(employee.employeeNo, date);
    const schedule = typeof body.schedule === "string" ? body.schedule : context.schedule;
    const requestedHours = calculateOvertimeHours(schedule, endTime, externalMeal, internalMeal, weekendHoliday);
    if (requestedHours <= 0) throw new ApiError("계산되는 잔업시간이 있어야 합니다.");

    await createOvertime(employee, { date, schedule, endTime, hours: requestedHours, internalMeal, externalMeal, weekendHoliday, reason });
    return NextResponse.json({ ok: true, message: `${requestedHours}시간 잔업 신청이 등록되었습니다.` }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
