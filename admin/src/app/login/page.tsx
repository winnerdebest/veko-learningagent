import React from "react";
import { ShieldCheck } from "lucide-react";

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized_email:
    "This Google account isn’t on the Veko Admin allowlist. Sign in with an authorized email.",
  cancelled: "Google sign-in was cancelled. Try again whenever you’re ready.",
  session_expired: "Your sign-in session expired. Please try again.",
  invalid_session: "We couldn’t verify your admin session. Please try again.",
  network_error: "Couldn’t reach the Veko backend right now. Please try again.",
};

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.76H1.4v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.39 14.33A7.2 7.2 0 0 1 5.01 12c0-.81.14-1.6.38-2.33V6.58H1.4a12 12 0 0 0 0 10.84l3.99-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.58l3.99 3.09A7.17 7.17 0 0 1 12 4.75z"
      />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const sp = await searchParams;
  const errKey = sp?.error || "";
  const errMsg = errKey
    ? ERROR_MESSAGES[errKey] || "Couldn’t complete Google sign-in. Please try again."
    : null;

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="card p-8 relative overflow-hidden">
          <div className="flex flex-col items-center text-center mb-7">
            <img
              src="/images/icon.png"
              alt="Veko"
              className="w-14 h-14 rounded-2xl object-cover mb-4 border shadow-sm"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-bold tracking-tight">Veko Studio</h1>
              <span
                className="font-mono-code text-[10px] font-semibold px-1.5 py-0.5 rounded-md"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                OPS
              </span>
            </div>
            <p className="text-sm mt-2 leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              Sign in with your authorized Google account to manage Veko.
            </p>
          </div>

          {errMsg ? (
            <div
              className="text-xs leading-relaxed px-3.5 py-3 rounded-xl mb-5 border"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              {errMsg}
            </div>
          ) : null}

          <a
            href="/api/auth/google"
            className="btn-press w-full py-3 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 border"
            style={{
              backgroundColor: "var(--surface-elevated)",
              borderColor: "var(--border-strong)",
              color: "var(--ink)",
            }}
          >
            <GoogleMark />
            <span>Continue with Google</span>
          </a>

          <div
            className="flex items-center justify-center gap-1.5 text-[11px] mt-6"
            style={{ color: "var(--ink-tertiary)" }}
          >
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
            <span>Restricted to allowlisted Veko operators</span>
          </div>
        </div>
      </div>
    </div>
  );
}
