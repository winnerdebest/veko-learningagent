"use client";

import React, { useState } from "react";
import { Smartphone } from "lucide-react";
import { SITE } from "@/lib/site";

function AppleMark({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function DownloadButtons({ centered = false }: { centered?: boolean }) {
  const [notice, setNotice] = useState(false);
  const hasAppStoreLink = SITE.appStoreUrl.trim().length > 0;

  return (
    <div className={centered ? "flex flex-col items-center" : "flex flex-col items-start"}>
      <div
        className={`flex flex-wrap items-center gap-3 ${
          centered ? "justify-center" : "justify-start"
        }`}
      >
        {hasAppStoreLink ? (
          <a
            href={SITE.appStoreUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="veko-btn-primary px-6 py-3.5 text-[15px]"
          >
            <AppleMark className="w-[18px] h-[18px] -mt-0.5" />
            <span>Download on the App Store</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => setNotice(true)}
            className="veko-btn-primary px-6 py-3.5 text-[15px]"
          >
            <AppleMark className="w-[18px] h-[18px] -mt-0.5" />
            <span>Download on the App Store</span>
          </button>
        )}

        <div
          className="inline-flex items-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-medium select-none"
          style={{
            backgroundColor: "var(--color-surface)",
            borderColor: "var(--color-border)",
            color: "var(--color-ink-secondary)",
          }}
        >
          <Smartphone className="w-4 h-4 opacity-70" />
          <span>Android</span>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: "var(--color-surface-subtle)",
              color: "var(--color-ink-tertiary)",
            }}
          >
            {SITE.androidStatus}
          </span>
        </div>
      </div>

      {notice && !hasAppStoreLink ? (
        <p
          role="status"
          className="mt-3 text-xs font-medium"
          style={{ color: "var(--color-brand)" }}
        >
          Veko for iOS is wrapping up App Store review. The download link will go live here soon.
        </p>
      ) : null}
    </div>
  );
}
