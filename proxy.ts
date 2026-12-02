import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only (Next.js 16 Proxy, research R11): a request without a session cookie
 * goes to /sign-in. Every Server Action still verifies the session, and API Gateway verifies
 * the token on every API call.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("fa_id") || request.cookies.has("fa_refresh");
  if (hasSession) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the sign-in pages, Next.js assets, and public files.
  matcher: ["/((?!sign-in|sign-up|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|ico|txt)$).*)"],
};
