import { NextRequest, NextResponse } from "next/server";
import { attachAdminCookie, getBackendUrl } from "@/lib/server";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const err = req.nextUrl.searchParams.get("error");
  const token = req.nextUrl.searchParams.get("token");

  if (err || !token) {
    const code = err || "cancelled";
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(code)}`, origin),
      302
    );
  }

  // Verify the admin token server-side with the Veko backend before setting HttpOnly cookie
  try {
    const verify = await fetch(`${getBackendUrl()}/api/admin/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!verify.ok) {
      return NextResponse.redirect(new URL("/login?error=invalid_session", origin), 302);
    }
  } catch {
    return NextResponse.redirect(new URL("/login?error=network_error", origin), 302);
  }

  const res = NextResponse.redirect(new URL("/", origin), 302);
  return attachAdminCookie(res, token);
}
