'use server';

import { getDateRange, validateArticle, formatArticle } from '@/lib/utils';
import { POPULAR_STOCK_SYMBOLS } from '@/lib/constants';
import { cache } from 'react';

const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1';
const NEXT_PUBLIC_FINNHUB_API_KEY = process.env.NEXT_PUBLIC_FINNHUB_API_KEY ?? '';

const memoryCache = new Map<string, { expiresAt: number; data: unknown }>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const POPULAR_STOCK_FALLBACK: Record<string, { name: string; exchange: string }> = {
  AAPL: { name: 'Apple Inc', exchange: 'NASDAQ' },
  MSFT: { name: 'Microsoft Corp', exchange: 'NASDAQ' },
  GOOGL: { name: 'Alphabet Inc', exchange: 'NASDAQ' },
  AMZN: { name: 'Amazon.com Inc', exchange: 'NASDAQ' },
  TSLA: { name: 'Tesla Inc', exchange: 'NASDAQ' },
  META: { name: 'Meta Platforms Inc', exchange: 'NASDAQ' },
  NVDA: { name: 'NVIDIA Corp', exchange: 'NASDAQ' },
  NFLX: { name: 'Netflix Inc', exchange: 'NASDAQ' },
  ORCL: { name: 'Oracle Corp', exchange: 'NYSE' },
  CRM: { name: 'Salesforce Inc', exchange: 'NYSE' },
};

async function fetchJSON<T>(url: string, revalidateSeconds?: number): Promise<T> {
  const now = Date.now();
  if (revalidateSeconds && revalidateSeconds > 0) {
    const cached = memoryCache.get(url);
    if (cached && cached.expiresAt > now) {
      return cached.data as T;
    }

    const existingPromise = inFlightRequests.get(url);
    if (existingPromise) {
      return (await existingPromise) as T;
    }
  }

  const options: RequestInit & { next?: { revalidate?: number } } = revalidateSeconds
    ? { cache: 'force-cache', next: { revalidate: revalidateSeconds } }
    : { cache: 'no-store' };

  const reqPromise = (async () => {
    const res = await fetch(url, options);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Fetch failed ${res.status}: ${text}`);
    }
    const json = (await res.json()) as T;
    if (revalidateSeconds && revalidateSeconds > 0) {
      memoryCache.set(url, {
        expiresAt: Date.now() + revalidateSeconds * 1000,
        data: json,
      });
    }
    return json;
  })();

  if (revalidateSeconds && revalidateSeconds > 0) {
    inFlightRequests.set(url, reqPromise);
  }

  try {
    return await reqPromise;
  } finally {
    inFlightRequests.delete(url);
  }
}

export { fetchJSON };

export async function getNews(symbols?: string[]): Promise<MarketNewsArticle[]> {
  try {
    const range = getDateRange(5);
    const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
    if (!token) {
      throw new Error('FINNHUB API key is not configured');
    }
    const cleanSymbols = (symbols || [])
      .map((s) => s?.trim().toUpperCase())
      .filter((s): s is string => Boolean(s));

    const maxArticles = 6;

    // If we have symbols, try to fetch company news per symbol and round-robin select
    if (cleanSymbols.length > 0) {
      const perSymbolArticles: Record<string, RawNewsArticle[]> = {};

      await Promise.all(
        cleanSymbols.map(async (sym) => {
          try {
            const url = `${FINNHUB_BASE_URL}/company-news?symbol=${encodeURIComponent(sym)}&from=${range.from}&to=${range.to}&token=${token}`;
            const articles = await fetchJSON<RawNewsArticle[]>(url, 300);
            perSymbolArticles[sym] = (articles || []).filter(validateArticle);
          } catch (e) {
            console.error('Error fetching company news for', sym, e);
            perSymbolArticles[sym] = [];
          }
        })
      );

      const collected: MarketNewsArticle[] = [];
      // Round-robin up to 6 picks
      for (let round = 0; round < maxArticles; round++) {
        for (let i = 0; i < cleanSymbols.length; i++) {
          const sym = cleanSymbols[i];
          const list = perSymbolArticles[sym] || [];
          if (list.length === 0) continue;
          const article = list.shift();
          if (!article || !validateArticle(article)) continue;
          collected.push(formatArticle(article, true, sym, round));
          if (collected.length >= maxArticles) break;
        }
        if (collected.length >= maxArticles) break;
      }

      if (collected.length > 0) {
        // Sort by datetime desc
        collected.sort((a, b) => (b.datetime || 0) - (a.datetime || 0));
        return collected.slice(0, maxArticles);
      }
      // If none collected, fall through to general news
    }

    // General market news fallback or when no symbols provided
    const generalUrl = `${FINNHUB_BASE_URL}/news?category=general&token=${token}`;
    const general = await fetchJSON<RawNewsArticle[]>(generalUrl, 300);

    const seen = new Set<string>();
    const unique: RawNewsArticle[] = [];
    for (const art of general || []) {
      if (!validateArticle(art)) continue;
      const key = `${art.id}-${art.url}-${art.headline}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(art);
      if (unique.length >= 20) break; // cap early before final slicing
    }

    const formatted = unique.slice(0, maxArticles).map((a, idx) => formatArticle(a, false, undefined, idx));
    return formatted;
  } catch (err) {
    console.error('getNews error:', err);
    throw new Error('Failed to fetch news');
  }
}

export const searchStocks = cache(async (query?: string): Promise<StockWithWatchlistStatus[]> => {
  try {
    const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
    if (!token) {
      // If no token, log and return empty to avoid throwing per requirements
      console.error('Error in stock search:', new Error('FINNHUB API key is not configured'));
      return [];
    }

    const trimmed = typeof query === 'string' ? query.trim() : '';

    type Profile2Response = { name?: string; ticker?: string; exchange?: string } | null;
    type InternalSearchResult = FinnhubSearchResult & { __exchange?: string };

    let results: InternalSearchResult[] = [];

    if (!trimmed) {
      // Fetch top 10 popular symbols' profiles (cached in memory for 1 hour)
      const top = POPULAR_STOCK_SYMBOLS.slice(0, 10);
      const profiles = await Promise.all(
        top.map(async (sym) => {
          try {
            const url = `${FINNHUB_BASE_URL}/stock/profile2?symbol=${encodeURIComponent(sym)}&token=${token}`;
            const profile = await fetchJSON<Profile2Response>(url, 3600);
            return { sym, profile };
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (!msg.includes('429')) {
              console.warn('Profile2 fallback for', sym, msg);
            }
            const fb = POPULAR_STOCK_FALLBACK[sym.toUpperCase()];
            return {
              sym,
              profile: fb
                ? ({ name: fb.name, ticker: sym, exchange: fb.exchange } as Profile2Response)
                : null,
            };
          }
        })
      );

      results = profiles
        .map(({ sym, profile }) => {
          const symbol = sym.toUpperCase();
          const name: string | undefined = profile?.name || profile?.ticker || undefined;
          const exchange: string | undefined = profile?.exchange || undefined;
          if (!name) return undefined;
          const r: InternalSearchResult = {
            symbol,
            description: name,
            displaySymbol: symbol,
            type: 'Common Stock',
            __exchange: exchange,
          };
          return r;
        })
        .filter((x): x is InternalSearchResult => Boolean(x));
    } else {
      const url = `${FINNHUB_BASE_URL}/search?q=${encodeURIComponent(trimmed)}&token=${token}`;
      const data = await fetchJSON<FinnhubSearchResponse>(url, 1800);
      results = Array.isArray(data?.result) ? data.result : [];
    }

    const mapped: StockWithWatchlistStatus[] = results
      .map((r) => {
        const upper = (r.symbol || '').toUpperCase();
        const name = r.description || upper;
        const exchangeFromDisplay = (r.displaySymbol as string | undefined) || undefined;
        const exchangeFromProfile = r.__exchange;
        const exchange = exchangeFromDisplay || exchangeFromProfile || 'US';
        const type = r.type || 'Stock';
        const item: StockWithWatchlistStatus = {
          symbol: upper,
          name,
          exchange,
          type,
          isInWatchlist: false,
        };
        return item;
      })
      .slice(0, 15);

    return mapped;
  } catch (err) {
    console.error('Error in stock search:', err);
    return [];
  }
});

export async function getStockDetails(symbol: string) {
  const cleanSymbol = symbol.trim().toUpperCase();
  const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
  if (!token) {
    return {
      symbol: cleanSymbol,
      company: cleanSymbol,
      currentPrice: undefined,
      changePercent: undefined,
      marketCap: undefined,
      peRatio: undefined,
    };
  }

  try {
    const [quote, profile, financials] = await Promise.all([
      fetchJSON<QuoteData>(`${FINNHUB_BASE_URL}/quote?symbol=${encodeURIComponent(cleanSymbol)}&token=${token}`, 60).catch(() => null),
      fetchJSON<ProfileData>(`${FINNHUB_BASE_URL}/stock/profile2?symbol=${encodeURIComponent(cleanSymbol)}&token=${token}`, 3600).catch(() => null),
      fetchJSON<FinancialsData>(`${FINNHUB_BASE_URL}/stock/metric?symbol=${encodeURIComponent(cleanSymbol)}&metric=all&token=${token}`, 3600).catch(() => null),
    ]);

    const peValue =
      financials?.metric?.peBasicExclExtraTTM ??
      financials?.metric?.peTTM ??
      financials?.metric?.peNormalizedAnnual;

    return {
      symbol: cleanSymbol,
      company: profile?.name || cleanSymbol,
      currentPrice: typeof quote?.c === 'number' && quote.c > 0 ? quote.c : undefined,
      changePercent: typeof quote?.dp === 'number' ? quote.dp : undefined,
      // Finnhub marketCapitalization is in millions
      marketCap: typeof profile?.marketCapitalization === 'number' && profile.marketCapitalization > 0
        ? profile.marketCapitalization * 1e6
        : undefined,
      peRatio: typeof peValue === 'number' && Number.isFinite(peValue) ? peValue.toFixed(2) : undefined,
    };
  } catch (err) {
    console.error('getStockDetails error:', err);
    return {
      symbol: cleanSymbol,
      company: cleanSymbol,
      currentPrice: undefined,
      changePercent: undefined,
      marketCap: undefined,
      peRatio: undefined,
    };
  }
}

export async function getTechnicalSummary(symbol: string) {
  const cleanSymbol = symbol.trim().toUpperCase();
  const token = process.env.FINNHUB_API_KEY ?? NEXT_PUBLIC_FINNHUB_API_KEY;
  if (!token) return null;

  try {
    const [quote, recommendations, financials] = await Promise.all([
      fetchJSON<{ c?: number; d?: number; dp?: number; h?: number; l?: number; o?: number; pc?: number }>(
        `${FINNHUB_BASE_URL}/quote?symbol=${encodeURIComponent(cleanSymbol)}&token=${token}`,
        60
      ).catch(() => null),
      fetchJSON<Array<{ period: string; strongBuy: number; buy: number; hold: number; sell: number; strongSell: number }>>(
        `${FINNHUB_BASE_URL}/stock/recommendation?symbol=${encodeURIComponent(cleanSymbol)}&token=${token}`,
        3600
      ).catch(() => []),
      fetchJSON<{ metric?: Record<string, number> }>(
        `${FINNHUB_BASE_URL}/stock/metric?symbol=${encodeURIComponent(cleanSymbol)}&metric=all&token=${token}`,
        3600
      ).catch(() => null),
    ]);

    const latestRec = Array.isArray(recommendations) && recommendations.length > 0 ? recommendations[0] : null;
    const m = financials?.metric ?? {};

    return {
      symbol: cleanSymbol,
      currentPrice: typeof quote?.c === 'number' && quote.c > 0 ? quote.c : undefined,
      changePercent: typeof quote?.dp === 'number' ? quote.dp : undefined,
      dayLow: typeof quote?.l === 'number' && quote.l > 0 ? quote.l : undefined,
      dayHigh: typeof quote?.h === 'number' && quote.h > 0 ? quote.h : undefined,
      prevClose: typeof quote?.pc === 'number' && quote.pc > 0 ? quote.pc : undefined,
      week52High: typeof m['52WeekHigh'] === 'number' ? m['52WeekHigh'] : undefined,
      week52Low: typeof m['52WeekLow'] === 'number' ? m['52WeekLow'] : undefined,
      beta: typeof m.beta === 'number' ? m.beta : undefined,
      avgVol10D: typeof m['10DayAverageTradingVolume'] === 'number' ? m['10DayAverageTradingVolume'] : undefined,
      return5D: typeof m['5DayPriceReturnDaily'] === 'number' ? m['5DayPriceReturnDaily'] : undefined,
      return13W: typeof m['13WeekPriceReturnDaily'] === 'number' ? m['13WeekPriceReturnDaily'] : undefined,
      return52W: typeof m['52WeekPriceReturnDaily'] === 'number' ? m['52WeekPriceReturnDaily'] : undefined,
      returnYTD: typeof m['yearToDatePriceReturnDaily'] === 'number' ? m['yearToDatePriceReturnDaily'] : undefined,
      recommendation: latestRec,
    };
  } catch (err) {
    console.error('getTechnicalSummary error:', err);
    return null;
  }
}

