"use client";

export type StaffOption = { employeeNo: number; name: string; department: string };

export default function MemberPicker({ staff, value, onChange }: { staff: StaffOption[]; value: number[]; onChange: (v: number[]) => void }) {
  const byNo = new Map(staff.map((s) => [s.employeeNo, s]));
  return (
    <div>
      <div className="acts" style={{ flexWrap: "wrap", marginBottom: 6 }}>
        {value.length ? value.map((no) => (
          <span key={no} className="tag off" style={{ padding: "4px 8px" }}>
            {byNo.get(no)?.name ?? no}{" "}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== no))} aria-label={`${byNo.get(no)?.name ?? no} 빼기`} style={{ border: 0, background: "none", cursor: "pointer" }}>×</button>
          </span>
        )) : <span className="dim">아직 없음</span>}
      </div>
      <select value="" aria-label="인원 추가" onChange={(e) => { const no = Number(e.target.value); if (no && !value.includes(no)) onChange([...value, no]); }}>
        <option value="">+ 인원 추가</option>
        {staff.map((s) => <option key={s.employeeNo} value={s.employeeNo}>{s.department} · {s.name}</option>)}
      </select>
    </div>
  );
}
