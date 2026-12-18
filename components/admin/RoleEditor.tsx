"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Role = { id: number; name: string; description: string; perms: string[]; members: Array<{ employeeNo: number; name: string; department: string }> };
type Staff = { employeeNo: number; name: string; department: string; roleId: number | null };

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json()) as { ok: boolean; message?: string };
  if (!data.ok) throw new Error(data.message || "저장하지 못했습니다.");
}

function RoleCard({ role, perms, staff, onError }: { role: Role | null; perms: Array<[string, string]>; staff: Staff[]; onError: (m: string) => void }) {
  const router = useRouter();
  const [v, setV] = useState({ name: role?.name ?? "", description: role?.description ?? "", perms: role?.perms ?? [] });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const run = async (work: () => Promise<void>, ok = "저장했습니다") => {
    setBusy(true);
    try { await work(); setSaved(ok); router.refresh(); setTimeout(() => setSaved(""), 2500); } catch (e) { onError(e instanceof Error ? e.message : "실패했습니다."); } finally { setBusy(false); }
  };
  const toggle = (k: string) => setV({ ...v, perms: v.perms.includes(k) ? v.perms.filter((p) => p !== k) : [...v.perms, k] });
  return (
    <section className="adm-panel pad" style={{ marginBottom: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(160px, 220px) 1fr", gap: 10, marginBottom: 10 }}>
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="역할 이름 (예: 인사담당)" aria-label="역할 이름" style={{ border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px", fontWeight: 700 }} />
        <input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="설명" aria-label="설명" style={{ border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px" }} />
      </div>
      <div className="chips" style={{ marginBottom: 8 }}>
        {perms.map(([k, label]) => (
          <label key={k} className="chip" aria-current={v.perms.includes(k) ? "true" : undefined} style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={v.perms.includes(k)} onChange={() => toggle(k)} style={{ marginRight: 6 }} />{label}
          </label>
        ))}
      </div>
      <div className="acts">
        <button className="btn" type="button" disabled={busy} onClick={() => run(() => call({ action: "saveRole", id: role?.id, ...v }))}>{role ? "저장" : "역할 만들기"}</button>
        {role && <button className="btn ghost" type="button" disabled={busy} onClick={() => { if (confirm(`'${role.name}' 역할을 지울까요? 이 역할을 가진 ${role.members.length}명은 포탈에 들어올 수 없게 됩니다.`)) void run(() => call({ action: "deleteRole", id: role.id }), "지웠습니다"); }}>역할 삭제</button>}
        {saved && <span className="dim">{saved}</span>}
      </div>
      {role && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          <b style={{ fontSize: 14 }}>이 역할을 가진 사람</b>
          <div className="acts" style={{ flexWrap: "wrap", margin: "8px 0" }}>
            {role.members.length ? role.members.map((m) => (
              <span key={m.employeeNo} className="tag off" style={{ padding: "4px 8px" }}>{m.department} · {m.name}{" "}
                <button type="button" aria-label={`${m.name} 빼기`} disabled={busy} onClick={() => run(() => call({ action: "assign", employeeNo: m.employeeNo, roleId: null }), "뺐습니다")} style={{ border: 0, background: "none", cursor: "pointer" }}>×</button>
              </span>
            )) : <span className="dim">아직 없음</span>}
          </div>
          <select value="" aria-label="사람 추가" disabled={busy} onChange={(e) => { const no = Number(e.target.value); if (no) void run(() => call({ action: "assign", employeeNo: no, roleId: role.id }), "추가했습니다"); }} style={{ border: "1px solid var(--line)", borderRadius: 9, padding: "7px 10px" }}>
            <option value="">+ 사람 추가</option>
            {staff.filter((s) => s.roleId !== role.id).map((s) => <option key={s.employeeNo} value={s.employeeNo}>{s.department} · {s.name}{s.roleId ? " (다른 역할에서 옮김)" : ""}</option>)}
          </select>
        </div>
      )}
    </section>
  );
}

export default function RoleEditor({ roles, perms, staff }: { roles: Role[]; perms: Array<[string, string]>; staff: Staff[] }) {
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  return (
    <>
      {error && <p className="msg err" style={{ marginTop: 0 }}>{error}</p>}
      {roles.map((r) => <RoleCard key={`${r.id}-${r.perms.join()}-${r.members.length}`} role={r} perms={perms} staff={staff} onError={setError} />)}
      {adding ? <RoleCard role={null} perms={perms} staff={staff} onError={setError} /> : <button className="btn ghost" type="button" onClick={() => setAdding(true)}>+ 새 역할</button>}
    </>
  );
}
