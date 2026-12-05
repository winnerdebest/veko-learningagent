import { NextRequest, NextResponse } from "next/server";
import { attachAdminCookie, getBackendUrl } from "@/lib/server";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const upstream = await fetch(`${getBackendUrl()}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: String(body?.email || ""),
        password: String(body?.password || ""),
      }),
      cache: "no-store",
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !data?.token) {
      return NextResponse.json(
        { detail: data?.detail || "Invalid credentials." },
        { status: upstream.status || 401 }
      );
    }

    const res = NextResponse.json({ ok: true, email: data.email });
    return attachAdminCookie(res, data.token);
  } catch {
    return NextResponse.json(
      { detail: "Couldn't reach the Veko backend. Check VEKO_BACKEND_URL." },
      { status: 502 }
    );
  }
}
