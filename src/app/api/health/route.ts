import { NextResponse } from "next/server";
import { pingDatabase } from "@/lib/mongodb";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

/**
 * Lightweight, zero-data health & keep-alive endpoint.
 * - Called once daily by Vercel Cron (0 4 * * * = 9:30 AM IST) to prevent
 *   MongoDB Atlas M0 free tier from auto-pausing after 60 days of inactivity.
 * - Called silently once when the app opens to pre-warm the DB connection
 *   and by Settings -> System Status to show Vercel & MongoDB status.
 *
 * Intentionally returns no secrets, URIs, or stack traces.
 */
export async function GET() {
  const isVercel = process.env.VERCEL === "1";
  const environment = process.env.VERCEL_ENV || (process.env.NODE_ENV === "production" ? "production" : "development");
  const region = process.env.VERCEL_REGION || undefined;
  const timestamp = new Date().toISOString();

  try {
    const latencyMs = await pingDatabase();
    return NextResponse.json(
      {
        status: "ok",
        db: "connected",
        latencyMs,
        hosting: isVercel ? "vercel" : "local",
        environment,
        region,
        timestamp,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (err) {
    console.error("Health check failed:", err);
    return NextResponse.json(
      {
        status: "degraded",
        db: "disconnected",
        hosting: isVercel ? "vercel" : "local",
        environment,
        region,
        timestamp,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  }
}
