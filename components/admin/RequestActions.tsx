"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = { kind: "overtime" | "leave"; id: number; status: string; hours?: number; confirmedHours?: number | null };

export default function RequestActions({ kind, id, status, hours, confirmedHours }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fixed, setFixed] = useState(confirmedHours != null ? String(confirmedHours) : hours != null ? String(hours) : "");
  const send = async (next: "확인" | "반려" | "신청") => {
    setBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = { kind, id, status: next };
      if (kind === "overtime" && next === "확인") body.confirmedHours = fixed === "" ? null : Number(fixed);
      const res = await fetch("/api/admin/requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!data.ok) throw new Error(data.message || "처리하지 못했습니다.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };
  if (status === "확인" || status === "반려") {
    return (
      <div className="acts">
        <button className="btn ghost" disabled={busy} onClick={() => send("신청")} type="button">되돌리기</button>
        {error && <span className="dim">{error}</span>}
      </div>
    );
  }
  return (
    <div className="acts">
      {kind === "overtime" && (
        <label className="dim" title="확정 시간 (비우면 신청 시간)">
          <input value={fixed} onChange={(e) => setFixed(e.target.value)} inputMode="decimal" aria-label="확정 시간" style={{ width: 52, padding: "5px 6px", border: "1px solid var(--line)", borderRadius: 8 }} />h
        </label>
      )}
      <button className="btn" disabled={busy} onClick={() => send("확인")} type="button">확인</button>
      <button className="btn ghost" disabled={busy} onClick={() => send("반려")} type="button">반려</button>
      {error && <span className="dim">{error}</span>}
    </div>
  );
}
