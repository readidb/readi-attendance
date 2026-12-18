import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin, saveTrip, setTripCancelled } from "@/lib/admin";
import { isIsoDate } from "@/lib/dates";

const time = (v: FormDataEntryValue | null): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new ApiError("시각은 07:35처럼 넣어 주세요.");
  return t;
};
const text = (v: FormDataEntryValue | null, max = 300) => {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length > max) throw new ApiError(`${max}자 이내로 입력해 주세요.`);
  return t;
};

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin("trips");
    if (!admin) return unauthorized();
    const form = await request.formData();
    const action = form.get("action");
    const code = text(form.get("code"), 40);
    if (action === "cancel" || action === "restore") {
      await setTripCancelled(code, action === "cancel");
      return NextResponse.json({ ok: true, code });
    }
    const tripType = form.get("tripType");
    if (tripType !== "국내출장" && tripType !== "해외출장") throw new ApiError("출장 유형을 선택해 주세요.");
    const startDate = form.get("startDate"), endDate = form.get("endDate");
    if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) throw new ApiError("출장 기간을 확인해 주세요.");
    const memberNos = String(form.get("members") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const file = (k: string) => { const f = form.get(k); return f instanceof File && f.size > 0 ? f : null; };
    const saved = await saveTrip(admin, {
      code: code || undefined, tripType, startDate, endDate, departTime: time(form.get("departTime")), returnTime: time(form.get("returnTime")),
      purpose: text(form.get("purpose")), place: text(form.get("place")), memo: text(form.get("memo"), 1000), memberNos,
    }, { plan: file("plan"), report: file("report") });
    return NextResponse.json({ ok: true, code: saved });
  } catch (error) {
    return apiError(error);
  }
}
