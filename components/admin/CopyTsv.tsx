"use client";

import { useState } from "react";

export default function CopyTsv({ text, label = "엑셀용 복사" }: { text: string; label?: string }) {
  const [done, setDone] = useState("");
  return (
    <button className="btn ghost" type="button" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone("복사됨 — 엑셀에 붙여넣으세요"); } catch { setDone("복사가 막혀 있습니다"); }
      setTimeout(() => setDone(""), 3000);
    }}>{done || label}</button>
  );
}
