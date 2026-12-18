import { NextRequest, NextResponse } from "next/server";
import { apiError, unauthorized } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { todayInSeoul } from "@/lib/dates";
import { syncFromAirtable } from "@/lib/sync";

export const maxDuration = 120;

// Airtable → 포탈 DB 동기화: { scope: "recent" (최근 두 달) | "year" (올해 전체) }
export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin("caps"))) return unauthorized();
    const body = (await request.json().catch(() => ({}))) as { scope?: string };
    const today = todayInSeoul();
    let from = `${today.slice(0, 4)}-01-01`;
    if (body.scope !== "year") { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 62); from = d.toISOString().slice(0, 10); }
    return NextResponse.json({ ok: true, ...(await syncFromAirtable(from)) });
  } catch (error) {
    return apiError(error);
  }
}
