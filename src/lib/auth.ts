// Session + credential helpers for the shared team login.
// Edge-safe (uses `jose` + Web Crypto only) so it can run inside middleware.
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

export const SESSION_COOKIE = 'er_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function secretKey() {
  const s = process.env.AUTH_SECRET || 'dev-only-insecure-secret-change-in-prod';
  return new TextEncoder().encode(s);
}

export async function createSession(user: string): Promise<string> {
  return new SignJWT({ sub: user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return payload;
  } catch {
    return null;
  }
}

// Constant-time string compare (no Node crypto → stays edge-safe).
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function checkCredentials(user: string, pass: string): boolean {
  // Shared team login. Defaults below work out of the box; override with
  // AUTH_USER / AUTH_PASSWORD env vars to change them without a code change.
  const U = process.env.AUTH_USER || 'erdleads';
  const P = process.env.AUTH_PASSWORD || 'eastriver';
  return safeEqual(user.trim(), U) && safeEqual(pass, P);
}

export const sessionMaxAge = MAX_AGE;
