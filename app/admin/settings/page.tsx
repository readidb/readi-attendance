import RoleEditor from "@/components/admin/RoleEditor";
import { listRoles, listStaff, requireAdmin, ROLE_PERMS } from "@/lib/admin";

export default async function SettingsPage() {
  const access = await requireAdmin("settings");
  if (!access) return <p className="adm-note">권한 설정은 전체 관리자만 할 수 있습니다.</p>;
  const [{ roles, supers }, staff] = await Promise.all([listRoles(), listStaff()]);
  const roleOf = new Map(roles.flatMap((r) => r.members.map((m) => [m.employeeNo, r.id] as const)));
  const superNos = new Set(supers.map((s) => s.employeeNo));
  const options = staff.filter((s) => s.status === "재직중" && !superNos.has(s.employeeNo))
    .map((s) => ({ employeeNo: s.employeeNo, name: s.name, department: s.department, roleId: roleOf.get(s.employeeNo) ?? null }))
    .sort((a, b) => a.department.localeCompare(b.department, "ko") || a.name.localeCompare(b.name, "ko"));
  return (
    <>
      <div className="adm-head"><h1>권한 설정</h1></div>
      <p className="adm-note">역할마다 볼 수 있는 메뉴를 고르고, 사람을 역할에 넣습니다. 한 사람은 역할 하나만 가집니다. 역할이 없으면 포탈에 들어올 수 없고, 직원 근태 앱은 그대로 쓸 수 있습니다.</p>
      <div className="adm-panel pad" style={{ marginBottom: 14 }}>
        <b>전체 관리자</b> <span className="dim">— 모든 메뉴와 권한 설정. DB에서 지정하며 이 화면에서는 바꿀 수 없습니다.</span>
        <div style={{ marginTop: 6 }}>{supers.map((s) => <span key={s.employeeNo} className="tag ok" style={{ marginRight: 6 }}>{s.name}</span>)}</div>
      </div>
      <RoleEditor roles={roles} perms={ROLE_PERMS.map(([k, l]) => [k, l])} staff={options} />
    </>
  );
}
