import { NextResponse } from 'next/server';
import { createSession, SESSION_COOKIE, sessionMaxAge } from '@/lib/auth';
import { verifyPassword, isWithinAccessWindow, isAccountExpired, ensureAdminExists } from '@/lib/users';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  await ensureAdminExists();

  const body = await req.json().catch(() => ({}));
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');

  if (!username || !password) {
    return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
  }

  const user = await verifyPassword(username, password);
  if (!user) {
    return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
  }

  if (!user.isActive) {
    return NextResponse.json(
      { error: 'Your account has been deactivated. Please contact your Administrator.' },
      { status: 403 },
    );
  }

  if (isAccountExpired(user.expirationDate)) {
    return NextResponse.json(
      { error: 'Your account access has expired. Please contact your Administrator.' },
      { status: 403 },
    );
  }

  if (!user.isAdmin && !isWithinAccessWindow(user.accessStart, user.accessEnd)) {
    return NextResponse.json(
      { error: 'Your dashboard access is currently restricted. You can access the dashboard during your assigned working hours.' },
      { status: 403 },
    );
  }

  const token = await createSession({
    sub: user.username,
    userId: user.id,
    isAdmin: user.isAdmin,
    permissions: user.permissions,
    accessStart: user.accessStart,
    accessEnd: user.accessEnd,
    accountExpiresAt: user.expirationDate,
  });

  const res = NextResponse.json({ ok: true, isAdmin: user.isAdmin, permissions: user.permissions });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: sessionMaxAge,
  });
  return res;
}
