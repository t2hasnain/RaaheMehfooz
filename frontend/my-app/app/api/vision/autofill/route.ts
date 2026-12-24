import { NextRequest, NextResponse } from "next/server";
import { proxyBackendFormData } from "@/lib/backend";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const res = await proxyBackendFormData("/api/vision/autofill", formData);
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Backend Vision service unavailable" }, { status: 503 });
  }
}
