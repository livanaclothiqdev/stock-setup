"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut, PackagePlus, ScanBarcode, Settings } from "lucide-react";
import { DbPrewarmer } from "@/components/DbPrewarmer";
import { STORE_LOCATION, STORE_NAME } from "@/lib/constants";

interface AppShellProps {
  children: React.ReactNode;
  headerAction?: React.ReactNode;
}

export function AppShell({ children, headerAction }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const isStock = pathname === "/" || pathname.startsWith("/stock");
  const isBilling = pathname.startsWith("/billing");
  const isSettings = pathname.startsWith("/settings");

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fa]">
      <DbPrewarmer />
      {/* Compact high-contrast header */}
      <header className="print-hide sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[20px] font-extrabold text-slate-900 tracking-tight leading-tight truncate">
              {STORE_NAME}
            </h1>
            <p className="text-[13px] font-medium text-slate-500 leading-tight truncate">
              {STORE_LOCATION}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerAction}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Sign out"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 active:bg-slate-200 flex items-center gap-1.5 text-[14px] font-semibold transition-colors disabled:opacity-60"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main scrollable content with bottom padding for the persistent 2-tab nav */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-4 pb-28">
        {children}
      </main>

      {/* Persistent oversized bottom navigation */}
      <nav
        aria-label="Main navigation"
        className="print-hide fixed bottom-0 inset-x-0 z-40 bg-white border-t-2 border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
      >
        <div className="max-w-xl mx-auto grid grid-cols-3 gap-2 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <Link
            href="/"
            className={`min-h-[62px] rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-2 text-[15px] sm:text-[17px] font-extrabold transition-colors leading-tight ${
              isStock
                ? "bg-green-700 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <PackagePlus className="w-6 h-6 shrink-0" strokeWidth={2.4} />
            <span>Add Stock</span>
          </Link>

          <Link
            href="/billing"
            className={`min-h-[62px] rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-2 text-[15px] sm:text-[17px] font-extrabold transition-colors leading-tight ${
              isBilling
                ? "bg-blue-700 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <ScanBarcode className="w-6 h-6 shrink-0" strokeWidth={2.4} />
            <span>Billing</span>
          </Link>

          <Link
            href="/settings"
            className={`min-h-[62px] rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-2 text-[15px] sm:text-[17px] font-extrabold transition-colors leading-tight ${
              isSettings
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Settings className="w-6 h-6 shrink-0" strokeWidth={2.4} />
            <span>Settings</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
