import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySession, createSession, SESSION_COOKIE, sessionMaxAge } from '@/lib/auth';
import { getUserById, updateUser, deleteUser } from '@/lib/users';
import type { UpdateUserInput } from '@/lib/users';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function getSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySession(token);
}

export async function GET(_req: Request, { params }: Ctx) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const uid = parseInt(id, 10);
  if (isNaN(uid)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });

  // Users can view their own profile; admins can view anyone
  if (!session.isAdmin && session.userId !== uid) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const user = await getUserById(uid);
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
  return NextResponse.json(user);
}

export async function PUT(req: Request, { params }: Ctx) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const uid = parseInt(id, 10);
  if (isNaN(uid)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });

  const isOwnProfile = session.userId === uid;
  if (!session.isAdmin && !isOwnProfile) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({})) as UpdateUserInput & { password?: string };

  // Regular users cannot change admin-only fields
  if (!session.isAdmin) {
    delete body.department;
    delete body.permissions;
    delete body.accessDuration;
    delete body.accessStart;
    delete body.accessEnd;
    delete body.isAdmin;
    delete body.isActive;
  }

  try {
    const updated = await updateUser(uid, body);
    const res = NextResponse.json(updated);

    // If the user updated their own username, refresh the session JWT so the
    // new username takes effect immediately (avoids change-password breakage).
    if (isOwnProfile && body.username && body.username !== session.sub) {
      const newToken = await createSession({
        sub: updated.username,
        userId: updated.id,
        isAdmin: updated.isAdmin,
        permissions: updated.permissions,
        accessStart: updated.accessStart,
        accessEnd: updated.accessEnd,
        accountExpiresAt: updated.expirationDate,
      });
      res.cookies.set(SESSION_COOKIE, newToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: sessionMaxAge,
      });
    }

    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Update failed';
    const status = msg.includes('KV') || msg.includes('Redis') ? 500 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await getSession();
  if (!session?.isAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const { id } = await params;
  const uid = parseInt(id, 10);
  if (isNaN(uid)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });

  // Prevent self-deletion
  if (session.userId === uid) {
    return NextResponse.json({ error: 'You cannot delete your own account' }, { status: 400 });
  }

  try {
    await deleteUser(uid);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Delete failed';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
