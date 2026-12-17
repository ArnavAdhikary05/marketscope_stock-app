import type { HistoricalOHLC } from '@/lib/prediction/arima';

export async function fetchYahooHistoricalOHLC(symbol: string): Promise<HistoricalOHLC[]> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const startUnix = Math.floor(new Date('2024-01-01T00:00:00Z').getTime() / 1000);
  const endUnix = Math.floor(Date.now() / 1000);

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    cleanSymbol
  )}?period1=${startUnix}&period2=${endUnix}&interval=1d`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
    },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance returned ${res.status} for ${cleanSymbol}`);
  }

  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp)) {
    throw new Error(`No historical data found for ${cleanSymbol}`);
  }

  const timestamps: number[] = result.timestamp;
  const quote = result.indicators?.quote?.[0] ?? {};
  const opens: Array<number | null> = quote.open ?? [];
  const highs: Array<number | null> = quote.high ?? [];
  const lows: Array<number | null> = quote.low ?? [];
  const closes: Array<number | null> = quote.close ?? [];

  const bars: HistoricalOHLC[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = closes[i];
    if (typeof close !== 'number' || !Number.isFinite(close)) continue;

    const open = typeof opens[i] === 'number' && Number.isFinite(opens[i]) ? opens[i]! : close;
    const high =
      typeof highs[i] === 'number' && Number.isFinite(highs[i])
        ? highs[i]!
        : Math.max(open, close);
    const low =
      typeof lows[i] === 'number' && Number.isFinite(lows[i])
        ? lows[i]!
        : Math.min(open, close);

    const date = new Date(timestamps[i] * 1000).toISOString().split('T')[0];
    bars.push({ date, open, high, low, close });
  }

  return bars;
}
