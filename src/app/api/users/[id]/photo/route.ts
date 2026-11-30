import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifySession, SESSION_COOKIE } from '@/lib/auth';
import { getUserById, updateUser, useKV } from '@/lib/users';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const EXT: Record<string, string> = {
  'image/jpeg': '.jpg', 'image/png': '.png',
  'image/webp': '.webp', 'image/gif': '.gif',
};
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

// GET — serve photo from KV (Vercel) or redirect to public path (local)
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const uid = parseInt(id, 10);
  if (isNaN(uid)) return new Response('Not found', { status: 404 });

  if (useKV()) {
    try {
      const { kv } = await import('@vercel/kv');
      const dataUrl = await kv.get<string>(`er:photo:${uid}`);
      if (!dataUrl || typeof dataUrl !== 'string') {
        return new Response('Not found', { status: 404 });
      }
      const [header, b64] = dataUrl.split(',');
      const contentType = header?.match(/data:([^;]+)/)?.[1] ?? 'image/jpeg';
      const bytes = Buffer.from(b64 ?? '', 'base64');
      return new Response(bytes, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'private, max-age=3600',
        },
      });
    } catch (e) {
      console.error('[photo] KV read failed:', e);
      return new Response('Error', { status: 500 });
    }
  }

  return new Response('Not found', { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await verifySession(token);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const uid = parseInt(id, 10);
  if (isNaN(uid)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });

  if (!session.isAdmin && session.userId !== uid) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const existing = await getUserById(uid);
  if (!existing) return NextResponse.json({ error: 'User not found' }, { status: 404 });

  let formData: FormData;
  try { formData = await req.formData(); }
  catch { return NextResponse.json({ error: 'Invalid form data' }, { status: 400 }); }

  const file = formData.get('photo');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No photo file provided' }, { status: 400 });
  }
  if (!ALLOWED.has(file.type)) {
    return NextResponse.json({ error: 'Only JPEG, PNG, WebP, or GIF images are allowed' }, { status: 400 });
  }

  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: 'Image must be under 2 MB' }, { status: 400 });
  }

  // On Vercel: store photo as base64 data URL in KV, serve via GET /api/users/[id]/photo
  if (useKV()) {
    try {
      const { kv } = await import('@vercel/kv');
      const b64 = Buffer.from(bytes).toString('base64');
      const dataUrl = `data:${file.type};base64,${b64}`;
      await kv.set(`er:photo:${uid}`, dataUrl);
      const photoPath = `/api/users/${uid}/photo`;
      const updated = await updateUser(uid, { photoPath });
      return NextResponse.json(updated);
    } catch (e) {
      console.error('[photo] KV write failed:', e);
      return NextResponse.json({ error: 'Failed to save photo. Please try again.' }, { status: 500 });
    }
  }

  // Local dev: write to public/uploads/photos/
  const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'photos');
  try {
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    // Remove old photo
    if (existing.photoPath && existing.photoPath.startsWith('/uploads/')) {
      const oldFile = path.join(process.cwd(), 'public', existing.photoPath);
      if (fs.existsSync(oldFile)) {
        try { fs.unlinkSync(oldFile); } catch { /* ignore */ }
      }
    }

    const ext = EXT[file.type] ?? '.jpg';
    const fileName = `${uid}${ext}`;
    fs.writeFileSync(path.join(uploadDir, fileName), Buffer.from(bytes));

    const photoPath = `/uploads/photos/${fileName}`;
    const updated = await updateUser(uid, { photoPath });
    return NextResponse.json(updated);
  } catch (e) {
    console.error('[photo] local write failed:', e);
    return NextResponse.json({ error: 'Failed to save photo.' }, { status: 500 });
  }
}
