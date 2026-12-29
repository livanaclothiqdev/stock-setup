import { SESSION_MAX_AGE_SECONDS } from "@/lib/constants";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface SessionPayload {
  role: "owner";
  iat: number;
  exp: number;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not configured in production.");
  }
  return "dev-only-insecure-secret-change-in-env";
}

export function getConfiguredPin(): string | null {
  const pin = process.env.APP_PIN;
  if (pin && pin.trim().length > 0) {
    return pin.trim();
  }
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  return "1234";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function verifyPinString(input: string, expected: string): boolean {
  const a = encoder.encode(input.trim());
  const b = encoder.encode(expected.trim());
  return constantTimeEqual(a, b);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    role: "owner",
    iat: now,
    exp: now + SESSION_MAX_AGE_SECONDS,
  };
  const payloadBytes = encoder.encode(JSON.stringify(payload));
  const payloadPart = bytesToBase64Url(payloadBytes);
  const key = await importHmacKey(getAuthSecret());
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadPart)
  );
  const sigPart = bytesToBase64Url(new Uint8Array(signature));
  return `${payloadPart}.${sigPart}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadPart, sigPart] = parts;
  if (!payloadPart || !sigPart) return null;

  try {
    const key = await importHmacKey(getAuthSecret());
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, encoder.encode(payloadPart))
    );
    const actualSig = base64UrlToBytes(sigPart);
    if (!constantTimeEqual(expectedSig, actualSig)) {
      return null;
    }

    const decoded = JSON.parse(
      decoder.decode(base64UrlToBytes(payloadPart))
    ) as SessionPayload;

    if (!decoded || typeof decoded.exp !== "number") {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp <= now) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
