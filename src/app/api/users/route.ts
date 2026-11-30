import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySession, SESSION_COOKIE } from '@/lib/auth';
import { getAllUsers, createUser } from '@/lib/users';
import type { CreateUserInput } from '@/lib/users';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await verifySession(token);
  return session?.isAdmin ? session : null;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  return NextResponse.json(await getAllUsers());
}

export async function POST(req: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({})) as Partial<CreateUserInput>;
  const { username, password, firstName, lastName, email, jobRole, department,
    permissions, accessDuration, accessStart, accessEnd, isAdmin } = body;

  if (!username || !password || !firstName || !lastName || !department ||
    !permissions?.length || !accessDuration || !accessStart || !accessEnd) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  try {
    const user = await createUser({
      username, password, firstName, lastName,
      email: email || '',
      jobRole: jobRole || '',
      department, permissions, accessDuration, accessStart, accessEnd,
      isAdmin: isAdmin ?? false,
    });
    return NextResponse.json(user, { status: 201 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Failed to create user';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
