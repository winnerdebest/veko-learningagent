import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/server";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const callbackUrl = `${origin}/api/auth/callback`;
  const startUrl = `${getBackendUrl()}/api/admin/auth/google/start?redirect_to=${encodeURIComponent(
    callbackUrl
  )}`;
  return NextResponse.redirect(startUrl, 302);
}
