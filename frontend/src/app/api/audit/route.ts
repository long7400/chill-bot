import { NextRequest, NextResponse } from "next/server";
import { mockApi } from "@/lib/api/mock";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const page = searchParams.get("page")
      ? Number(searchParams.get("page"))
      : undefined;
    const pageSize = searchParams.get("pageSize")
      ? Number(searchParams.get("pageSize"))
      : undefined;
    const result = await mockApi.getAuditLog({ page, pageSize });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "SERVER_ERROR", message: "Failed to fetch audit log" },
      },
      { status: 500 },
    );
  }
}
