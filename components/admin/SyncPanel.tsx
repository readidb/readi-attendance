"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SyncPanel({ configured, lastDone, last }: { configured: boolean; lastDone: string | null; last: Record<string, unknown> | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const run = async (scope: "recent" | "year") => {
    setBusy(true);
    setMsg({ text: scope === "year" ? "올해 전체를 맞추는 중… (1분 정도)" : "최근 두 달을 맞추는 중…" });
    try {
      const res = await fetch("/api/admin/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope }) });
      const d = (await res.json()) as { ok: boolean; message?: string; flexible?: number; overtime?: number; leave?: number; removed?: number; keys?: number; skipped?: number; ms?: number };
      if (!d.ok) throw new Error(d.message || "동기화하지 못했습니다.");
      setMsg({ text: `완료 — 유연근무 ${d.flexible} · 잔업 ${d.overtime} · 연차 ${d.leave}건${d.removed ? ` · 정리 ${d.removed}건` : ""}${d.keys ? ` · 접속키 ${d.keys}명 갱신` : ""}${d.skipped ? ` · 명단에 없는 직원 ${d.skipped}건 건너뜀` : ""} (${Math.round((d.ms ?? 0) / 1000)}초)` });
      router.refresh();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "동기화하지 못했습니다.", err: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm-panel pad">
      <p style={{ marginTop: 0 }}>가오픈 기간에는 직원들이 지금처럼 근태 앱(Airtable)으로 신청하고, 포탈은 <b>Airtable 신청을 자동으로 따라갑니다</b>. 관리자 화면을 열 때 10분이 지났으면 뒤에서 최근 두 달을 다시 맞춥니다. Airtable은 읽기만 합니다.</p>
      {!configured ? <p className="msg err">Airtable 연결 정보(AIRTABLE_TOKEN)가 이 환경에 없습니다. 설정 전까지는 동기화할 수 없습니다.</p> : (
        <div className="acts">
          <button className="btn" type="button" disabled={busy} onClick={() => run("recent")}>지금 맞추기 (최근 두 달)</button>
          <button className="btn ghost" type="button" disabled={busy} onClick={() => run("year")}>올해 전체 맞추기</button>
          <span className="dim">마지막 동기화 {lastDone ? new Date(lastDone).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "없음"}{last?.state === "failed" ? ` · 최근 실패: ${String(last.message ?? "")}` : ""}</span>
        </div>
      )}
      {msg && <p className={`msg${msg.err ? " err" : ""}`}>{msg.text}</p>}
    </div>
  );
}
