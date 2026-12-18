"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignUpload({ month, emp, again }: { month: string; emp: number; again: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"" | "busy" | "err">("");
  const [error, setError] = useState("");
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setState("busy");
    try {
      const form = new FormData();
      form.set("month", month);
      form.set("emp", String(emp));
      form.set("file", file);
      const res = await fetch("/api/admin/signoff", { method: "POST", body: form });
      const data = (await res.json()) as { ok: boolean; message?: string };
      if (!data.ok) throw new Error(data.message || "올리지 못했습니다.");
      setState("");
      router.refresh();
    } catch (e) {
      setState("err");
      setError(e instanceof Error ? e.message : "올리지 못했습니다.");
    }
  };
  return (
    <label className="btn ghost" style={{ display: "inline-block" }} title={error}>
      {state === "busy" ? "올리는 중…" : state === "err" ? "다시 시도" : again ? "다시 올리기" : "서명본 올리기"}
      <input type="file" accept="application/pdf,image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} disabled={state === "busy"} />
    </label>
  );
}
