import { NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function GET() {
  try {
    const res = await proxyBackendJson("/api/analytics");
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Backend analytics unavailable" }, { status: 503 });
  }
}
