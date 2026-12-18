import type { Metadata } from "next";
import { connection } from "next/server";
import AdminNav from "@/components/admin/AdminNav";
import { requireAdmin } from "@/lib/admin";
import "./admin.css";

export const metadata: Metadata = { title: "READi 업무포탈 · 관리자" };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection(); // 요청마다 렌더링 (아래 오류 처리에 이 신호가 잡히지 않도록 먼저 호출)
  const admin = await requireAdmin().catch((error) => {
    console.error(error);
    return null;
  });
  if (!admin) {
    return (
      <main className="access-page">
        <section className="access-card">
          <h1>관리자 전용 화면</h1>
          <p>관리자 권한이 있는 개인 링크로 먼저 접속한 뒤 다시 열어 주세요.</p>
        </section>
      </main>
    );
  }
  return (
    <div className="adm">
      <AdminNav name={admin.name} />
      <main className="adm-main">{children}</main>
    </div>
  );
}
