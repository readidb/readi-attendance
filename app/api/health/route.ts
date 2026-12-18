import { NextResponse } from "next/server";

// 배포 환경 점검용: 값은 내보내지 않고 설정 여부만 알려 준다.
export function GET() {
  const has = (name: string) => Boolean(process.env[name]);
  return NextResponse.json({
    backend: process.env.DATA_BACKEND === "supabase" ? "supabase" : "airtable",
    DATA_BACKEND: has("DATA_BACKEND"),
    SUPABASE_URL: has("SUPABASE_URL"),
    SUPABASE_SECRET_KEY: has("SUPABASE_SECRET_KEY"),
    SESSION_SECRET: (process.env.SESSION_SECRET || process.env.SESSION_SECRET_test || process.env.SESSION_SECRET_TEST || "").length >= 32,
    AIRTABLE_TOKEN: has("AIRTABLE_TOKEN"),
    VERCEL_ENV: process.env.VERCEL_ENV || "local",
  }, { headers: { "Cache-Control": "no-store" } });
}
