import createMiddleware from "next-intl/middleware";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

// Production only: /api/* is forwarded to the API as it is (the API treats "/api" as its PathBase),
// so the /auth requests that set and read the refresh cookie stay on this site's domain (see
// AUTH_API_BASE_URL in lib/apiClient). Off without API_PROXY_SECRET, e.g. in development.
const API_PREFIX = "/api";
const apiOrigin = process.env.NEXT_PUBLIC_API_URL;
const proxySecret = process.env.API_PROXY_SECRET;

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`)) {
    return forwardToApi(request);
  }
  return intlMiddleware(request);
}

// The API sees Vercel's address, not the visitor's, so the visitor's IP travels in X-Client-IP
// with the shared secret that makes the API believe it (TrustedProxyClientIp on the backend).
// Both are always set here, overwriting anything the browser sent under those names.
function forwardToApi(request: NextRequest) {
  if (!apiOrigin || !proxySecret) {
    return new NextResponse(null, { status: 404 });
  }

  const target = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, apiOrigin);
  const headers = new Headers(request.headers);
  headers.set("x-proxy-secret", proxySecret);
  const clientIp = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (clientIp) {
    headers.set("x-client-ip", clientIp);
  } else {
    headers.delete("x-client-ip");
  }

  return NextResponse.rewrite(target, { request: { headers } });
}

export const config = {
  matcher: ["/api/:path*", "/((?!api|_next|_vercel|.*\\..*).*)"],
};
