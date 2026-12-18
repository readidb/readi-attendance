import { NextResponse } from "next/server";
import { backend } from "@/lib/store";

// 배포 환경 점검용: 값은 내보내지 않고 설정 여부만 알려 준다.
export function GET() {
  const has = (name: string) => Boolean(process.env[name]);
  return NextResponse.json({
    backend,
    DATA_BACKEND: has("DATA_BACKEND"),
    SUPABASE_URL: has("SUPABASE_URL"),
    SUPABASE_SECRET_KEY: has("SUPABASE_SECRET_KEY"),
    SESSION_SECRET: has("SESSION_SECRET") || has("SESSION_SECRET_test") || has("SESSION_SECRET_TEST"),
    AIRTABLE_TOKEN: has("AIRTABLE_TOKEN"),
    VERCEL_ENV: process.env.VERCEL_ENV || "local",
    build: (process.env.VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7),
  }, { headers: { "Cache-Control": "no-store" } });
}
