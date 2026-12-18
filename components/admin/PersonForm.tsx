"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Field = [key: string, label: string, kind: string, full?: boolean];
const SECTIONS: Array<[string, Field[]]> = [
  ["기본", [["name", "이름", "text"], ["department", "부서", "dept"], ["position", "직급", "rank"], ["email", "회사 이메일", "email"], ["hireDate", "입사일", "date"], ["leftDate", "퇴사일", "date"], ["flatOverride", "포괄임금", "sel:,예,아니오"]]],
  ["개인", [["birthDate", "생년월일", "date"], ["gender", "성별", "sel:,남,여"], ["phone", "휴대전화", "tel"], ["personalEmail", "개인 이메일", "email"], ["ext", "내선번호", "text"], ["address", "주소", "text", true], ["emergencyName", "비상연락처 이름", "text"], ["emergencyRelation", "관계", "text"], ["emergencyPhone", "비상연락처 전화", "tel"]]],
  ["급여", [["hourlyWage", "통상임금 (시급, 원)", "num"]]],
  ["근태 관리", [["attMode", "관리 방식", "sel:일반,해외상주,근태 관리 제외"], ["attFrom", "적용 시작일", "date"], ["attTo", "적용 종료일", "date"]]],
  ["업무", [["duty", "담당업무", "text", true], ["memo", "메모", "area", true]]],
];
const RANKS = ["사원", "주임", "대리", "과장", "차장", "부장", "이사", "상무", "전무", "지사장", "CEO"];
const input: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px", minWidth: 0, width: "100%", fontWeight: 400 };

export default function PersonForm({ employeeNo, initial, depts, leave, year, status, hasPhoto, canWage }: {
  employeeNo: number; initial: Record<string, string>; depts: string[]; leave: { granted: number; adjust: number; used: number }; year: number; status: string; hasPhoto: boolean; canWage: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [lv, setLv] = useState({ granted: String(leave.granted), adjust: String(leave.adjust) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [photoKey, setPhotoKey] = useState(0);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeNo, values: v, leave: { granted: Number(lv.granted), adjust: Number(lv.adjust) }, year }) });
      const data = (await res.json()) as { ok: boolean; message?: string; changed?: number };
      if (!data.ok) throw new Error(data.message || "저장하지 못했습니다.");
      setMsg({ text: data.changed ? `${data.changed}개 항목을 저장했습니다.` : "바뀐 내용이 없습니다." });
      router.refresh();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "저장하지 못했습니다.", err: true });
    } finally {
      setBusy(false);
    }
  };
  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    setMsg({ text: "사진 올리는 중…" });
    const form = new FormData();
    form.set("employeeNo", String(employeeNo));
    form.set("photo", file);
    const res = await fetch("/api/admin/people", { method: "POST", body: form });
    const data = (await res.json()) as { ok: boolean; message?: string };
    setMsg(data.ok ? { text: "사진을 바꿨습니다." } : { text: data.message || "올리지 못했습니다.", err: true });
    if (data.ok) setPhotoKey((k) => k + 1);
  };
  const control = ([key, label, kind]: Field) => {
    const props = { id: `p_${key}`, value: v[key] ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [key]: e.target.value }), style: input, "aria-label": label };
    if (kind === "dept") return <select {...props}>{[...new Set([v[key], ...depts])].filter(Boolean).map((d) => <option key={d}>{d}</option>)}</select>;
    if (kind === "rank") return <select {...props}>{[...new Set([v[key], ...RANKS])].filter(Boolean).map((d) => <option key={d}>{d}</option>)}</select>;
    if (kind.startsWith("sel:")) return <select {...props}>{kind.slice(4).split(",").map((o) => <option key={o} value={o}>{o || "선택 안 함"}</option>)}</select>;
    if (kind === "area") return <textarea {...props} rows={3} />;
    return <input {...props} type={kind === "date" ? "date" : kind === "email" ? "email" : kind === "tel" ? "tel" : "text"} inputMode={kind === "num" ? "numeric" : undefined} />;
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="adm-panel pad" style={{ display: "flex", gap: 18, alignItems: "center", marginBottom: 14 }}>
        <div style={{ width: 84, height: 104, borderRadius: 10, background: "var(--blue-soft)", overflow: "hidden", flex: "none", display: "grid", placeItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {hasPhoto || photoKey ? <img key={photoKey} src={`/api/admin/photo?emp=${employeeNo}&v=${photoKey}`} alt="직원 사진" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span className="dim">사진 없음</span>}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{v.name} <span className="dim" style={{ fontWeight: 400 }}>{employeeNo}</span></div>
          <div className="dim">{v.department} · {v.position} · 재직상태 <b>{status}</b></div>
          <label className="btn ghost" style={{ display: "inline-block", marginTop: 8 }}>사진 올리기<input type="file" accept="image/*" hidden onChange={(e) => void uploadPhoto(e.target.files?.[0])} /></label>
        </div>
        <Link className="btn ghost" href="/admin/people">목록</Link>
      </div>
      {SECTIONS.filter(([title]) => canWage || title !== "급여").map(([title, fields]) => (
        <section key={title} className="adm-panel pad" style={{ marginBottom: 14 }}>
          <h3 style={{ margin: "0 0 10px" }}>{title}</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            {fields.map((f) => <label key={f[0]} style={{ display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600, gridColumn: f[3] ? "1 / -1" : undefined }}>{f[1]}{control(f)}</label>)}
          </div>
          {title === "급여" && <p className="dim" style={{ marginBottom: 0 }}>재무 정산용 참고값입니다. 수정 이력에는 금액 대신 &lsquo;변경&rsquo;만 남습니다.</p>}
        </section>
      ))}
      <section className="adm-panel pad" style={{ marginBottom: 14 }}>
        <h3 style={{ margin: "0 0 10px" }}>{year}년 연차</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 }}>부여<input style={input} value={lv.granted} onChange={(e) => setLv({ ...lv, granted: e.target.value })} inputMode="decimal" /></label>
          <label style={{ display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 }}>조정 (이월·차감)<input style={input} value={lv.adjust} onChange={(e) => setLv({ ...lv, adjust: e.target.value })} inputMode="decimal" /></label>
          <div style={{ display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 }}>사용 (앱 신청 기준)<div style={{ ...input, background: "var(--background)" }}>{leave.used}일</div></div>
          <div style={{ display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 }}>잔여<div style={{ ...input, background: "var(--background)" }}><b>{Number(lv.granted) + Number(lv.adjust) - leave.used}일</b></div></div>
        </div>
      </section>
      <div className="acts" style={{ position: "sticky", bottom: 0, background: "var(--background)", padding: "10px 0" }}>
        <button className="btn" type="submit" disabled={busy}>저장</button>
        {msg && <span className={`msg${msg.err ? " err" : ""}`} style={{ margin: 0 }}>{msg.text}</span>}
      </div>
    </form>
  );
}
