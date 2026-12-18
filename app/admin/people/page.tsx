import Link from "next/link";
import CopyTsv from "@/components/admin/CopyTsv";
import WagePaste from "@/components/admin/WagePaste";
import { requireAdmin } from "@/lib/admin";
import { todayInSeoul } from "@/lib/dates";
import { completeness, GAP_KEYS, listPeople, type Person } from "@/lib/people";

type Props = { searchParams: Promise<{ status?: string; dept?: string; gap?: string; q?: string }> };

export default async function PeoplePage({ searchParams }: Props) {
  const access = await requireAdmin("people");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const sp = await searchParams;
  const year = Number(todayInSeoul().slice(0, 4));
  const all = await listPeople(year);
  const status = sp.status ?? "재직중";
  const q = (sp.q ?? "").trim();
  const gap = GAP_KEYS.find(([k]) => k === sp.gap);
  const list = all
    .filter((p) => (status === "전체" || p.status === status) && (!sp.dept || p.department === sp.dept) && (!gap || !p[gap[0]]) && (!q || [p.name, p.employeeNo, p.phone, p.email, p.duty].join(" ").includes(q)))
    .sort((a, b) => a.department.localeCompare(b.department, "ko") || a.name.localeCompare(b.name, "ko"));
  const depts = [...new Set(all.filter((p) => p.status !== "퇴사").map((p) => p.department))].sort();
  const link = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ status, dept: sp.dept, gap: sp.gap, q: sp.q, ...o }).filter(([, v]) => v) as [string, string][]).toString();
  const remain = (p: Person) => p.leaveGranted + p.leaveAdjust - p.leaveUsed;
  const tsv = ["사번\t이름\t부서\t직급\t재직상태\t입사일\t휴대전화\t이메일\t생년월일\t담당업무", ...list.map((p) => [p.employeeNo, p.name, p.department, p.position, p.status, p.hireDate, p.phone, p.email, p.birthDate, p.duty].join("\t"))].join("\n");
  return (
    <>
      <div className="adm-head">
        <h1>인사기록</h1>
        <form className="acts" action="/admin/people">
          <input type="hidden" name="status" value={status} />
          {sp.dept && <input type="hidden" name="dept" value={sp.dept} />}
          <input name="q" defaultValue={q} placeholder="이름·사번·전화·업무 검색" aria-label="검색" style={{ border: "1px solid var(--line)", borderRadius: 9, padding: "7px 10px" }} />
          <button className="btn ghost" type="submit">검색</button>
        </form>
        <CopyTsv text={tsv} />
      </div>
      {access.perms.includes("wage") && <div style={{ marginBottom: 12 }}><WagePaste /></div>}
      <p className="adm-note">인사기록카드를 대신합니다. 관리자만 볼 수 있습니다. 재직상태(퇴사 처리)는 DB 보호 규칙상 이 화면에서 바꿀 수 없어, 필요하면 요청해 주세요.</p>
      <div className="chips">
        {["재직중", "휴직", "퇴사", "전체"].map((x) => <Link key={x} className="chip" aria-current={status === x ? "true" : undefined} href={link({ status: x })}>{x}<b>{x === "전체" ? all.length : all.filter((p) => p.status === x).length}</b></Link>)}
        <span style={{ flex: 1 }} />
        <Link className="chip" aria-current={!sp.dept ? "true" : undefined} href={link({ dept: "" })}>모든 부서</Link>
        {depts.map((d) => <Link key={d} className="chip" aria-current={sp.dept === d ? "true" : undefined} href={link({ dept: d })}>{d}</Link>)}
      </div>
      <div className="chips">
        <span className="dim" style={{ alignSelf: "center" }}>빈칸 찾기:</span>
        {GAP_KEYS.map(([k, label]) => <Link key={k} className="chip" aria-current={sp.gap === k ? "true" : undefined} href={link({ gap: sp.gap === k ? "" : k })}>{label} 없음<b>{all.filter((p) => p.status !== "퇴사" && !p[k]).length}</b></Link>)}
      </div>
      <div className="adm-panel">
        <table className="adm-table">
          <thead><tr><th>직원</th><th>직급</th><th>입사일</th><th>휴대전화</th><th>이메일</th><th>연차 잔여</th>{access.perms.includes("wage") && <th>시급</th>}<th>채움</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/admin/people/${p.employeeNo}`}><b>{p.name}</b></Link><div className="dim">{p.department} · {p.employeeNo}{p.attMode !== "일반" ? ` · ${p.attMode}` : ""}</div></td>
                <td>{p.position}</td><td className="mono">{p.hireDate || "—"}</td><td className="mono">{p.phone || "—"}</td><td className="dim">{p.email || "—"}</td>
                <td className="mono">{remain(p)}일<div className="dim">부여 {p.leaveGranted + p.leaveAdjust} · 사용 {p.leaveUsed}</div></td>
                {access.perms.includes("wage") && <td className="mono">{p.hourlyWage ? Number(p.hourlyWage).toLocaleString("ko-KR") : <span className="dim">—</span>}</td>}
                <td><span className={`tag ${completeness(p) >= 80 ? "ok" : completeness(p) >= 40 ? "wait" : "warn"}`}>{completeness(p)}%</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="dim" style={{ padding: "14px 0" }}>해당하는 직원이 없습니다.</p>}
      </div>
    </>
  );
}
