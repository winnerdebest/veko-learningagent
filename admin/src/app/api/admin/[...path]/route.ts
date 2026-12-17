import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, getBackendUrl } from "@/lib/server";

async function proxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ detail: "Not authenticated." }, { status: 401 });
  }

  const { path } = await context.params;
  const subPath = path.join("/");
  const search = req.nextUrl.search || "";
  const targetUrl = `${getBackendUrl()}/api/admin/${subPath}${search}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };

  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const text = await req.text();
    if (text) {
      body = text;
      headers["Content-Type"] = "application/json";
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
    });

    const data = await upstream.json().catch(() => ({}));
    const res = NextResponse.json(data, { status: upstream.status });
    if (upstream.status === 401) {
      res.cookies.set(ADMIN_COOKIE_NAME, "", { path: "/", maxAge: 0 });
    }
    return res;
  } catch {
    return NextResponse.json(
      { detail: "Couldn't reach the Veko backend right now." },
      { status: 502 }
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
