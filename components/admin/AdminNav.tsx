"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// [주소, 이름, 필요한 권한]
const MENU: Array<[string, Array<[string, string, string | null]>]> = [
  ["", [["/admin", "홈", null]]],
  ["근태·인사", [["/admin/check", "근태 대조", "check"], ["/admin/trips", "출장·외근", "trips"], ["/admin/requests", "신청 관리", "requests"], ["/admin/close", "월 정산·서명", "close"]]],
  ["인사", [["/admin/people", "인사기록", "people"]]],
  ["관리자", [["/admin/caps", "데이터 입력", "caps"], ["/admin/settings", "권한 설정", "settings"]]],
];

export default function AdminNav({ name, roleName, perms }: { name: string; roleName: string; perms: string[] }) {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label="관리자 메뉴">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/readi-logo.png" alt="READi" />
      <p className="sub">업무포탈 · {name}<br />{roleName}</p>
      {MENU.map(([group, items]) => {
        const shown = items.filter(([, , perm]) => !perm || perms.includes(perm));
        if (!shown.length) return null;
        return (
          <div key={group || "home"}>
            {group && <h6>{group}</h6>}
            {shown.map(([href, label]) => (
              <Link key={href} href={href} aria-current={path === href || (href !== "/admin" && path.startsWith(href + "/")) ? "page" : undefined}>{label}</Link>
            ))}
          </div>
        );
      })}
      <h6>직원 화면</h6>
      <Link href="/">근태 신청 앱</Link>
    </nav>
  );
}
