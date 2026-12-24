import { NextRequest, NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await proxyBackendJson("/api/routes/compare", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Backend routing service unavailable" }, { status: 503 });
  }
}
