import Link from "next/link";
import { capsSummary, crossCheck, listRequests, requestReviews, requireAdmin } from "@/lib/admin";
import * as Engine from "@/lib/engine.js";
import { todayInSeoul } from "@/lib/dates";

export default async function AdminHome() {
  const access = await requireAdmin();
  if (!access) return null;
  const can = (p: string) => access.perms.includes(p as never);
  const today = todayInSeoul();
  const lastWeek = Engine.addDays(Engine.monday(today), -7);
  const [reqs, reviews, caps, check] = await Promise.all([
    can("requests") ? listRequests(Engine.addDays(today, -62), today) : Promise.resolve([]),
    can("requests") ? requestReviews(Engine.addDays(today, -62), today) : Promise.resolve(new Map()),
    can("caps") || can("check") ? capsSummary() : Promise.resolve(null),
    can("check") ? crossCheck(lastWeek, Engine.addDays(lastWeek, 6)) : Promise.resolve(null),
  ]);
  const waiting = reqs.filter((r) => r.status === "신청" && reviews.get(r.key)?.state === "review").length;
  const gap = caps?.last ? Math.round((new Date(today).valueOf() - new Date(caps.last).valueOf()) / 864e5) : null;
  return (
    <>
      <div className="adm-head"><h1>홈</h1><span className="dim">{today}</span></div>
      <div className="kpis">
        {check && <Link className={`kpi${check.rows.length ? " alert" : ""}`} href="/admin/check"><b>{check.rows.length}</b>지난주 근태 어긋난 건</Link>}
        {can("requests") && <Link className={`kpi${waiting ? " alert" : ""}`} href="/admin/requests"><b>{waiting}</b>검토 필요한 신청 (최근 두 달)</Link>}
        {caps && <Link className={`kpi${gap == null || gap > 7 ? " alert" : ""}`} href="/admin/caps"><b>{caps.last ?? "없음"}</b>CAPS 반영일{gap != null ? ` · ${gap}일 전` : ""}</Link>}
      </div>
      {!check && !can("requests") && !caps && <p className="adm-note">왼쪽 메뉴에서 맡은 업무를 선택하세요.</p>}
    </>
  );
}
