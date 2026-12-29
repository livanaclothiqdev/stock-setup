import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { SESSION_COOKIE_NAME } from "@/lib/constants";

export async function isAuthenticatedRequest(
  request: NextRequest
): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const payload = await verifySessionToken(token);
  return payload !== null;
}

export async function requireApiAuth(
  request: NextRequest
): Promise<NextResponse | null> {
  const authed = await isAuthenticatedRequest(request);
  if (!authed) {
    return NextResponse.json(
      { error: "Please sign in to continue." },
      { status: 401 }
    );
  }
  return null;
}
