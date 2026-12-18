import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin, saveSignoff, signoffUrl } from "@/lib/admin";

// 서명본 올리기 (multipart: month, emp, file)
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin("close");
    if (!admin) return unauthorized();
    const form = await request.formData();
    const month = String(form.get("month") ?? "");
    const emp = Number(form.get("emp"));
    const file = form.get("file");
    if (!/^\d{4}-\d{2}$/.test(month) || !Number.isInteger(emp)) throw new ApiError("월·직원을 확인해 주세요.");
    if (!(file instanceof File) || !file.size) throw new ApiError("파일을 선택해 주세요.");
    await saveSignoff(admin, month, emp, file);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}

// 서명본 열기: ?month=&emp=
export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin("close"))) return unauthorized();
    const url = await signoffUrl(request.nextUrl.searchParams.get("month") ?? "", Number(request.nextUrl.searchParams.get("emp")));
    if (!url) return NextResponse.json({ ok: false, message: "서명본이 없습니다." }, { status: 404 });
    return NextResponse.redirect(url);
  } catch (error) {
    return apiError(error);
  }
}
