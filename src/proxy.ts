import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { browserContentPolicy } from "@/lib/browser-content-policy";
import { allowsApiRequestOrigin } from "@/lib/api-origin-policy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const api = path === "/api" || path.startsWith("/api/");
  const skipRefresh = /^\/(?:login|signup|reset-password|auth)(?:\/|$)/.test(path);
  if (api) {
    const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
    const origin = configuredUrl ? new URL(configuredUrl).origin : request.nextUrl.origin;
    if (!allowsApiRequestOrigin(request, origin)) {
      return NextResponse.json({ code: "origin_denied" }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    if (path === "/api/health") return NextResponse.next();
    return await updateSession(request);
  }
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const policy = browserContentPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = skipRefresh
    ? NextResponse.next({ request: { headers } })
    : await updateSession(request, headers);
  response.headers.set("Content-Security-Policy", policy);
  if (path === "/reset-password") response.headers.set("Referrer-Policy", "no-referrer");
  if (process.env.NODE_ENV === "production") response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    /*
     * Match all request paths EXCEPT:
     * - _next/static, _next/image (Next.js internals)
     * - favicon.ico, public assets
     */
    "/((?!_next/static|_next/image|favicon.ico|escapade-sw\\.js|offline\\.html|manifest\\.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
