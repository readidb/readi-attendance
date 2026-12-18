"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// 엑셀에서 "사번(또는 이름) | 시급" 두 열을 복사해 붙여넣기
function parse(text: string) {
  return text.replace(/\r/g, "").split("\n").map((l) => l.split("\t").map((c) => c.trim())).filter((c) => c.length >= 2 && c[0])
    .map(([key, ...rest]) => ({ key, wage: Number(rest.find((x) => /\d/.test(x))?.replace(/[^\d]/g, "") ?? NaN) }))
    .filter((r) => !/사번|이름|성명/.test(r.key));
}

export default function WagePaste() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const rows = parse(text);
  const bad = rows.filter((r) => !Number.isFinite(r.wage));
  if (!open) return <button className="btn ghost" type="button" onClick={() => setOpen(true)}>통상임금 일괄 입력</button>;
  return (
    <div className="adm-panel pad" style={{ margin: "0 0 14px", width: "100%" }}>
      <p style={{ marginTop: 0 }}>엑셀에서 <b>사번(또는 이름)</b>과 <b>시급</b> 두 열을 복사해 붙여넣으세요. 머리글 줄과 쉼표·&lsquo;원&rsquo;은 알아서 무시합니다. 기존 값은 새 값으로 바뀝니다.</p>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setMsg(null); }} placeholder={"37633\t15000\n37643\t10000"} aria-label="통상임금 붙여넣기" style={{ minHeight: 120 }} />
      <div className="acts" style={{ marginTop: 8 }}>
        <button className="btn" type="button" disabled={!rows.length || !!bad.length} onClick={async () => {
          const res = await fetch("/api/admin/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "wages", wages: rows }) });
          const data = (await res.json()) as { ok: boolean; message?: string; saved?: number; unknown?: string[] };
          if (!data.ok) { setMsg({ text: data.message || "저장하지 못했습니다.", err: true }); return; }
          setMsg({ text: `${data.saved}명 저장했습니다.${data.unknown?.length ? ` 찾지 못한 줄: ${data.unknown.join(", ")}` : ""}`, err: !!data.unknown?.length });
          setText("");
          router.refresh();
        }}>{rows.length}명 저장</button>
        <button className="btn ghost" type="button" onClick={() => setOpen(false)}>닫기</button>
        {bad.length > 0 && <span className="dim">시급을 읽지 못한 줄: {bad.map((b) => b.key).join(", ")}</span>}
        {msg && <span className={`msg${msg.err ? " err" : ""}`} style={{ margin: 0 }}>{msg.text}</span>}
      </div>
    </div>
  );
}
