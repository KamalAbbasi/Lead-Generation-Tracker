// Session helpers — edge-safe (jose + Web Crypto only), runs in proxy.
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

export const SESSION_COOKIE = 'er_session';
const MAX_AGE = 60 * 60 * 24; // 24 hours — short enough that deactivation propagates daily

export interface SessionUser {
  sub: string;       // username
  userId: number;
  isAdmin: boolean;
  permissions: string[];   // ['warm', 'cold', 'reports']
  accessStart: string;     // HH:MM 24h PKT
  accessEnd: string;       // HH:MM 24h PKT
  accountExpiresAt: string | null; // ISO date or null
}

function secretKey() {
  const s = process.env.AUTH_SECRET || 'dev-only-insecure-secret-change-in-prod';
  return new TextEncoder().encode(s);
}

export async function createSession(user: SessionUser): Promise<string> {
  return new SignJWT({
    sub: user.sub,
    userId: user.userId,
    isAdmin: user.isAdmin,
    permissions: user.permissions,
    accessStart: user.accessStart,
    accessEnd: user.accessEnd,
    accountExpiresAt: user.accountExpiresAt,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<(JWTPayload & SessionUser) | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub || typeof payload.userId !== 'number') return null;
    return payload as JWTPayload & SessionUser;
  } catch {
    return null;
  }
}

export const sessionMaxAge = MAX_AGE;

// PKT time check — edge-safe (pure Date arithmetic, no locale API)
export function getCurrentPKTTime(): string {
  const now = Date.now();
  const pktMs = now + 5 * 3600000; // UTC+5
  const h = Math.floor(pktMs / 3600000) % 24;
  const m = Math.floor(pktMs / 60000) % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

export function isWithinWindow(start: string, end: string): boolean {
  const now = getCurrentPKTTime();
  return now >= start && now <= end;
}

export function isExpired(expirationDate: string | null): boolean {
  if (!expirationDate) return false;
  // Compare ISO date strings — works because YYYY-MM-DD sorts lexicographically
  const todayPKT = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
  return todayPKT > expirationDate;
}
