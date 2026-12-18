import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireActiveEmployee } from "@/lib/auth";
import { LEAVE_TYPES } from "@/lib/constants";
import { createLeave, listLeaves } from "@/lib/store";
import { countWeekdays, isIsoDate, rangesOverlap, todayInSeoul } from "@/lib/dates";

export async function POST(request: NextRequest) {
  try {
    const employee = await requireActiveEmployee();
    if (!employee) return unauthorized();
    const body = (await request.json()) as Record<string, unknown>;
    const type = body.type;
    const startDate = body.startDate;
    const requestedEnd = body.endDate;
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (typeof type !== "string" || !LEAVE_TYPES.some((item) => item === type)) {
      throw new ApiError("연차 유형을 선택해 주세요.");
    }
    if (!isIsoDate(startDate)) throw new ApiError("시작일을 확인해 주세요.");
    const isRangeType = type === "연차" || type === "리프레시" || type === "공가";
    const endDate = isRangeType ? requestedEnd : startDate;
    if (!isIsoDate(endDate) || startDate > endDate) throw new ApiError("종료일을 확인해 주세요.");
    if (!reason) throw new ApiError("연차 사유를 입력해 주세요.");
    if (reason.length > 300) throw new ApiError("사유는 300자 이내로 입력해 주세요.");

    const days = isRangeType ? countWeekdays(startDate, endDate) : 0.5;
    if (days <= 0) throw new ApiError("연차 기간에 평일이 포함되어야 합니다.");
    if (type === "리프레시" && days !== 5) {
      throw new ApiError("리프레시는 평일 기준 5일로 신청해 주세요.");
    }
    if ((type === "연차" || type === "오전반차" || type === "오후반차") && days > employee.remainingLeave) {
      throw new ApiError(`잔여 연차가 부족합니다. 현재 잔여 연차는 ${employee.remainingLeave}일입니다.`, 409);
    }

    const existing = await listLeaves(employee.employeeNo);
    const overlap = existing.some(({ type: existingType, start: existingStart, end: existingEnd }) => {
      if (!existingStart || !existingEnd) return false;
      if (!rangesOverlap(startDate, endDate, existingStart, existingEnd)) return false;
      const fullDayTypes = ["연차", "리프레시", "공가"];
      if (fullDayTypes.includes(type) || fullDayTypes.includes(existingType)) return true;
      return type === existingType;
    });
    if (overlap) throw new ApiError("선택한 날짜와 겹치는 연차 신청이 있습니다.", 409);

    await createLeave(employee, { type, startDate, endDate, days, reason, today: todayInSeoul() });
    return NextResponse.json({ ok: true, message: `${type} 신청이 등록되었습니다.` }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
