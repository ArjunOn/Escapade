import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
import { OfflineRegistration } from "@/components/layout/OfflineRegistration";
import { ShellWrapper } from "@/components/layout/ShellWrapper";
import { RouteGuard } from "@/components/layout/RouteGuard";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/components/ui/Toast";

export const metadata: Metadata = {
  title: "Escapade · Your Weekend Companion",
  description: "Discover local events, plan your weekend, and stay on budget — powered by AI.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Escapade",
  },
  keywords: ["events", "weekend", "planning", "budget", "local events", "things to do"],
  openGraph: {
    title: "Escapade · Your Weekend Companion",
    description: "Discover local events, plan your weekend, and stay on budget — powered by AI.",
    type: "website",
    siteName: "Escapade",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") await connection();
  return (
    <html lang="en">
      <body suppressHydrationWarning className="antialiased">
        <OfflineRegistration />
        <AuthProvider>
          <ToastProvider>
            <RouteGuard>
              <ShellWrapper>
                {children}
              </ShellWrapper>
            </RouteGuard>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
