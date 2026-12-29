import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { STORE_NAME } from "@/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  title: `${STORE_NAME} — POS & Inventory`,
  description: `Private barcode inventory and billing app for ${STORE_NAME}, Alur, Kodakara.`,
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: STORE_NAME,
  },
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#15803d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8f9fa] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
