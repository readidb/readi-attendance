import { NextRequest, NextResponse } from "next/server";
import { apiError, unauthorized } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { photoUrl } from "@/lib/people";

export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin("people"))) return unauthorized();
    const url = await photoUrl(Number(request.nextUrl.searchParams.get("emp")));
    if (!url) return new NextResponse(null, { status: 404 });
    return NextResponse.redirect(url);
  } catch (error) {
    return apiError(error);
  }
}
