import { NextRequest, NextResponse } from "next/server";
import { proxyBackendJson } from "@/lib/backend";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const res = await proxyBackendJson(`/api/reports/${encodeURIComponent(id)}/feedback`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Backend feedback service unavailable" }, { status: 503 });
  }
}
