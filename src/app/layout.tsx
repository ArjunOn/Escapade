import type { Metadata } from "next";
import { Figtree, Gabarito } from "next/font/google";
import { headers } from "next/headers";
import { connection } from "next/server";
import "./globals.css";
import { OfflineRegistration } from "@/components/layout/OfflineRegistration";
import { ShellWrapper } from "@/components/layout/ShellWrapper";
import { RouteGuard } from "@/components/layout/RouteGuard";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/components/ui/Toast";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });
const heading = Gabarito({ subsets: ["latin"], variable: "--font-heading" });

// Runs before first paint on every route, so a dark page never flashes light. DarkModeToggle owns later changes.
const applySavedTheme = `try{var t=localStorage.getItem("escapade-theme")}catch(e){}
document.documentElement.dataset.theme=t==="dark"||t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"`;

export const metadata: Metadata = {
  title: "Escapade · Your Weekend Companion",
  description: "Browse public event listings, plan your weekend, and track spending.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Escapade",
  },
  keywords: ["events", "weekend", "planning", "budget", "local events", "things to do"],
  openGraph: {
    title: "Escapade · Your Weekend Companion",
    description: "Browse public event listings, plan your weekend, and track spending.",
    type: "website",
    siteName: "Escapade",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") await connection();
  const nonce = (await headers()).get("Content-Security-Policy")?.match(/'nonce-([^']+)'/)?.[1];
  return (
    <html lang="en" suppressHydrationWarning className={`${body.variable} ${heading.variable}`}>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: applySavedTheme }} />
      </head>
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
