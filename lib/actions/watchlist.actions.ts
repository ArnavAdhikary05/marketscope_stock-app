'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { connectToDatabase } from '@/database/mongoose';
import { Watchlist } from '@/database/models/watchlist.model';
import { auth } from '@/lib/better-auth/auth';
import { getStockDetails } from '@/lib/actions/finnhub.actions';
import { formatChangePercent, formatMarketCapValue, formatPrice } from '@/lib/utils';

async function getCurrentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function getWatchlistSymbolsByEmail(email: string): Promise<string[]> {
  if (!email) return [];

  try {
    const mongoose = await connectToDatabase();
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection not found');

    // Better Auth stores users in the "user" collection
    const user = await db.collection('user').findOne<{ _id?: unknown; id?: string; email?: string }>({ email });

    if (!user) return [];

    const userId = (user.id as string) || String(user._id || '');
    if (!userId) return [];

    const items = await Watchlist.find({ userId }, { symbol: 1 }).lean();
    return items.map((i) => String(i.symbol));
  } catch (err) {
    console.error('getWatchlistSymbolsByEmail error:', err);
    return [];
  }
}

export async function getWatchlistSymbols(): Promise<string[]> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return [];

    await connectToDatabase();
    const items = await Watchlist.find({ userId }, { symbol: 1 }).lean();
    return items.map((i) => String(i.symbol).toUpperCase());
  } catch (err) {
    console.error('getWatchlistSymbols error:', err);
    return [];
  }
}

export async function isStockInWatchlist(symbol: string): Promise<boolean> {
  try {
    const userId = await getCurrentUserId();
    if (!userId || !symbol) return false;

    await connectToDatabase();
    const existing = await Watchlist.findOne({ userId, symbol: symbol.trim().toUpperCase() }).lean();
    return Boolean(existing);
  } catch (err) {
    console.error('isStockInWatchlist error:', err);
    return false;
  }
}

export async function addToWatchlist(symbol: string, company: string) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: 'Unauthorized' };

    const cleanSymbol = symbol.trim().toUpperCase();
    const cleanCompany = (company || cleanSymbol).trim();

    await connectToDatabase();
    await Watchlist.updateOne(
      { userId, symbol: cleanSymbol },
      { $setOnInsert: { userId, symbol: cleanSymbol, company: cleanCompany, addedAt: new Date() } },
      { upsert: true }
    );

    revalidatePath('/watchlist');
    revalidatePath(`/stocks/${cleanSymbol}`);
    return { success: true };
  } catch (err) {
    console.error('addToWatchlist error:', err);
    return { success: false, error: 'Failed to add to watchlist' };
  }
}

export async function removeFromWatchlist(symbol: string) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: 'Unauthorized' };

    const cleanSymbol = symbol.trim().toUpperCase();

    await connectToDatabase();
    await Watchlist.deleteOne({ userId, symbol: cleanSymbol });

    revalidatePath('/watchlist');
    revalidatePath(`/stocks/${cleanSymbol}`);
    return { success: true };
  } catch (err) {
    console.error('removeFromWatchlist error:', err);
    return { success: false, error: 'Failed to remove from watchlist' };
  }
}

export async function getWatchlistWithData(): Promise<StockWithData[]> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return [];

    await connectToDatabase();
    const items = await Watchlist.find({ userId }).sort({ addedAt: -1 }).lean();

    const enriched = await Promise.all(
      items.map(async (item) => {
        const details = await getStockDetails(item.symbol);
        return {
          userId: String(item.userId),
          symbol: String(item.symbol),
          company: details.company || String(item.company),
          addedAt: new Date(item.addedAt),
          currentPrice: details.currentPrice,
          changePercent: details.changePercent,
          priceFormatted: details.currentPrice !== undefined ? formatPrice(details.currentPrice) : 'N/A',
          changeFormatted: details.changePercent !== undefined ? formatChangePercent(details.changePercent) : 'N/A',
          marketCap: details.marketCap !== undefined ? formatMarketCapValue(details.marketCap) : 'N/A',
          peRatio: details.peRatio ?? 'N/A',
        } satisfies StockWithData;
      })
    );

    return enriched;
  } catch (err) {
    console.error('getWatchlistWithData error:', err);
    return [];
  }
}
