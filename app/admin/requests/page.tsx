import Link from "next/link";
import RequestActions from "@/components/admin/RequestActions";
import { listRequests, requireAdmin } from "@/lib/admin";

import { todayInSeoul } from "@/lib/dates";

type Props = { searchParams: Promise<{ month?: string; st?: string; type?: string }> };
const STATES = [["대기", "확인 대기"], ["확인", "확인"], ["반려", "반려"], ["전체", "전체"]] as const;
const waiting = (s: string) => s === "신청";
const tagOf = (s: string) => (s === "확인" ? "ok" : s === "반려" ? "warn" : s === "신청" ? "wait" : "off");

export default async function RequestsPage({ searchParams }: Props) {
  if (!(await requireAdmin())) return null;
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : todayInSeoul().slice(0, 7);
  const st = STATES.some(([k]) => k === sp.st) ? sp.st! : "대기";
  const all = await listRequests(`${month}-01`, `${month}-31`);
  const types = [...new Set(all.map((r) => r.type))];
  const typed = sp.type && types.includes(sp.type) ? all.filter((r) => r.type === sp.type) : all;
  const count = (k: string) => typed.filter((r) => (k === "전체" ? true : k === "대기" ? waiting(r.status) : r.status === k)).length;
  const list = typed.filter((r) => (st === "전체" ? true : st === "대기" ? waiting(r.status) : r.status === st));
  const q = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ month, st, type: sp.type, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const [y, m] = month.split("-").map(Number);
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  return (
    <>
      <div className="adm-head">
        <h1>신청 관리</h1>
        <Link className="chip" href={q({ month: shift(-1) })}>‹ 이전 달</Link>
        <span className="chip" aria-current="true">{month}</span>
        <Link className="chip" href={q({ month: shift(1) })}>다음 달 ›</Link>
      </div>
      <p className="adm-note">직원이 근태 앱으로 낸 신청입니다. 잔업 인정 시간은 신청과 CAPS 기록 중 작은 값으로 자동 계산되며, 반려한 신청은 정산에서 빠집니다. 유연근무·외근은 기록만 하고 확인 절차가 없습니다.</p>
      <div className="chips">
        {STATES.map(([k, label]) => <Link key={k} className="chip" aria-current={st === k ? "true" : undefined} href={q({ st: k })}>{label}<b>{count(k)}</b></Link>)}
        <span style={{ flex: 1 }} />
        <Link className="chip" aria-current={!sp.type ? "true" : undefined} href={q({ type: "" })}>모든 유형</Link>
        {types.map((t) => <Link key={t} className="chip" aria-current={sp.type === t ? "true" : undefined} href={q({ type: t })}>{t}</Link>)}
      </div>
      <div className="adm-panel">
        {list.length ? (
          <table className="adm-table">
            <thead><tr><th>직원</th><th>유형</th><th>날짜</th><th>내용</th><th>사유</th><th>상태</th><th>처리</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}<div className="dim">{r.department} · {r.employeeNo}</div></td>
                  <td>{r.type}</td>
                  <td className="mono">{r.from}{r.to !== r.from ? ` ~ ${r.to}` : ""}</td>
                  <td>{r.detail}{r.confirmedHours != null && <div className="dim">확정 {r.confirmedHours}h</div>}</td>
                  <td className="dim" style={{ maxWidth: 260 }}>{r.reason}</td>
                  <td><span className={`tag ${tagOf(r.status)}`}>{r.status}</span></td>
                  <td>{(r.kind === "overtime" || r.kind === "leave") && <RequestActions kind={r.kind} id={r.id} status={r.status} hours={r.hours} confirmedHours={r.confirmedHours} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>해당하는 신청이 없습니다.</p>}
      </div>
    </>
  );
}
