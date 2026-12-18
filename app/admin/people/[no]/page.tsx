import { notFound } from "next/navigation";
import PersonForm from "@/components/admin/PersonForm";
import { requireAdmin } from "@/lib/admin";
import { todayInSeoul } from "@/lib/dates";
import { BASE_KEYS, CARD_KEYS, listDepartments, listPeople, personHistory } from "@/lib/people";

const LABEL: Record<string, string> = {
  name: "이름", department: "부서", position: "직급", email: "회사 이메일", hireDate: "입사일", attMode: "근태 관리", attFrom: "적용 시작", attTo: "적용 종료",
  birthDate: "생년월일", gender: "성별", phone: "휴대전화", personalEmail: "개인 이메일", ext: "내선", address: "주소", emergencyName: "비상연락처 이름",
  emergencyRelation: "관계", emergencyPhone: "비상연락처 전화", duty: "담당업무", memo: "메모", hourlyWage: "통상임금", flatOverride: "포괄임금", leftDate: "퇴사일", leave: "연차", photo: "사진",
};

export default async function PersonPage({ params }: { params: Promise<{ no: string }> }) {
  const access = await requireAdmin("people");
  if (!access) return <p className="adm-note">이 메뉴를 볼 권한이 없습니다. 전체 관리자에게 권한 설정을 요청하세요.</p>;
  const { no } = await params;
  const year = Number(todayInSeoul().slice(0, 4));
  const [people, depts] = await Promise.all([listPeople(year), listDepartments()]);
  const p = people.find((x) => String(x.employeeNo) === no);
  if (!p) notFound();
  const history = await personHistory(p.id);
  const canWage = access.perms.includes("wage");
  const initial = Object.fromEntries([...BASE_KEYS, ...CARD_KEYS].filter((k) => canWage || k !== "hourlyWage").map((k) => [k, String(p[k] ?? "")]));
  return (
    <>
      <div className="adm-head"><h1>인사기록 · {p.name}</h1></div>
      <PersonForm employeeNo={p.employeeNo} initial={initial} depts={depts} leave={{ granted: p.leaveGranted, adjust: p.leaveAdjust, used: p.leaveUsed }} year={year} status={p.status} hasPhoto={p.hasPhoto} canWage={canWage} />
      <h3 style={{ margin: "20px 0 8px" }}>수정 이력</h3>
      <div className="adm-panel">
        {history.length ? (
          <table className="adm-table">
            <tbody>{history.map((h, i) => (
              <tr key={i}><td className="mono" style={{ whiteSpace: "nowrap" }}>{new Date(h.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</td><td className="dim">{h.by}</td>
                <td>{Object.entries(h.changes).map(([k, [a, b]]) => <div key={k}>{LABEL[k] ?? k}: <span className="dim">{a || "없음"}</span> → {b || "없음"}</div>)}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="dim" style={{ padding: "14px 0" }}>아직 수정한 적이 없습니다.</p>}
      </div>
    </>
  );
}
