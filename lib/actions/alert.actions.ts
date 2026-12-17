'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { connectToDatabase } from '@/database/mongoose';
import { AlertModel } from '@/database/models/alert.model';
import { auth } from '@/lib/better-auth/auth';
import { getStockDetails } from '@/lib/actions/finnhub.actions';

async function getCurrentUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function getAlerts(): Promise<Alert[]> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return [];

    await connectToDatabase();
    const docs = await AlertModel.find({ userId }).sort({ createdAt: -1 }).lean();

    const uniqueSymbols = Array.from(new Set(docs.map((d) => String(d.symbol).toUpperCase())));
    const quotesMap = new Map<string, { currentPrice: number; changePercent?: number }>();

    await Promise.all(
      uniqueSymbols.map(async (sym) => {
        const details = await getStockDetails(sym);
        quotesMap.set(sym, {
          currentPrice: details.currentPrice ?? 0,
          changePercent: details.changePercent,
        });
      })
    );

    return docs.map((doc) => {
      const sym = String(doc.symbol).toUpperCase();
      const quote = quotesMap.get(sym);
      return {
        id: String(doc._id),
        symbol: sym,
        company: String(doc.company),
        alertName: String(doc.alertName),
        currentPrice: quote?.currentPrice ?? 0,
        alertType: doc.alertType,
        threshold: Number(doc.threshold),
        changePercent: quote?.changePercent,
      } satisfies Alert;
    });
  } catch (err) {
    console.error('getAlerts error:', err);
    return [];
  }
}

export async function createAlert(data: AlertData) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: 'Unauthorized' };

    const thresholdNum = Number(data.threshold);
    if (!Number.isFinite(thresholdNum) || thresholdNum <= 0) {
      return { success: false, error: 'Enter a valid positive price threshold' };
    }

    await connectToDatabase();
    await AlertModel.create({
      userId,
      symbol: data.symbol.trim().toUpperCase(),
      company: (data.company || data.symbol).trim(),
      alertName: data.alertName.trim(),
      alertType: data.alertType,
      threshold: thresholdNum,
    });

    revalidatePath('/watchlist');
    return { success: true };
  } catch (err) {
    console.error('createAlert error:', err);
    return { success: false, error: 'Failed to create alert' };
  }
}

export async function updateAlert(alertId: string, data: AlertData) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: 'Unauthorized' };

    const thresholdNum = Number(data.threshold);
    if (!Number.isFinite(thresholdNum) || thresholdNum <= 0) {
      return { success: false, error: 'Enter a valid positive price threshold' };
    }

    await connectToDatabase();
    const updated = await AlertModel.findOneAndUpdate(
      { _id: alertId, userId },
      {
        alertName: data.alertName.trim(),
        alertType: data.alertType,
        threshold: thresholdNum,
      },
      { new: true }
    );

    if (!updated) {
      return { success: false, error: 'Alert not found' };
    }

    revalidatePath('/watchlist');
    return { success: true };
  } catch (err) {
    console.error('updateAlert error:', err);
    return { success: false, error: 'Failed to update alert' };
  }
}

export async function deleteAlert(alertId: string) {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { success: false, error: 'Unauthorized' };

    await connectToDatabase();
    await AlertModel.deleteOne({ _id: alertId, userId });

    revalidatePath('/watchlist');
    return { success: true };
  } catch (err) {
    console.error('deleteAlert error:', err);
    return { success: false, error: 'Failed to delete alert' };
  }
}
