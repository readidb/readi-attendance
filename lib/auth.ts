import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { backend, findActiveEmployeeByKey as findByKey, getActiveEmployee } from "@/lib/store";
import type { Employee } from "@/lib/types";

// 저장소마다 세션을 따로 둔다 (Airtable 레코드 ID와 사번이 섞이지 않도록).
const COOKIE_NAME = backend === "supabase" ? "readi_session_v2" : "readi_session";
const SESSION_SECONDS = 60 * 60 * 24 * 180;

interface SessionPayload {
  employeeRecordId: string;
  expiresAt: number;
}

function secret(): string {
  // 미리보기는 운영과 다른 값을 쓴다 (Vercel에서 같은 이름을 환경별로 나누기 어려워 별도 이름 허용).
  let value = process.env.SESSION_SECRET || process.env.SESSION_SECRET_test || process.env.SESSION_SECRET_TEST;
  // 미리보기 전용: 세션 비밀값이 없으면 Supabase 비밀 키에서 파생 (운영은 반드시 SESSION_SECRET 사용)
  if (!value && process.env.VERCEL_ENV !== "production" && process.env.SUPABASE_SECRET_KEY) {
    value = createHmac("sha256", process.env.SUPABASE_SECRET_KEY).update("readi-session-v2").digest("base64url");
  }
  if (!value || value.length < 32) throw new Error("SESSION_SECRET은 32자 이상이어야 합니다.");
  return value;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function encodeSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

function decodeSession(value: string): SessionPayload | null {
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return null;
  const expected = Buffer.from(sign(encoded));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString()) as SessionPayload;
    if (!payload.employeeRecordId || payload.expiresAt <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function findActiveEmployeeByKey(key: string): Promise<Employee | null> {
  return findByKey(key);
}

export async function setEmployeeSession(employeeRecordId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, encodeSession({
    employeeRecordId,
    expiresAt: Date.now() + SESSION_SECONDS * 1000,
  }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function clearEmployeeSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

/** 세션 쿠키에 든 직원 ID만 꺼낸다 (DB 조회 없음) */
export async function sessionRecordId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  return (token ? decodeSession(token) : null)?.employeeRecordId ?? null;
}

export async function requireActiveEmployee(): Promise<Employee | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  const session = token ? decodeSession(token) : null;
  if (!session) return null;
  return getActiveEmployee(session.employeeRecordId);
}
