import "server-only";

import type { EngineMonthRow } from "@/lib/engine";
import { docNo, monthEnd } from "@/lib/admin";
import * as Engine from "@/lib/engine.js";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const fmtD = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)} (${DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;

/** 월 잔업·특근 확인서 (인쇄용 HTML, 한 사람당 한 장) — 포탈 시안과 같은 양식 */
export function reportHTML(list: EngineMonthRow[], month: string): string {
  const [y, mm] = month.split("-");
  const gen = new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const page = (r: EngineMonthRow) => {
    const lines = r.lines.filter((d) => d.ots.length);
    const short = lines.filter((d) => d.reqH > d.finH);
    return `<section class="pg"><div class="hd"><div><div class="co">레디로버스트머신</div><h1>${y}년 ${+mm}월 잔업·특근 확인서</h1></div><div class="no">문서번호 ${esc(docNo(month, r))}</div></div>
    <table class="info"><tr><th>성명</th><td>${esc(r.name)}</td><th>사번</th><td>${r.emp}</td></tr><tr><th>부서</th><td>${esc(r.dept)}</td><th>직급</th><td>${esc(r.rank)}</td></tr><tr><th>대상 기간</th><td colspan="3">${month}-01 ~ ${monthEnd(month)}</td></tr></table>
    <table class="tot"><tr><th>평일 잔업</th><th>휴일 특근</th><th>인정 합계</th><th>신청 합계</th><th>출장일</th></tr><tr><td>${r.ot} 시간</td><td>${r.hol} 시간</td><td><b>${r.total} 시간</b></td><td>${r.reqH} 시간</td><td>${r.tripDays || 0} 일</td></tr></table>
    <table class="lines"><thead><tr><th>날짜</th><th>구분</th><th>근무형태</th><th>출근</th><th>퇴근</th><th>신청</th><th>인정</th><th>업무 내용</th></tr></thead><tbody>
    ${lines.map((d) => d.ots.map((o) => `<tr><td>${fmtD(d.date)}</td><td>${d.holiday ? "휴일" : "평일"}${d.isTrip ? " · 출장" : ""}</td><td>${esc(o.r.flex)}</td><td>${esc(d.in || "-")}</td><td>${esc(d.out || "-")}</td><td>${o.reqH}</td><td><b>${o.r.status === "확인" ? o.finH : 0}</b></td><td class="rs">${esc(o.r.reason)}${o.r.status !== "확인" ? " (미확인)" : ""}${o.finH < o.reqH ? ` · 기록 기준 ${o.finH}h 인정` : ""}</td></tr>`).join("")).join("") || '<tr><td colspan="8">잔업 신청 없음</td></tr>'}</tbody></table>
    ${short.length ? `<p class="sm">신청보다 적게 인정된 날 ${short.length}일: ${short.map((d) => fmtD(d.date)).join(", ")} — 출퇴근 기록(CAPS) 기준으로 인정했습니다. 누락 증빙이 확인되면 다시 계산됩니다.</p>` : ""}
    <p class="st">위 잔업·특근 내역이 사실과 같음을 확인합니다.</p>
    <table class="sign"><tr><th>구분</th><th>성명</th><th>서명</th><th>날짜</th></tr><tr><td>본인</td><td>${esc(r.name)}</td><td></td><td></td></tr><tr><td>팀장</td><td></td><td></td><td></td></tr></table>
    <div class="ft">근태 판정 엔진 v${esc(Engine.version)} · ${esc(gen)} 생성 · 인정 시간 = min(신청, CAPS 기록)</div></section>`;
  };
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${y}년 ${+mm}월 잔업·특근 확인서</title><style>
  @page{size:A4;margin:14mm}body{font-family:'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#111;margin:0;background:#eee}
  .tip{background:#184b7a;color:#fff;padding:10px 16px;font-size:14px;display:flex;gap:12px;align-items:center}.tip button{border:0;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer}
  @media print{.tip{display:none}body{background:#fff}}
  .pg{background:#fff;max-width:182mm;margin:12px auto;padding:10mm;page-break-after:always;break-after:page}@media print{.pg{margin:0;padding:0;max-width:none}}
  .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:6px;margin-bottom:10px}.co{font-size:12px;color:#555}h1{font-size:21px;margin:2px 0 0}.no{font-size:11px;color:#555}
  table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12px}th,td{border:1px solid #888;padding:5px 6px;text-align:left}th{background:#f0f0f0;font-weight:600}
  .tot td{font-size:14px;text-align:center}.tot th{text-align:center}.lines td{font-size:11px}.rs{max-width:60mm}.sm{font-size:11px;color:#444}
  .st{margin:16px 0 6px;font-size:14px}.sign td{height:16mm;font-size:13px}.sign th{text-align:center}.ft{margin-top:10px;font-size:10px;color:#666}
  </style></head><body><div class="tip"><span>인쇄(Ctrl+P)하면 한 사람당 한 장씩 나뉩니다.</span><button onclick="print()">인쇄</button></div>${list.map(page).join("")}</body></html>`;
}
