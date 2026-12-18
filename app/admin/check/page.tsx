import Link from "next/link";
import { crossCheck, ISSUES, requireAdmin } from "@/lib/admin";

import * as Engine from "@/lib/engine.js";
import { todayInSeoul } from "@/lib/dates";

type Props = { searchParams: Promise<{ week?: string; c?: string }> };

export default async function CheckPage({ searchParams }: Props) {
  const access = await requireAdmin("check");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const sp = await searchParams;
  const thisWeek = Engine.monday(todayInSeoul());
  const week = /^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? Engine.monday(sp.week!) : Engine.addDays(thisWeek, -7);
  const to = Engine.addDays(week, 6);
  const { rows, lastCaps } = await crossCheck(week, to);
  const count = (label: string) => rows.filter((r) => r.issues.includes(label)).length;
  const cat = ISSUES.find(([k]) => k === sp.c);
  const list = cat ? rows.filter((r) => r.issues.includes(cat[1])) : rows;
  const q = (o: Record<string, string>) => "?" + new URLSearchParams({ week, ...(sp.c ? { c: sp.c } : {}), ...o }).toString();
  const reqText = (types: (t: string) => boolean, d: (typeof rows)[number]["day"]) =>
    d.requests.filter((r) => types(r.type)).map((r) => `${r.type}${r.type === "잔업" && r.end ? ` ~${r.end}` : ""}${r.in ? ` ${r.in}~${r.out ?? ""}` : ""}`).join(", ");
  const isTrip = (t: string) => ["국내출장", "해외출장", "외근"].includes(t);
  return (
    <>
      <div className="adm-head">
        <h1>근태 대조</h1>
        <Link className="chip" href={q({ week: Engine.addDays(week, -7) })}>‹ 이전 주</Link>
        <span className="chip" aria-current="true">{week} ~ {to.slice(5)}</span>
        <Link className="chip" href={q({ week: Engine.addDays(week, 7) })}>다음 주 ›</Link>
      </div>
      <p className="adm-note">CAPS 지문 · 앱 신청 · 출장·외근을 맞춰 보고 <b>어긋난 것만</b> 보여 줍니다. CAPS는 {lastCaps ?? "아직 없음"}까지 반영되어 있습니다.</p>
      <div className="chips">
        <Link className="chip" aria-current={!cat ? "true" : undefined} href={q({ c: "" })}>전체<b>{rows.length}</b></Link>
        {ISSUES.map(([k, label]) => <Link key={k} className="chip" aria-current={cat?.[0] === k ? "true" : undefined} href={q({ c: k })}>{label}<b>{count(label)}</b></Link>)}
      </div>
      <div className="adm-panel">
        {list.length ? (
          <table className="adm-table">
            <thead><tr><th>직원 · 날짜</th><th>CAPS 지문</th><th>앱 신청</th><th>출장·외근</th><th>확인할 점</th></tr></thead>
            <tbody>
              {list.map(({ day, name, department, issues, nocaps }) => (
                <tr key={`${day.emp}-${day.date}`}>
                  <td>{name}<div className="dim">{day.date} · {department}</div></td>
                  <td className="mono">{nocaps ? <span className="dim">CAPS 줄 없음</span> : day.caps?.in || day.caps?.out ? `${day.caps?.in ?? "—"} ~ ${day.caps?.out ?? "—"}` : <span className="dim">없음</span>}</td>
                  <td>{reqText((t) => !isTrip(t), day) || <span className="dim">없음</span>}</td>
                  <td>{reqText(isTrip, day) || <span className="dim">없음</span>}</td>
                  <td>{issues.map((t) => <span key={t} className="tag warn" style={{ marginRight: 4 }}>{t}</span>)}{day.reqH ? <div className="dim">신청 {day.reqH}h · 인정 {day.finH}h</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>{lastCaps ? "어긋난 건이 없습니다." : "CAPS 기록이 없습니다. 관리자 → CAPS 입력에서 먼저 붙여넣어 주세요."}</p>}
      </div>
    </>
  );
}
