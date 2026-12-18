import { NextRequest, NextResponse } from "next/server";
import { apiError, unauthorized } from "@/lib/api";
import { requireAdmin, tripFilePath } from "@/lib/admin";
import { signedFileUrl } from "@/lib/supabase";

// 계획서·복명서 열기: 관리자 확인 후 5분짜리 주소로 넘겨준다
export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin("trips"))) return unauthorized();
    const code = request.nextUrl.searchParams.get("code") ?? "";
    const kind = request.nextUrl.searchParams.get("kind") === "report" ? "report" : "plan";
    const path = await tripFilePath(code, kind);
    if (!path) return NextResponse.json({ ok: false, message: "파일이 없습니다." }, { status: 404 });
    return NextResponse.redirect(await signedFileUrl(path));
  } catch (error) {
    return apiError(error);
  }
}
