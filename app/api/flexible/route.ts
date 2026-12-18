import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireActiveEmployee } from "@/lib/auth";
import { FLEXIBLE_SCHEDULES, STANDARD_SCHEDULE } from "@/lib/constants";
import { createFlexible, getFlexibleSchedule } from "@/lib/store";
import { isIsoDate } from "@/lib/dates";

export async function GET(request: NextRequest) {
  try {
    const employee = await requireActiveEmployee();
    if (!employee) return unauthorized();
    const date = request.nextUrl.searchParams.get("date");
    if (!isIsoDate(date)) throw new ApiError("신청 날짜를 확인해 주세요.");

    const schedule = (await getFlexibleSchedule(employee.employeeNo, date)) ?? STANDARD_SCHEDULE;
    if (!FLEXIBLE_SCHEDULES.some((item) => item === schedule)) {
      throw new ApiError("등록된 유연근무 시간을 확인해 주세요.");
    }
    return NextResponse.json({ ok: true, schedule }, { headers: { "Cache-Control": "no-store" } });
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
    const schedule = body.schedule;
    const note = typeof body.note === "string" ? body.note.trim() : "";

    if (!isIsoDate(date)) throw new ApiError("신청 날짜를 확인해 주세요.");
    if (typeof schedule !== "string" || !FLEXIBLE_SCHEDULES.some((item) => item === schedule)) {
      throw new ApiError("유연근무 시간을 선택해 주세요.");
    }
    if (note.length > 300) throw new ApiError("비고는 300자 이내로 입력해 주세요.");

    await createFlexible(employee, date, schedule, note);
    return NextResponse.json({ ok: true, message: "유연근무 신청이 등록되었습니다." }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

