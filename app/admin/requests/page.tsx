import Link from "next/link";
import RequestActions from "@/components/admin/RequestActions";
import { listRequests, monthEnd, requestReviews, requireAdmin, type AdminRequest, type Review } from "@/lib/admin";

import { todayInSeoul } from "@/lib/dates";

type Props = { searchParams: Promise<{ month?: string; st?: string; type?: string }> };
const STATES = [["검토", "검토 필요"], ["대기", "CAPS 기록 전"], ["자동", "자동 통과"], ["확인", "직접 확인"], ["반려", "반려"], ["전체", "전체"]] as const;
// 표시 상태: 관리자가 확인·반려했으면 그 값, 아니면 CAPS 자동 대조 결과
function stateOf(r: AdminRequest, rv: Review | undefined): string {
  if (r.status === "확인") return "확인";
  if (r.status === "반려" || r.status === "취소") return "반려";
  if (!rv || rv.state === "auto") return "자동";
  return rv.state === "wait" ? "대기" : "검토";
}
const LABEL: Record<string, [string, string]> = { 검토: ["검토 필요", "warn"], 대기: ["CAPS 기록 전", "off"], 자동: ["자동 통과", "ok"], 확인: ["확인", "ok"], 반려: ["반려", "off"] };

export default async function RequestsPage({ searchParams }: Props) {
  const access = await requireAdmin("requests");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : todayInSeoul().slice(0, 7);
  const st = STATES.some(([k]) => k === sp.st) ? sp.st! : "검토";
  const [all, reviews] = await Promise.all([listRequests(`${month}-01`, monthEnd(month)), requestReviews(`${month}-01`, monthEnd(month))]);
  const types = [...new Set(all.map((r) => r.type))];
  const typed = sp.type && types.includes(sp.type) ? all.filter((r) => r.type === sp.type) : all;
  const state = (r: AdminRequest) => stateOf(r, reviews.get(r.key));
  const count = (k: string) => typed.filter((r) => k === "전체" || state(r) === k).length;
  const list = typed.filter((r) => st === "전체" || state(r) === st);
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
      <p className="adm-note">직원이 근태 앱으로 낸 신청을 CAPS와 자동으로 맞춰 봅니다. <b>일치하면 자동 통과</b>, 안 맞는 것만 &lsquo;검토 필요&rsquo;로 남습니다. 검토 필요한 잔업은 <b>확인을 눌러야 정산에 들어갑니다</b> (인정 시간은 신청과 CAPS 중 작은 값).</p>
      <div className="chips">
        {STATES.map(([k, label]) => <Link key={k} className="chip" aria-current={st === k ? "true" : undefined} href={q({ st: k })}>{label}<b>{count(k)}</b></Link>)}
        <span style={{ flex: 1 }} />
        <Link className="chip" aria-current={!sp.type ? "true" : undefined} href={q({ type: "" })}>모든 유형</Link>
        {types.map((t) => <Link key={t} className="chip" aria-current={sp.type === t ? "true" : undefined} href={q({ type: t })}>{t}</Link>)}
      </div>
      <div className="adm-panel">
        {list.length ? (
          <table className="adm-table">
            <thead><tr><th>직원</th><th>유형</th><th>날짜</th><th>내용</th><th>사유</th><th>CAPS 대조</th><th>처리</th></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}<div className="dim">{r.department} · {r.employeeNo}</div></td>
                  <td>{r.type}</td>
                  <td className="mono">{r.from}{r.to !== r.from ? ` ~ ${r.to}` : ""}</td>
                  <td>{r.detail}{r.confirmedHours != null && <div className="dim">확정 {r.confirmedHours}h</div>}</td>
                  <td className="dim" style={{ maxWidth: 260 }}>{r.reason}</td>
                  <td><span className={`tag ${LABEL[state(r)][1]}`}>{LABEL[state(r)][0]}</span>{reviews.get(r.key)?.note && <div className="dim">{reviews.get(r.key)?.note}</div>}</td>
                  <td>{(r.kind === "overtime" || r.kind === "leave") && state(r) !== "자동" && <RequestActions kind={r.kind} id={r.id} status={r.status} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>해당하는 신청이 없습니다.</p>}
      </div>
    </>
  );
}
