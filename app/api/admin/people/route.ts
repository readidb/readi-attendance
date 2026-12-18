import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { savePerson, savePhoto, saveWages } from "@/lib/people";

// 인사기록 저장: JSON { employeeNo, values, leave: {granted, adjust}, year }  또는 사진 multipart { employeeNo, photo }
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin("people");
    if (!admin) return unauthorized();
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("photo");
      if (!(file instanceof File) || !file.size) throw new ApiError("사진을 선택해 주세요.");
      await savePhoto(admin, Number(form.get("employeeNo")), file);
      return NextResponse.json({ ok: true });
    }
    const body = (await request.json()) as { action?: unknown; wages?: unknown; employeeNo?: unknown; values?: unknown; leave?: { granted?: unknown; adjust?: unknown }; year?: unknown };
    if (body.action === "wages") {
      if (!admin.perms.includes("wage")) throw new ApiError("통상임금 권한이 없습니다.", 403);
      if (!Array.isArray(body.wages) || body.wages.length > 500) throw new ApiError("입력을 확인해 주세요.");
      const rows = body.wages.map((w) => ({ key: String((w as { key?: unknown }).key ?? ""), wage: Number((w as { wage?: unknown }).wage) }));
      return NextResponse.json({ ok: true, ...(await saveWages(admin, rows)) });
    }
    const no = Number(body.employeeNo), year = Number(body.year);
    if (!Number.isInteger(no) || !Number.isInteger(year) || !body.values || typeof body.values !== "object") throw new ApiError("입력을 확인해 주세요.");
    const values = Object.fromEntries(Object.entries(body.values as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
    // 통상임금 권한이 없으면 그 칸은 받지도, 바꾸지도 않는다
    if (!admin.perms.includes("wage")) delete values.hourlyWage;
    const n = await savePerson(admin, no, values, { granted: Number(body.leave?.granted ?? 0), adjust: Number(body.leave?.adjust ?? 0) }, year);
    return NextResponse.json({ ok: true, changed: n });
  } catch (error) {
    return apiError(error);
  }
}
