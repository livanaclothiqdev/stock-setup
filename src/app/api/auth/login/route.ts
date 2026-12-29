import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  getConfiguredPin,
  verifyPinString,
} from "@/lib/auth";
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from "@/lib/constants";
import { loginSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter your PIN." },
        { status: 400 }
      );
    }

    const expectedPin = getConfiguredPin();
    if (!expectedPin) {
      return NextResponse.json(
        { error: "Store PIN is not configured on the server." },
        { status: 500 }
      );
    }

    if (!verifyPinString(parsed.data.pin, expectedPin)) {
      return NextResponse.json(
        { error: "Incorrect PIN. Please try again." },
        { status: 401 }
      );
    }

    const token = await createSessionToken();
    const response = NextResponse.json({ ok: true });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });

    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Could not sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
