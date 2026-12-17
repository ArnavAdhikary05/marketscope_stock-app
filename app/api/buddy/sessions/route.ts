import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth } from '@/lib/better-auth/auth';
import { connectToDatabase } from '@/database/mongoose';
import { ChatSession } from '@/database/models/chat.model';

export async function GET() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const sessions = await ChatSession.find({ userId: session.user.id })
      .sort({ updatedAt: -1 })
      .select('_id title stockContext updatedAt createdAt')
      .limit(30)
      .lean();

    return NextResponse.json({
      sessions: sessions.map((s) => ({
        id: String(s._id),
        title: s.title,
        stockContext: s.stockContext ?? null,
        updatedAt: s.updatedAt,
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    console.error('GET /api/buddy/sessions error:', err);
    return NextResponse.json({ error: 'Failed to load chat sessions' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const title = typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : 'New Research Chat';
    const stockContext =
      typeof body?.stockContext === 'string' && body.stockContext.trim()
        ? body.stockContext.trim().toUpperCase()
        : undefined;

    await connectToDatabase();
    const created = await ChatSession.create({
      userId: session.user.id,
      title,
      stockContext,
      messages: [],
    });

    return NextResponse.json({
      session: {
        id: String(created._id),
        title: created.title,
        stockContext: created.stockContext ?? null,
        messages: [],
        updatedAt: created.updatedAt,
      },
    });
  } catch (err) {
    console.error('POST /api/buddy/sessions error:', err);
    return NextResponse.json({ error: 'Failed to create chat session' }, { status: 500 });
  }
}
