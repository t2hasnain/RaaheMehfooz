import { NextRequest, NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function GET(req: NextRequest) {
  try {
    const qs = req.nextUrl.searchParams.toString();
    const res = await proxyBackendJson(`/api/reports/clusters${qs ? `?${qs}` : ""}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ clusters: [], error: "Backend clusters service unavailable" }, { status: 503 });
  }
}
