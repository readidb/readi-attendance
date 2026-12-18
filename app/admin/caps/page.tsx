import CapsPaste from "@/components/admin/CapsPaste";
import { capsSummary, requireAdmin } from "@/lib/admin";


export default async function CapsPage() {
  if (!(await requireAdmin())) return null;
  const summary = await capsSummary();
  return (
    <>
      <div className="adm-head"><h1>CAPS 입력</h1></div>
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
