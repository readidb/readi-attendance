import { NextRequest, NextResponse } from "next/server";
import { apiError, unauthorized } from "@/lib/api";
import { requireAdmin, settlement } from "@/lib/admin";
import { reportHTML } from "@/lib/report";

// 확인서 인쇄 화면: ?month=2026-12&emp=37633 (emp=all 이면 대상자 전체)
export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin("close"))) return unauthorized();
    const month = request.nextUrl.searchParams.get("month") ?? "";
    if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ ok: false, message: "월을 확인해 주세요." }, { status: 400 });
    const emp = request.nextUrl.searchParams.get("emp") ?? "all";
    const { rows } = await settlement(month);
    const targets = rows.filter((r) => !r.flat && (r.total > 0 || r.reqH > 0));
    const list = emp === "all" ? targets : rows.filter((r) => String(r.emp) === emp);
    if (!list.length) return new NextResponse("<p>확인서 대상이 없습니다.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return new NextResponse(reportHTML(list, month), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
