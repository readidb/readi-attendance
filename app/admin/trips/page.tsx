import Link from "next/link";
import OutsideForm from "@/components/admin/OutsideForm";
import TripForm, { type TripFormValue } from "@/components/admin/TripForm";
import { listRequests, listStaff, listTrips, requireAdmin, TRIP_STAGES, tripStage } from "@/lib/admin";
import { todayInSeoul } from "@/lib/dates";

type Props = { searchParams: Promise<{ tab?: string; st?: string; edit?: string; new?: string }> };
const stageTag = (s: string) => (s === "완료" ? "ok" : s === "복명서 대기" ? "warn" : s === "취소" ? "off" : "wait");

export default async function TripsPage({ searchParams }: Props) {
  const access = await requireAdmin("trips");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const sp = await searchParams;
  const today = todayInSeoul();
  const tab = sp.tab === "out" ? "out" : "trip";
  const [trips, staffAll] = await Promise.all([listTrips(), listStaff()]);
  const staff = staffAll.filter((s) => s.status !== "퇴사").map((s) => ({ employeeNo: s.employeeNo, name: s.name, department: s.department }))
    .sort((a, b) => a.department.localeCompare(b.department, "ko") || a.name.localeCompare(b.name, "ko"));
  const editing = sp.edit ? trips.find((t) => t.code === sp.edit) : undefined;
  const formValue: TripFormValue | null = editing
    ? { code: editing.code, tripType: editing.tripType, startDate: editing.startDate, endDate: editing.endDate, departTime: editing.departTime ?? "", returnTime: editing.returnTime ?? "",
        purpose: editing.purpose, place: editing.place, memo: editing.memo, members: editing.members.map((m) => m.employeeNo), status: editing.status, hasPlan: !!editing.planFile, hasReport: !!editing.reportFile }
    : sp.new === "1" && tab === "trip"
      ? { code: "", tripType: "국내출장", startDate: today, endDate: today, departTime: "", returnTime: "", purpose: "", place: "", memo: "", members: [], status: "정상", hasPlan: false, hasReport: false }
      : null;
  const stages = trips.map((t) => ({ t, stage: tripStage(t, today) }));
  const st = TRIP_STAGES.find((s) => s === sp.st);
  const shown = stages.filter((x) => !st || x.stage === st);
  const outs = tab === "out" ? (await listRequests(`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`)).filter((r) => r.kind === "outside") : [];
  return (
    <>
      <div className="adm-head">
        <h1>출장·외근</h1>
        <Link className="chip" aria-current={tab === "trip" ? "true" : undefined} href="/admin/trips">출장<b>{trips.length}</b></Link>
        <Link className="chip" aria-current={tab === "out" ? "true" : undefined} href="/admin/trips?tab=out">외근</Link>
        <Link className="btn" href={tab === "out" ? "/admin/trips?tab=out&new=1" : "/admin/trips?new=1"}>+ {tab === "out" ? "외근" : "출장"} 등록</Link>
      </div>
      {tab === "trip" ? (
        <>
          <p className="adm-note">출장 코드는 등록할 때 자동으로 붙습니다(BT-연월-번호). 그 코드로 근태(지문 없이 정상)와 계획서가 연결되고, 복명서는 다녀온 뒤 직원이 직접 첨부합니다(개발 예정). 끝난 출장에 복명서가 없으면 &lsquo;복명서 대기&rsquo;로 남습니다.</p>
          {formValue && <TripForm key={formValue.code || "new"} staff={staff} initial={formValue} isNew={!editing} />}
          <div className="chips">
            <Link className="chip" aria-current={!st ? "true" : undefined} href="/admin/trips">전체<b>{trips.length}</b></Link>
            {TRIP_STAGES.map((s) => <Link key={s} className="chip" aria-current={st === s ? "true" : undefined} href={`/admin/trips?st=${encodeURIComponent(s)}`}>{s}<b>{stages.filter((x) => x.stage === s).length}</b></Link>)}
          </div>
          <div className="adm-panel">
            {shown.length ? (
              <table className="adm-table">
                <thead><tr><th>코드</th><th>유형</th><th>인원</th><th>기간</th><th>목적 · 장소</th><th>계획서</th><th>복명서</th><th>상태</th></tr></thead>
                <tbody>
                  {shown.map(({ t, stage }) => (
                    <tr key={t.code}>
                      <td className="mono"><Link href={`/admin/trips?edit=${encodeURIComponent(t.code)}`}><b>{t.code}</b></Link></td>
                      <td>{t.tripType}</td>
                      <td>{t.members.map((m) => m.name).join(", ")}<div className="dim">{t.members.length}명</div></td>
                      <td className="mono">{t.startDate}{t.endDate !== t.startDate ? ` ~ ${t.endDate.slice(5)}` : ""}{t.departTime && <div className="dim">{t.departTime} 출발</div>}</td>
                      <td className="dim">{t.purpose}{t.place && <><br />{t.place}</>}</td>
                      <td>{t.planFile ? <a href={`/api/admin/trip-file?code=${encodeURIComponent(t.code)}&kind=plan`} target="_blank" rel="noopener">보기</a> : stage !== "취소" ? <span className="tag warn">없음</span> : "—"}</td>
                      <td>{t.reportFile ? <a href={`/api/admin/trip-file?code=${encodeURIComponent(t.code)}&kind=report`} target="_blank" rel="noopener">보기</a> : stage === "복명서 대기" ? <span className="tag warn">없음</span> : "—"}</td>
                      <td><span className={`tag ${stageTag(stage)}`}>{stage}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="dim" style={{ padding: "14px 0" }}>해당하는 출장이 없습니다. 오른쪽 위 &lsquo;+ 출장 등록&rsquo;으로 시작하세요.</p>}
          </div>
        </>
      ) : (
        <>
          {sp.new === "1" && <OutsideForm staff={staff} today={today} />}
          <div className="adm-panel">
            {outs.length ? (
              <table className="adm-table">
                <thead><tr><th>날짜</th><th>직원</th><th>출발 ~ 복귀</th><th>목적 · 장소</th></tr></thead>
                <tbody>{outs.map((r) => <tr key={r.key}><td className="mono">{r.from}</td><td>{r.name}<div className="dim">{r.department}</div></td><td className="mono">{r.detail}</td><td className="dim">{r.reason}</td></tr>)}</tbody>
              </table>
            ) : <p className="dim" style={{ padding: "14px 0" }}>올해 등록된 외근이 없습니다.</p>}
          </div>
        </>
      )}
    </>
  );
}
