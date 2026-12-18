import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { addOutside, requireAdmin } from "@/lib/admin";
import { isIsoDate } from "@/lib/dates";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin("trips");
    if (!admin) return unauthorized();
    const body = (await request.json()) as Record<string, unknown>;
    if (!isIsoDate(body.date)) throw new ApiError("날짜를 확인해 주세요.");
    const t = (v: unknown) => {
      if (typeof v !== "string" || !v.trim()) return null;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())) throw new ApiError("시각은 09:30처럼 넣어 주세요.");
      return v.trim();
    };
    const s = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 300) : "");
    const memberNos = Array.isArray(body.members) ? body.members.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    const n = await addOutside(admin, { memberNos, date: body.date, departTime: t(body.departTime), returnTime: t(body.returnTime), purpose: s(body.purpose), place: s(body.place) });
    return NextResponse.json({ ok: true, count: n });
  } catch (error) {
    return apiError(error);
  }
}
