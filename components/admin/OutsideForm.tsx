"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MemberPicker, { type StaffOption } from "@/components/admin/MemberPicker";

const field: React.CSSProperties = { display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 };
const input: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px", fontWeight: 400, minWidth: 0 };

export default function OutsideForm({ staff, today }: { staff: StaffOption[]; today: string }) {
  const router = useRouter();
  const [v, setV] = useState({ members: [] as number[], date: today, departTime: "", returnTime: "", purpose: "", place: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const submit = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/outside", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
      const data = (await res.json()) as { ok: boolean; message?: string; count?: number };
      if (!data.ok) throw new Error(data.message || "등록하지 못했습니다.");
      setMsg({ text: `${data.count}명 등록했습니다.` });
      setV({ ...v, members: [], purpose: "", place: "", departTime: "", returnTime: "" });
      router.refresh();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "등록하지 못했습니다.", err: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="adm-panel pad" style={{ marginBottom: 18 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="acts" style={{ marginBottom: 12 }}><h3 style={{ margin: 0, flex: 1 }}>외근 등록</h3><Link className="btn ghost" href="/admin/trips?tab=out">닫기</Link></div>
      <p className="dim" style={{ marginTop: 0 }}>구두 보고를 받은 외근을 남깁니다. 지문이 없는 날은 출발·복귀 시각으로 근무시간을 계산합니다.</p>
      <div style={{ ...field, marginBottom: 12 }}>인원<MemberPicker staff={staff} value={v.members} onChange={(members) => setV({ ...v, members })} /></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
        <label style={field}>날짜<input style={input} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} required /></label>
        <label style={field}>출발 시각<input style={input} value={v.departTime} onChange={(e) => setV({ ...v, departTime: e.target.value })} placeholder="09:30" /></label>
        <label style={field}>복귀 시각<input style={input} value={v.returnTime} onChange={(e) => setV({ ...v, returnTime: e.target.value })} placeholder="모르면 비움" /></label>
        <label style={field}>목적<input style={input} value={v.purpose} onChange={(e) => setV({ ...v, purpose: e.target.value })} /></label>
        <label style={field}>장소<input style={input} value={v.place} onChange={(e) => setV({ ...v, place: e.target.value })} /></label>
      </div>
      <div className="acts" style={{ marginTop: 14 }}><button className="btn" type="submit" disabled={busy || !v.members.length}>등록</button>{msg && <span className={`msg${msg.err ? " err" : ""}`} style={{ margin: 0 }}>{msg.text}</span>}</div>
    </form>
  );
}
