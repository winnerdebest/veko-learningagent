import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Veko Admin",
  description: "Veko operations, subscriptions, voice telemetry & live config portal",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
