"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MENU: Array<[string, Array<[string, string]>]> = [
  ["", [["/admin", "홈"]]],
  ["근태·인사", [["/admin/check", "근태 대조"], ["/admin/trips", "출장·외근"], ["/admin/requests", "신청 관리"], ["/admin/close", "월 정산·서명"]]],
  ["인사", [["/admin/people", "인사기록"]]],
  ["관리자", [["/admin/caps", "CAPS 입력"]]],
];

export default function AdminNav({ name }: { name: string }) {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label="관리자 메뉴">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/readi-logo.png" alt="READi" />
      <p className="sub">업무포탈 · {name}</p>
      {MENU.map(([group, items]) => (
        <div key={group || "home"}>
          {group && <h6>{group}</h6>}
          {items.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>
          ))}
        </div>
      ))}
      <h6>직원 화면</h6>
      <Link href="/">근태 신청 앱</Link>
    </nav>
  );
}
