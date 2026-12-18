import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { assignRole, deleteRole, requireAdmin, saveRole } from "@/lib/admin";

// 권한 설정: { action: "saveRole" | "deleteRole" | "assign", ... }
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin("settings");
    if (!admin) return unauthorized();
    const body = (await request.json()) as Record<string, unknown>;
    if (body.action === "saveRole") {
      const id = await saveRole({ id: body.id ? Number(body.id) : undefined, name: String(body.name ?? ""), description: String(body.description ?? ""), perms: Array.isArray(body.perms) ? body.perms.map(String) : [] });
      return NextResponse.json({ ok: true, id });
    }
    if (body.action === "deleteRole") {
      await deleteRole(Number(body.id));
      return NextResponse.json({ ok: true });
    }
    if (body.action === "assign") {
      const emp = Number(body.employeeNo);
      if (!Number.isInteger(emp)) throw new ApiError("직원을 선택해 주세요.");
      if (emp === admin.employeeNo) throw new ApiError("본인 권한은 여기서 바꿀 수 없습니다.");
      await assignRole(admin, emp, body.roleId == null || body.roleId === "" ? null : Number(body.roleId));
      return NextResponse.json({ ok: true });
    }
    throw new ApiError("요청을 확인해 주세요.");
  } catch (error) {
    return apiError(error);
  }
}
