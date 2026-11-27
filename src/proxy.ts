// Next 16 "Proxy" (formerly middleware) — gates every route behind the team
// login. Unauthenticated: pages redirect to /login, API calls get 401.
// (The /api/data route also re-checks the session itself, defense in depth.)
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySession, SESSION_COOKIE, isWithinWindow, isExpired } from '@/lib/auth';

const PUBLIC_PATHS = ['/login', '/api/auth/login'];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    if (pathname !== '/') url.searchParams.set('from', pathname);
    return NextResponse.redirect(url);
  }

  // Admin-only routes
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/users')) {
    if (!session.isAdmin) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const url = req.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  // Non-admin: check account expiry + PKT access window
  if (!session.isAdmin) {
    if (isExpired(session.accountExpiresAt)) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Your account access has expired.' }, { status: 403 });
      }
      const url = req.nextUrl.clone();
      url.pathname = '/login';
      url.searchParams.set('reason', 'expired');
      return NextResponse.redirect(url);
    }
    if (!isWithinWindow(session.accessStart, session.accessEnd)) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Access restricted to your assigned working hours.' }, { status: 403 });
      }
      const url = req.nextUrl.clone();
      url.pathname = '/login';
      url.searchParams.set('reason', 'hours');
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  // run on everything except Next static assets + image files
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
