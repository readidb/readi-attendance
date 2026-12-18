import Link from "next/link";
import { capsSummary, crossCheck, listRequests, requireAdmin } from "@/lib/admin";

import * as Engine from "@/lib/engine.js";
import { todayInSeoul } from "@/lib/dates";

export default async function AdminHome() {
  if (!(await requireAdmin())) return null;
  const today = todayInSeoul();
  const lastWeek = Engine.addDays(Engine.monday(today), -7);
  const [reqs, caps, check] = await Promise.all([
    listRequests(Engine.addDays(today, -62), Engine.addDays(today, 62)),
    capsSummary(),
    crossCheck(lastWeek, Engine.addDays(lastWeek, 6)),
  ]);
  const waiting = reqs.filter((r) => r.status === "신청").length;
  const gap = caps.last ? Math.round((new Date(today).valueOf() - new Date(caps.last).valueOf()) / 864e5) : null;
  return (
    <>
      <div className="adm-head"><h1>홈</h1><span className="dim">{today}</span></div>
      <div className="kpis">
        <Link className={`kpi${check.rows.length ? " alert" : ""}`} href="/admin/check"><b>{check.rows.length}</b>지난주 근태 어긋난 건</Link>
        <Link className={`kpi${waiting ? " alert" : ""}`} href="/admin/requests"><b>{waiting}</b>확인 대기 신청</Link>
        <Link className={`kpi${gap == null || gap > 7 ? " alert" : ""}`} href="/admin/caps"><b>{caps.last ?? "없음"}</b>CAPS 반영일{gap != null ? ` · ${gap}일 전` : ""}</Link>
      </div>
      <p className="adm-note">출장·외근, 월 정산·서명, 인사기록 화면은 이어서 옮겨 옵니다.</p>
    </>
  );
}
