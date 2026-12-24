import { NextRequest, NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function GET(req: NextRequest) {
  try {
    const qs = req.nextUrl.searchParams.toString();
    const res = await proxyBackendJson(`/api/geocode/reverse?${qs}`);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ area: "Karachi", source: "offline_fallback" }, { status: 200 });
  }
}
