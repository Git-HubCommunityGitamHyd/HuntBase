import { NextRequest, NextResponse } from "next/server";
export const config = {
  matcher: ["/admin/:path*", "/super-admin/:path*", "/api/admin/:path*", "/api/super-admin/:path*"],
};

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;



  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isSuperAdminRoute = pathname === "/super-admin" || pathname.startsWith("/super-admin/");
  const superApi = pathname.startsWith("/api/super-admin/");
  const isAdminApiRoute = superApi || pathname.startsWith("/api/admin/") || pathname === "/api/admin";

  if (!isAdminRoute && !isSuperAdminRoute && !isAdminApiRoute) {
    return NextResponse.next();
  }

  const { getSession } = await import("@/lib/auth/session");
  const session = await getSession(request, "admin");
  if (!session || session.kind !== "admin") {
    if (isAdminApiRoute) {
      return NextResponse.json(
        { success: false, message: "Unauthorized: admin session required" },
        { status: 401 }
      );
    }

    const loginUrl = new URL("/admin-login", request.url);
    loginUrl.searchParams.set("redirect", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  if (superApi && session.role !== "super_admin") {
    return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
  }
  if (isSuperAdminRoute && session.role !== "super_admin") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  const requestHeaders = new Headers(request.headers);
  for (const key of Array.from(requestHeaders.keys())) {
    if (key.startsWith("x-user-") || key === "x-organization-id") requestHeaders.delete(key);
  }
  requestHeaders.set("x-user-id", session.id);
  requestHeaders.set("x-user-role", session.role);
  if (session.organizationId) {
    requestHeaders.set("x-organization-id", session.organizationId);
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}
