import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import "./globals.css";
import { ShellWrapper } from "@/components/layout/ShellWrapper";
import { RouteGuard } from "@/components/layout/RouteGuard";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/components/ui/Toast";

const roboto = Roboto({
  weight: ["300", "400", "500", "700"],
  variable: "--font-roboto",
  subsets: ["latin"],
});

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning className={`${roboto.variable} antialiased`}>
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
