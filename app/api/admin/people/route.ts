import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { savePerson, savePhoto } from "@/lib/people";

// 인사기록 저장: JSON { employeeNo, values, leave: {granted, adjust}, year }  또는 사진 multipart { employeeNo, photo }
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (!admin) return unauthorized();
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("photo");
      if (!(file instanceof File) || !file.size) throw new ApiError("사진을 선택해 주세요.");
      await savePhoto(admin, Number(form.get("employeeNo")), file);
      return NextResponse.json({ ok: true });
    }
    const body = (await request.json()) as { employeeNo?: unknown; values?: unknown; leave?: { granted?: unknown; adjust?: unknown }; year?: unknown };
    const no = Number(body.employeeNo), year = Number(body.year);
    if (!Number.isInteger(no) || !Number.isInteger(year) || !body.values || typeof body.values !== "object") throw new ApiError("입력을 확인해 주세요.");
    const values = Object.fromEntries(Object.entries(body.values as Record<string, unknown>).map(([k, v]) => [k, typeof v === "string" ? v : ""]));
    const n = await savePerson(admin, no, values, { granted: Number(body.leave?.granted ?? 0), adjust: Number(body.leave?.adjust ?? 0) }, year);
    return NextResponse.json({ ok: true, changed: n });
  } catch (error) {
    return apiError(error);
  }
}
