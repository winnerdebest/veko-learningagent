import { NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "veko_admin_token";

export function getBackendUrl(): string {
  return (
    process.env.VEKO_BACKEND_URL ||
    process.env.NEXT_PUBLIC_VEKO_BACKEND_URL ||
    "https://veko-backend.onrender.com"
  ).replace(/\/+$/, "");
}

export function attachAdminCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
