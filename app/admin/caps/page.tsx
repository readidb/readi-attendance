import CapsPaste from "@/components/admin/CapsPaste";
import SyncPanel from "@/components/admin/SyncPanel";
import { capsSummary, requireAdmin } from "@/lib/admin";
import { airtableConfigured, syncState } from "@/lib/sync";


export default async function CapsPage() {
  const access = await requireAdmin("caps");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const [summary, sync] = await Promise.all([capsSummary(), syncState()]);
  return (
    <>
      <div className="adm-head"><h1>데이터 입력</h1></div>
      <h3 style={{ margin: "0 0 8px" }}>① 근태 앱 신청 (Airtable 동기화)</h3>
      <SyncPanel configured={airtableConfigured()} lastDone={sync.lastDone} last={sync.last} />
      <h3 style={{ margin: "24px 0 8px" }}>② CAPS 지문 기록</h3>
      <p className="adm-note">지문 기록은 <b>어제 날짜까지</b> 내려받아 붙여넣으세요. 오늘 날짜가 섞이면 퇴근 전이라 모두 &lsquo;퇴근 누락&rsquo;으로 보입니다.</p>
      <CapsPaste />
      <h3 style={{ margin: "24px 0 8px" }}>저장된 기록</h3>
      <div className="adm-panel">
        {summary.months.length ? (
          <table className="adm-table">
            <thead><tr><th>월</th><th>줄 수</th></tr></thead>
            <tbody>{summary.months.map((m) => <tr key={m.month}><td className="mono">{m.month}</td><td className="mono">{m.rows}</td></tr>)}</tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>아직 없습니다.</p>}
      </div>
      {summary.last && <p className="adm-note" style={{ marginTop: 8 }}>마지막 반영일 {summary.last}</p>}
    </>
  );
}
