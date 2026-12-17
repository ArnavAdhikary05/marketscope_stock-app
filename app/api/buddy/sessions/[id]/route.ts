import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { auth } from '@/lib/better-auth/auth';
import { connectToDatabase } from '@/database/mongoose';
import { ChatSession } from '@/database/models/chat.model';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    await connectToDatabase();
    const doc = await ChatSession.findOne({ _id: id, userId: session.user.id }).lean();

    if (!doc) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    return NextResponse.json({
      session: {
        id: String(doc._id),
        title: doc.title,
        stockContext: doc.stockContext ?? null,
        messages: doc.messages ?? [],
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    console.error('GET /api/buddy/sessions/[id] error:', err);
    return NextResponse.json({ error: 'Failed to load chat session' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    await connectToDatabase();
    await ChatSession.deleteOne({ _id: id, userId: session.user.id });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/buddy/sessions/[id] error:', err);
    return NextResponse.json({ error: 'Failed to delete chat session' }, { status: 500 });
  }
}
