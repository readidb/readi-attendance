"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Preview = { rows: number; people: number; from: string; to: string };

export default function CapsPaste() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const call = async (previewOnly: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/caps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, preview: previewOnly }) });
      const data = (await res.json()) as { ok: boolean; message?: string; rows: number; people: number; from: string; to: string; saved?: number; unknown?: number[] };
      if (!data.ok) throw new Error(data.message || "읽지 못했습니다.");
      if (previewOnly) {
        setPreview({ rows: data.rows, people: data.people, from: data.from, to: data.to });
      } else {
        setText("");
        setPreview(null);
        setMessage({ text: `${data.saved}줄 저장했습니다 (${data.from} ~ ${data.to}).${data.unknown?.length ? ` 명단에 없는 사번 ${data.unknown.join(", ")}은 건너뛰었습니다.` : ""} 근태 대조에 바로 반영됩니다.` });
        router.refresh();
      }
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "처리하지 못했습니다.", err: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm-panel pad">
      <p style={{ marginTop: 0 }}>CAPS에서 내려받은 엑셀을 열어 <b>시트 전체를 복사(Ctrl+A → Ctrl+C)</b>해서 아래에 붙여넣으세요. 총합 줄과 빈 줄은 자동으로 건너뜁니다. 같은 날짜를 다시 붙이면 새 값으로 바뀝니다.</p>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} placeholder="여기에 붙여넣기" aria-label="CAPS 붙여넣기" />
      <div className="acts" style={{ marginTop: 10 }}>
        <button className="btn ghost" type="button" disabled={busy || !text.trim()} onClick={() => call(true)}>미리 확인</button>
        <button className="btn" type="button" disabled={busy || !preview} onClick={() => call(false)}>저장</button>
        {preview && <span className="dim">{preview.from} ~ {preview.to} · {preview.people}명 · {preview.rows}줄 읽음</span>}
      </div>
      {message && <p className={`msg${message.err ? " err" : ""}`}>{message.text}</p>}
    </div>
  );
}
