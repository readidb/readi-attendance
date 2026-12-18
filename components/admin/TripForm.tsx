"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MemberPicker, { type StaffOption } from "@/components/admin/MemberPicker";

export type TripFormValue = {
  code: string; tripType: string; startDate: string; endDate: string; departTime: string; returnTime: string;
  purpose: string; place: string; memo: string; members: number[]; status: string; hasPlan: boolean; hasReport: boolean;
};

const field: React.CSSProperties = { display: "grid", gap: 4, fontSize: 13.5, fontWeight: 600 };
const input: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px", fontWeight: 400, minWidth: 0 };

export default function TripForm({ staff, initial, isNew }: { staff: StaffOption[]; initial: TripFormValue; isNew: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [plan, setPlan] = useState<File | null>(null);
  const [report, setReport] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const set = (k: keyof TripFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  const post = async (extra?: Record<string, string>) => {
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      if (extra) {
        form.set("code", v.code);
        for (const [k, val] of Object.entries(extra)) form.set(k, val);
      } else {
        if (!v.members.length) throw new Error("인원을 한 명 이상 넣어 주세요.");
        for (const k of ["code", "tripType", "startDate", "endDate", "departTime", "returnTime", "purpose", "place", "memo"] as const) form.set(k, v[k]);
        form.set("members", v.members.join(","));
        if (plan) form.set("plan", plan);
        if (report) form.set("report", report);
      }
      const res = await fetch("/api/admin/trips", { method: "POST", body: form });
      const data = (await res.json()) as { ok: boolean; message?: string; code?: string };
      if (!data.ok) throw new Error(data.message || "저장하지 못했습니다.");
      router.push(`/admin/trips?edit=${encodeURIComponent(data.code ?? v.code)}`);
      router.refresh();
      setMsg({ text: extra ? "처리했습니다." : `${data.code}로 저장했습니다.` });
      setPlan(null);
      setReport(null);
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "저장하지 못했습니다.", err: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="adm-panel pad" style={{ marginBottom: 18 }} onSubmit={(e) => { e.preventDefault(); void post(); }}>
      <div className="acts" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0, flex: 1 }}>{isNew ? "출장 등록" : `출장 ${v.code}`}{v.status === "취소" && <span className="tag off" style={{ marginLeft: 8 }}>취소됨</span>}</h3>
        <Link className="btn ghost" href="/admin/trips">닫기</Link>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <div style={field}>출장 코드<div style={{ ...input, background: "var(--background)", color: "var(--muted)" }}>{isNew ? "저장하면 자동으로 붙습니다" : v.code}</div></div>
        <label style={field}>유형<select style={input} value={v.tripType} onChange={set("tripType")}><option>국내출장</option><option>해외출장</option></select></label>
        <label style={field}>시작일<input style={input} type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value, endDate: v.endDate < e.target.value ? e.target.value : v.endDate })} required /></label>
        <label style={field}>종료일<input style={input} type="date" value={v.endDate} onChange={set("endDate")} required /></label>
        <label style={field}>출발 시각<input style={input} value={v.departTime} onChange={set("departTime")} placeholder="07:35" /></label>
        <label style={field}>복귀 시각<input style={input} value={v.returnTime} onChange={set("returnTime")} placeholder="선택" /></label>
      </div>
      <div style={{ ...field, marginTop: 12 }}>인원<MemberPicker staff={staff} value={v.members} onChange={(members) => setV({ ...v, members })} /></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginTop: 12 }}>
        <label style={field}>목적<input style={input} value={v.purpose} onChange={set("purpose")} /></label>
        <label style={field}>장소<input style={input} value={v.place} onChange={set("place")} /></label>
        <label style={field}>출장 계획서 {v.hasPlan && <a href={`/api/admin/trip-file?code=${encodeURIComponent(v.code)}&kind=plan`} target="_blank" rel="noopener">· 현재 파일 보기</a>}
          <input style={input} type="file" onChange={(e) => setPlan(e.target.files?.[0] ?? null)} /></label>
        {!isNew && (
          <label style={field}>복명서 <span className="dim" style={{ fontWeight: 400 }}>(다녀온 뒤 첨부)</span> {v.hasReport && <a href={`/api/admin/trip-file?code=${encodeURIComponent(v.code)}&kind=report`} target="_blank" rel="noopener">· 현재 파일 보기</a>}
            <input style={input} type="file" onChange={(e) => setReport(e.target.files?.[0] ?? null)} /></label>
        )}
        <label style={{ ...field, gridColumn: "1 / -1" }}>메모<textarea style={{ ...input, minHeight: 60 }} value={v.memo} onChange={set("memo")} /></label>
      </div>
      <div className="acts" style={{ marginTop: 14 }}>
        <button className="btn" type="submit" disabled={busy}>{isNew ? "등록" : "저장"}</button>
        {!isNew && <button className="btn ghost" type="button" disabled={busy} onClick={() => { if (v.status === "취소" || confirm(`${v.code} 출장을 취소할까요? 근태에서 출장 처리도 빠집니다.`)) void post({ action: v.status === "취소" ? "restore" : "cancel" }); }}>{v.status === "취소" ? "취소 되돌리기" : "출장 취소"}</button>}
        {msg && <span className={`msg${msg.err ? " err" : ""}`} style={{ margin: 0 }}>{msg.text}</span>}
      </div>
    </form>
  );
}
