import Link from "next/link";
import CopyTsv from "@/components/admin/CopyTsv";
import SignUpload from "@/components/admin/SignUpload";
import { docNo, requireAdmin, settlement } from "@/lib/admin";
import { todayInSeoul } from "@/lib/dates";

type Props = { searchParams: Promise<{ month?: string }> };

export default async function ClosePage({ searchParams }: Props) {
  const access = await requireAdmin("close");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const sp = await searchParams;
  const today = todayInSeoul();
  const [y, m] = today.split("-").map(Number);
  const lastMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : lastMonth;
  const { rows, signoffs, months, wages: allWages } = await settlement(month);
  const canWage = access.perms.includes("wage");
  const wages = canWage ? allWages : new Map<number, number | null>();
  const pay = rows.filter((r) => !r.flat);
  const sum = (k: "ot" | "hol" | "tripDays") => pay.reduce((s, r) => s + r[k], 0);
  const isTarget = (r: (typeof rows)[number]) => !r.flat && (r.total > 0 || r.reqH > 0);
  const targets = rows.filter(isTarget);
  const signed = targets.filter((r) => signoffs.has(r.emp)).length;
  const warns = rows.reduce((s, r) => s + r.warn, 0);
  const tsv = [`이름\t사번\t부서\t직급\t잔업\t특근\t합계\t출장일${canWage ? "\t통상임금(시급)" : ""}\t구분`, ...rows.map((r) => [r.name, r.emp, r.dept, r.rank, r.ot, r.hol, r.total, r.tripDays, ...(canWage ? [wages.get(r.emp) ?? ""] : []), r.flat ? "포괄임금" : ""].join("\t"))].join("\n");
  const monthList = [...new Set([...months, lastMonth, today.slice(0, 7)])].sort();
  return (
    <>
      <div className="adm-head">
        <h1>월 정산·서명</h1>
        <div className="chips" style={{ margin: 0 }}>{monthList.map((x) => <Link key={x} className="chip" aria-current={x === month ? "true" : undefined} href={`/admin/close?month=${x}`}>{x}</Link>)}</div>
      </div>
      <p className="adm-note">월초: 확인서 인쇄 → 본인·팀장 서명 → 스캔본 올리기. 시간과 출장 여부까지만 정리하고, 수당 계산은 재무에서 합니다.</p>
      <div className="kpis">
        <div className="kpi"><b>{sum("ot")}h</b>잔업 (포괄 제외)</div>
        <div className="kpi"><b>{sum("hol")}h</b>휴일 특근</div>
        <div className="kpi"><b>{sum("tripDays")}일</b>출장</div>
        <div className={`kpi${signed < targets.length ? " alert" : ""}`}><b>{signed}/{targets.length}</b>서명본</div>
        {warns > 0 && <Link className="kpi alert" href="/admin/check"><b>{warns}</b>근태 대조에 미해결 건</Link>}
      </div>
      <div className="acts" style={{ marginBottom: 10 }}>
        <a className="btn" href={`/api/admin/report?month=${month}&emp=all`} target="_blank" rel="noopener">확인서 전체 인쇄</a>
        <CopyTsv text={tsv} />
      </div>
      <div className="adm-panel">
        {rows.length ? (
          <table className="adm-table">
            <thead><tr><th>직원</th><th>잔업</th><th>특근</th><th>합계</th><th>출장일</th>{canWage && <th>통상임금(시급)</th>}<th>서명본</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const sg = signoffs.get(r.emp);
                const changed = sg && sg.docNo !== docNo(month, r);
                return (
                  <tr key={r.emp}>
                    <td>{r.name}<div className="dim">{r.dept} · {r.rank}{r.flat ? " · 포괄" : ""}</div></td>
                    <td className="mono">{r.ot}</td><td className="mono">{r.hol}</td><td className="mono"><b>{r.total}</b></td><td className="mono">{r.tripDays || ""}</td>{canWage && <td className="mono">{wages.get(r.emp)?.toLocaleString("ko-KR") ?? <span className="dim">미입력</span>}</td>}
                    <td>{sg ? <><a href={`/api/admin/signoff?month=${month}&emp=${r.emp}`} target="_blank" rel="noopener">보기</a>{changed && <span className="tag warn" style={{ marginLeft: 6 }}>서명 후 변경 {sg.snapshot.total}→{r.total}h</span>}</> : isTarget(r) ? <span className="dim">미제출</span> : null}</td>
                    <td>{isTarget(r) && <div className="acts"><a className="btn ghost" href={`/api/admin/report?month=${month}&emp=${r.emp}`} target="_blank" rel="noopener">확인서</a><SignUpload month={month} emp={r.emp} again={!!sg} /></div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>{month}의 CAPS 기록이 없습니다. CAPS 입력에서 먼저 붙여넣어 주세요.</p>}
      </div>
    </>
  );
}
