import { NextResponse } from "next/server";
import { privateCacheHeaders } from "@/lib/private-response-policy";

export function privateResponse(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function privateJson(body: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(body, { ...init, headers: privateCacheHeaders(init?.headers) });
}
