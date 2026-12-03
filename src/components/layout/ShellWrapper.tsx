"use client";

import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { MobileBottomNav } from "./MobileBottomNav";

// Routes that render full-screen without any chrome (no nav, no sidebar)
const BARE_ROUTES = ["/login", "/signup", "/reset-password", "/onboarding", "/auth/"];

export function ShellWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isBare = BARE_ROUTES.some(r => pathname === r || pathname.startsWith(r));

  if (isBare) {
    // Render children directly — pages supply their own full-screen layout
    return <>{children}</>;
  }

  return (
    <>
      <div className="app-shell">
        <Navbar />
        <main className="app-main pb-20 lg:pb-6">{children}</main>
      </div>
      <MobileBottomNav />
    </>
  );
}
