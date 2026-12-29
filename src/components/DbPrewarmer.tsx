"use client";

import { useEffect } from "react";

const PREWARM_KEY = "lc_db_prewarm_at";
const PREWARM_COOLDOWN_MS = 10 * 60 * 1000; // At most once every 10 minutes per tab

/**
 * Fires a single silent, non-blocking ping to /api/health when the app opens.
 * Pre-warms the serverless function and cached MongoDB connection while the
 * user is typing their PIN or filling the form — zero background polling.
 */
export function DbPrewarmer() {
  useEffect(() => {
    try {
      const last = Number(sessionStorage.getItem(PREWARM_KEY) || "0");
      const now = Date.now();
      if (now - last < PREWARM_COOLDOWN_MS) return;
      sessionStorage.setItem(PREWARM_KEY, String(now));
    } catch {
      // If sessionStorage is unavailable, proceed with a single mount ping
    }

    fetch("/api/health", {
      method: "GET",
      cache: "no-store",
      keepalive: false,
    }).catch(() => {
      // Silent best-effort pre-warm; real API calls will surface any error
    });
  }, []);

  return null;
}
