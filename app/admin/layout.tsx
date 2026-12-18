import type { Metadata } from "next";
import { after, connection } from "next/server";
import { todayInSeoul } from "@/lib/dates";
import { syncIfStale } from "@/lib/sync";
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
          <h1>업무포탈</h1>
          <p>포탈 권한이 있는 개인 링크로 먼저 접속한 뒤 다시 열어 주세요. 권한이 필요하면 전체 관리자에게 요청하세요.</p>
        </section>
      </main>
    );
  }
  // 가오픈: 화면을 보낸 뒤 Airtable 신청을 따라잡는다 (10분 간격, 실패해도 화면에는 영향 없음)
  after(() => syncIfStale(todayInSeoul()).catch((error) => console.error("Airtable sync failed", error)));
  return (
    <div className="adm">
      <AdminNav name={admin.name} roleName={admin.roleName} perms={admin.perms} />
      <main className="adm-main">{children}</main>
    </div>
  );
}
