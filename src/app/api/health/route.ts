import { NextResponse } from "next/server";
import prisma from "@/lib/db-utils";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "healthy" }, { headers });
  } catch {
    return NextResponse.json({ status: "unhealthy" }, { status: 503, headers });
  }
}
