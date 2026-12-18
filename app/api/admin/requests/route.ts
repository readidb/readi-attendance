import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin, setRequestStatus, type RequestKind } from "@/lib/admin";

export async function PATCH(request: NextRequest) {
  try {
    if (!(await requireAdmin("requests"))) return unauthorized();
    const body = (await request.json()) as Record<string, unknown>;
    const kind = body.kind as RequestKind;
    const id = Number(body.id);
    const status = body.status;
    if (!["overtime", "leave"].includes(kind) || !Number.isInteger(id)) throw new ApiError("신청을 확인해 주세요.");
    if (status !== "확인" && status !== "반려" && status !== "신청") throw new ApiError("처리 상태를 확인해 주세요.");
    let confirmedHours: number | null | undefined;
    if (body.confirmedHours !== undefined) {
      confirmedHours = body.confirmedHours === null ? null : Number(body.confirmedHours);
      if (confirmedHours !== null && (!Number.isFinite(confirmedHours) || confirmedHours < 0 || confirmedHours > 24)) throw new ApiError("확정 시간을 확인해 주세요.");
    }
    await setRequestStatus(kind, id, status, confirmedHours);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
