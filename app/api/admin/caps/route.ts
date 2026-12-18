import { NextRequest, NextResponse } from "next/server";
import { ApiError, apiError, unauthorized } from "@/lib/api";
import { requireAdmin, saveCaps } from "@/lib/admin";
import * as Engine from "@/lib/engine.js";

// CAPS에서 내려받은 엑셀을 복사해 붙여넣은 글(탭 구분)을 받아 일별 출퇴근으로 저장
const CAPS_HEAD = ["번호", "사용자ID", "부서", "직급", "사원번호", "이름", "근무일자", "근무일명칭", "출근", "퇴근"];

export async function POST(request: NextRequest) {
  try {
    if (!(await requireAdmin("caps"))) return unauthorized();
    const body = (await request.json()) as { text?: unknown; preview?: unknown };
    if (typeof body.text !== "string" || !body.text.trim()) throw new ApiError("붙여넣은 내용이 없습니다.");
    if (body.text.length > 2_000_000) throw new ApiError("한 번에 붙여넣을 수 있는 양을 넘었습니다. 한 달씩 나눠 주세요.");
    const lines = body.text.replace(/\r/g, "").split("\n").filter((l) => l.trim()).map((l) => l.split("\t"));
    const hasHead = lines.slice(0, 30).some((r) => r.map((c) => c.trim()).includes("근무일자"));
    let rows;
    try {
      rows = Engine.parseCaps(hasHead ? lines : [CAPS_HEAD, ...lines]);
    } catch (error) {
      throw new ApiError(error instanceof Error ? error.message : "CAPS 형식이 아닙니다.");
    }
    if (!rows.length) throw new ApiError("읽을 수 있는 출퇴근 줄이 없습니다.");
    const dates = rows.map((r) => r.date).sort();
    const people = new Set(rows.map((r) => r.emp)).size;
    if (body.preview === true) {
      return NextResponse.json({ ok: true, rows: rows.length, people, from: dates[0], to: dates.at(-1), sample: rows.slice(0, 5) });
    }
    const result = await saveCaps(rows);
    return NextResponse.json({ ok: true, rows: rows.length, people, ...result });
  } catch (error) {
    return apiError(error);
  }
}
