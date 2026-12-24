import { NextRequest, NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function GET(req: NextRequest) {
  try {
    const qs = req.nextUrl.searchParams.toString();
    const res = await proxyBackendJson(`/api/reports${qs ? `?${qs}` : ""}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ reports: [], error: "Backend reports service unavailable" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await proxyBackendJson("/api/reports", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Backend report creation unavailable" }, { status: 503 });
  }
}
