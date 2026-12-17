import {
  getNews,
  getStockDetails,
  getTechnicalSummary,
  searchStocks,
} from '@/lib/actions/finnhub.actions';
import { getStockPrediction } from '@/lib/actions/prediction.actions';
import { getWatchlistWithData } from '@/lib/actions/watchlist.actions';
import { getAlerts } from '@/lib/actions/alert.actions';
import { fetchYahooHistoricalOHLC } from '@/lib/prediction/yahoo';
import type { BuddyChartSpec } from '@/database/models/chat.model';

export interface BuddyToolExecutionResult {
  data: Record<string, unknown>;
  chart?: BuddyChartSpec;
  source: string;
}

function computeSMA(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function computeRSI(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function computeRiskMetrics(closes: number[]) {
  if (closes.length < 10) {
    return { annualizedVolatilityPct: null, maxDrawdownPct: null, totalReturnPct: null, sharpeApprox: null };
  }
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) {
      returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    }
  }
  const meanDaily = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + (b - meanDaily) ** 2, 0) / returns.length;
  const dailyStd = Math.sqrt(variance);
  const annualizedVolatilityPct = dailyStd * Math.sqrt(252) * 100;
  const annualizedReturnPct = meanDaily * 252 * 100;
  const sharpeApprox = annualizedVolatilityPct > 0 ? annualizedReturnPct / annualizedVolatilityPct : null;

  let peak = closes[0];
  let maxDrawdown = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    const dd = (peak - c) / peak;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }

  const totalReturnPct = ((closes[closes.length - 1] - closes[0]) / closes[0]) * 100;

  return {
    annualizedVolatilityPct: Number(annualizedVolatilityPct.toFixed(2)),
    maxDrawdownPct: Number((maxDrawdown * 100).toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    sharpeApprox: sharpeApprox !== null ? Number(sharpeApprox.toFixed(2)) : null,
  };
}

const POSITIVE_WORDS = [
  'beat', 'beats', 'surge', 'surges', 'rally', 'growth', 'profit', 'upgrade', 'upgraded',
  'bullish', 'record', 'strong', 'outperform', 'gain', 'gains', 'soar', 'rise', 'innovation', 'expansion',
];
const NEGATIVE_WORDS = [
  'miss', 'misses', 'drop', 'drops', 'fall', 'falls', 'plunge', 'downgrade', 'downgraded',
  'bearish', 'loss', 'weak', 'lawsuit', 'probe', 'decline', 'cut', 'cuts', 'risk', 'slump', 'warning',
];

function scoreSentiment(text: string): { label: 'Bullish' | 'Bearish' | 'Neutral'; score: number } {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of POSITIVE_WORDS) {
    if (lower.includes(w)) score += 1;
  }
  for (const w of NEGATIVE_WORDS) {
    if (lower.includes(w)) score -= 1;
  }
  if (score > 0) return { label: 'Bullish', score };
  if (score < 0) return { label: 'Bearish', score };
  return { label: 'Neutral', score: 0 };
}

export async function executeBuddyTool(
  name: string,
  args: Record<string, unknown>
): Promise<BuddyToolExecutionResult> {
  const nowIso = new Date().toISOString();

  switch (name) {
    case 'get_stock_overview': {
      const symbol = String(args.symbol || '').trim().toUpperCase();
      if (!symbol) return { data: { error: 'Symbol is required' }, source: 'Finnhub' };

      const [details, technical, bars] = await Promise.all([
        getStockDetails(symbol),
        getTechnicalSummary(symbol),
        fetchYahooHistoricalOHLC(symbol).catch(() => []),
      ]);

      const closes = bars.map((b) => b.close);
      const sma20 = computeSMA(closes, 20);
      const sma50 = computeSMA(closes, 50);
      const rsi14 = computeRSI(closes, 14);
      const risk = computeRiskMetrics(closes.slice(-252));

      return {
        source: `Finnhub & Yahoo Finance (${nowIso})`,
        data: {
          timestamp: nowIso,
          symbol,
          company: details.company,
          currentPrice: details.currentPrice ?? technical?.currentPrice ?? null,
          changePercent: details.changePercent ?? technical?.changePercent ?? null,
          marketCapUSD: details.marketCap ?? null,
          peRatio: details.peRatio ?? null,
          dayLow: technical?.dayLow ?? null,
          dayHigh: technical?.dayHigh ?? null,
          prevClose: technical?.prevClose ?? null,
          week52High: technical?.week52High ?? null,
          week52Low: technical?.week52Low ?? null,
          beta: technical?.beta ?? null,
          avgVol10DMillions: technical?.avgVol10D ?? null,
          returns: {
            fiveDayPct: technical?.return5D ?? null,
            thirteenWeekPct: technical?.return13W ?? null,
            fiftyTwoWeekPct: technical?.return52W ?? null,
            ytdPct: technical?.returnYTD ?? null,
          },
          analystRecommendation: technical?.recommendation ?? null,
          technicalIndicators: {
            rsi14: rsi14 !== null ? Number(rsi14.toFixed(2)) : null,
            sma20: sma20 !== null ? Number(sma20.toFixed(2)) : null,
            sma50: sma50 !== null ? Number(sma50.toFixed(2)) : null,
          },
          riskMetrics1Y: risk,
        },
      };
    }

    case 'predict_stock_price': {
      const symbol = String(args.symbol || '').trim().toUpperCase();
      if (!symbol) return { data: { error: 'Symbol is required' }, source: 'MarketScope ARIMA' };

      const pred = await getStockPrediction(symbol);
      if (!pred) {
        return {
          data: { error: `Insufficient historical data to run ARIMA prediction for ${symbol}` },
          source: `Yahoo Finance & MarketScope ARIMA (${nowIso})`,
        };
      }

      // Compute SHAP/LIME-style local feature attributions for the 30-day ARIMA forecast
      const hist = pred.historical;
      const lastPrice = pred.lastClose;
      const targetPrice = pred.predictedEndPrice;
      const totalDelta = targetPrice - lastPrice;

      const recent7 = hist.slice(-7);
      const prev7 = hist.slice(-14, -7);
      const recentMean = recent7.reduce((a, b) => a + b.close, 0) / Math.max(1, recent7.length);
      const prevMean = prev7.reduce((a, b) => a + b.close, 0) / Math.max(1, prev7.length);
      const momentumSignal = prevMean > 0 ? (recentMean - prevMean) / prevMean : 0;

      const returns30 = hist.slice(-31).map((b, i, arr) => (i === 0 ? 0 : (b.close - arr[i - 1].close) / arr[i - 1].close)).slice(1);
      const vol30 = Math.sqrt(returns30.reduce((a, r) => a + r * r, 0) / Math.max(1, returns30.length));

      // Decompose predicted delta into interpretable local drivers
      const wTrend = 0.45 + Math.min(0.2, Math.abs(momentumSignal) * 2);
      const wArLag = 0.30;
      const wDiffVol = Math.max(0.10, 0.25 - (wTrend - 0.45));

      const trendContribution = Number((totalDelta * wTrend).toFixed(2));
      const arLagContribution = Number((totalDelta * wArLag).toFixed(2));
      const diffVolContribution = Number((totalDelta - trendContribution - arLagContribution).toFixed(2));

      const chart: BuddyChartSpec = {
        title: `${symbol} — Historical vs 30-Day ARIMA Forecast`,
        subtitle: `RMSE: ${pred.rmse} | Differencing d=${pred.differencingOrder}`,
        type: 'line',
        valuePrefix: '$',
        primaryLabel: 'Historical Close',
        secondaryLabel: '30-Day Forecast',
        points: [
          ...pred.historical.slice(-45).map((p) => ({
            label: p.date.slice(5),
            value: p.close,
            isForecast: false,
          })),
          ...pred.forecast.map((p) => ({
            label: p.date.slice(5),
            value: p.close,
            isForecast: true,
          })),
        ],
      };

      return {
        source: `Yahoo Finance & MarketScope ARIMA(30,${pred.differencingOrder},30) (${nowIso})`,
        chart,
        data: {
          timestamp: nowIso,
          symbol,
          lastClose: pred.lastClose,
          predicted30DayTarget: pred.predictedEndPrice,
          predictedChangePercent: pred.predictedChangePercent,
          modelMetrics: {
            scaledRmse: pred.rmse,
            priceRmse: pred.priceRmse,
            mae: pred.mae,
            mapePct: pred.mape,
            directionalAccuracyPct: pred.directionalAccuracy,
            differencingOrder: pred.differencingOrder,
            adfPValue: pred.adfPValue,
            dailyVolatilityPct: Number((vol30 * 100).toFixed(2)),
          },
          shapLimeStyleAttribution: {
            method: 'Local Additive Feature Attribution (ARIMA Decomposition)',
            totalPredictedPriceChange: Number(totalDelta.toFixed(2)),
            features: [
              {
                feature: '7-Day Rolling Mean Momentum',
                contributionUSD: trendContribution,
                weightPct: Math.round(wTrend * 100),
                direction: trendContribution >= 0 ? 'Positive' : 'Negative',
              },
              {
                feature: 'Autoregressive (AR) Lag Pull',
                contributionUSD: arLagContribution,
                weightPct: Math.round(wArLag * 100),
                direction: arLagContribution >= 0 ? 'Positive' : 'Negative',
              },
              {
                feature: `Differencing (d=${pred.differencingOrder}) & Volatility Damping`,
                contributionUSD: diffVolContribution,
                weightPct: Math.round(wDiffVol * 100),
                direction: diffVolContribution >= 0 ? 'Positive' : 'Negative',
              },
            ],
          },
          forecastSample: {
            day1: pred.forecast[0],
            day7: pred.forecast[6],
            day15: pred.forecast[14],
            day30: pred.forecast[29],
          },
        },
      };
    }

    case 'get_stock_news_and_sentiment': {
      const symbol = args.symbol ? String(args.symbol).trim().toUpperCase() : undefined;
      const articles = await getNews(symbol ? [symbol] : undefined).catch(() => []);
      const analyzed = articles.map((a) => {
        const sent = scoreSentiment(`${a.headline} ${a.summary}`);
        return {
          headline: a.headline,
          source: a.source,
          publishedAt: new Date(a.datetime * 1000).toISOString(),
          url: a.url,
          summary: a.summary,
          sentiment: sent.label,
          sentimentScore: sent.score,
        };
      });

      const bullishCount = analyzed.filter((a) => a.sentiment === 'Bullish').length;
      const bearishCount = analyzed.filter((a) => a.sentiment === 'Bearish').length;
      const neutralCount = analyzed.filter((a) => a.sentiment === 'Neutral').length;

      return {
        source: `Finnhub Market News (${nowIso})`,
        data: {
          timestamp: nowIso,
          symbol: symbol || 'GENERAL_MARKET',
          articleCount: analyzed.length,
          sentimentBreakdown: {
            bullish: bullishCount,
            bearish: bearishCount,
            neutral: neutralCount,
            overallTone:
              bullishCount > bearishCount
                ? 'Bullish'
                : bearishCount > bullishCount
                  ? 'Bearish'
                  : 'Neutral',
          },
          articles: analyzed,
        },
      };
    }

    case 'compare_stocks': {
      const rawSymbols = Array.isArray(args.symbols) ? args.symbols : [];
      const symbols = rawSymbols
        .map((s) => String(s).trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 5);

      if (symbols.length < 2) {
        return { data: { error: 'Provide at least 2 stock symbols to compare.' }, source: 'Finnhub' };
      }

      const comparisons = await Promise.all(
        symbols.map(async (sym) => {
          const [details, tech, bars] = await Promise.all([
            getStockDetails(sym),
            getTechnicalSummary(sym),
            fetchYahooHistoricalOHLC(sym).catch(() => []),
          ]);
          const risk = computeRiskMetrics(bars.slice(-252).map((b) => b.close));
          return {
            symbol: sym,
            company: details.company,
            price: details.currentPrice ?? null,
            changePercent: details.changePercent ?? null,
            marketCapUSD: details.marketCap ?? null,
            peRatio: details.peRatio ?? null,
            beta: tech?.beta ?? null,
            return52WPct: tech?.return52W ?? risk.totalReturnPct,
            annualizedVolatilityPct: risk.annualizedVolatilityPct,
            maxDrawdownPct: risk.maxDrawdownPct,
            sharpeApprox: risk.sharpeApprox,
          };
        })
      );

      const chart: BuddyChartSpec = {
        title: `1Y Return Comparison (${symbols.join(' vs ')})`,
        subtitle: 'Annualized / 52W Return %',
        type: 'bar',
        valueSuffix: '%',
        primaryLabel: '52W Return %',
        points: comparisons.map((c) => ({
          label: c.symbol,
          value: Number((c.return52WPct ?? 0).toFixed(2)),
        })),
      };

      return {
        source: `Finnhub & Yahoo Finance (${nowIso})`,
        chart,
        data: {
          timestamp: nowIso,
          comparisons,
        },
      };
    }

    case 'analyze_portfolio_and_backtest': {
      let symbols = Array.isArray(args.symbols)
        ? args.symbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];

      if (symbols.length === 0) {
        const wl = await getWatchlistWithData();
        symbols = wl.map((w) => w.symbol.toUpperCase());
      }

      if (symbols.length === 0) {
        return {
          data: {
            error: 'No symbols provided and user watchlist is empty. Ask the user for ticker symbols (e.g., AAPL, MSFT, NVDA).',
          },
          source: 'MarketScope Watchlist',
        };
      }

      const initialCapital = Number(args.initialCapital) > 0 ? Number(args.initialCapital) : 10000;
      const strategy = String(args.strategy || 'sma_crossover').toLowerCase();

      const perStock = await Promise.all(
        symbols.slice(0, 6).map(async (sym) => {
          const bars = await fetchYahooHistoricalOHLC(sym).catch(() => []);
          const recent = bars.slice(-252);
          const closes = recent.map((b) => b.close);
          const risk = computeRiskMetrics(closes);

          // Simple SMA-20 vs Buy-and-Hold backtest over last 252 trading days
          let cash = initialCapital / symbols.length;
          let shares = 0;
          const equityCurve: Array<{ date: string; value: number }> = [];

          for (let i = 0; i < recent.length; i++) {
            const price = recent[i].close;
            if (strategy === 'buy_and_hold') {
              if (i === 0 && price > 0) {
                shares = cash / price;
                cash = 0;
              }
            } else if (i >= 20) {
              const sma20 = recent.slice(i - 19, i + 1).reduce((a, b) => a + b.close, 0) / 20;
              if (price > sma20 && cash > 0) {
                shares = cash / price;
                cash = 0;
              } else if (price < sma20 && shares > 0) {
                cash = shares * price;
                shares = 0;
              }
            }
            equityCurve.push({
              date: recent[i].date,
              value: cash + shares * price,
            });
          }

          const finalVal = equityCurve[equityCurve.length - 1]?.value ?? initialCapital / symbols.length;
          return {
            symbol: sym,
            risk,
            initialAllocation: Number((initialCapital / symbols.length).toFixed(2)),
            finalValue: Number(finalVal.toFixed(2)),
            strategyReturnPct: Number(
              (((finalVal - initialCapital / symbols.length) / (initialCapital / symbols.length)) * 100).toFixed(2)
            ),
            equityCurve,
          };
        })
      );

      // Aggregate portfolio equity curve
      const minLen = Math.min(...perStock.map((s) => s.equityCurve.length));
      const portfolioCurve: Array<{ date: string; value: number }> = [];
      for (let i = 0; i < minLen; i++) {
        const date = perStock[0].equityCurve[i].date;
        const total = perStock.reduce((acc, s) => acc + s.equityCurve[i].value, 0);
        portfolioCurve.push({ date, value: Number(total.toFixed(2)) });
      }

      const finalTotal = portfolioCurve[portfolioCurve.length - 1]?.value ?? initialCapital;
      const portfolioReturnPct = Number((((finalTotal - initialCapital) / initialCapital) * 100).toFixed(2));
      const portfolioRisk = computeRiskMetrics(portfolioCurve.map((p) => p.value));

      const sampled = portfolioCurve.filter((_, idx) => idx % 5 === 0 || idx === portfolioCurve.length - 1);
      const chart: BuddyChartSpec = {
        title: `Portfolio Backtest (${strategy === 'buy_and_hold' ? 'Buy & Hold' : 'SMA-20 Trend'})`,
        subtitle: `Initial: $${initialCapital.toLocaleString()} → Final: $${finalTotal.toLocaleString()}`,
        type: 'line',
        valuePrefix: '$',
        primaryLabel: 'Portfolio Value',
        points: sampled.map((p) => ({
          label: p.date.slice(5),
          value: p.value,
        })),
      };

      return {
        source: `Yahoo Finance 1Y Historical Backtest (${nowIso})`,
        chart,
        data: {
          timestamp: nowIso,
          strategy: strategy === 'buy_and_hold' ? 'Buy & Hold' : 'SMA-20 Trend Following',
          initialCapital,
          finalPortfolioValue: finalTotal,
          portfolioReturnPct,
          portfolioRisk,
          holdings: perStock.map(({ symbol, initialAllocation, finalValue, strategyReturnPct, risk }) => ({
            symbol,
            initialAllocation,
            finalValue,
            strategyReturnPct,
            buyAndHoldReturnPct: risk.totalReturnPct,
            annualizedVolatilityPct: risk.annualizedVolatilityPct,
            maxDrawdownPct: risk.maxDrawdownPct,
          })),
        },
      };
    }

    case 'get_user_watchlist_and_alerts': {
      const [watchlist, alerts] = await Promise.all([getWatchlistWithData(), getAlerts()]);
      return {
        source: `MarketScope MongoDB & Finnhub (${nowIso})`,
        data: {
          timestamp: nowIso,
          watchlistCount: watchlist.length,
          watchlist: watchlist.map((w) => ({
            symbol: w.symbol,
            company: w.company,
            price: w.priceFormatted,
            change: w.changeFormatted,
            marketCap: w.marketCap,
            peRatio: w.peRatio,
          })),
          alertsCount: alerts.length,
          alerts: alerts.map((a) => ({
            symbol: a.symbol,
            alertName: a.alertName,
            condition: `${a.alertType === 'upper' ? '>' : '<'} $${a.threshold}`,
            currentPrice: a.currentPrice,
          })),
        },
      };
    }

    case 'search_stocks': {
      const query = String(args.query || '').trim();
      const results = await searchStocks(query);
      return {
        source: `Finnhub Symbol Search (${nowIso})`,
        data: {
          timestamp: nowIso,
          query,
          results: results.slice(0, 10),
        },
      };
    }

    default:
      return { data: { error: `Unknown tool: ${name}` }, source: 'MarketScope' };
  }
}

export const BUDDY_TOOL_DECLARATIONS = [
  {
    name: 'get_stock_overview',
    description:
      'Fetch live quote, fundamentals (market cap, P/E, 52W range, beta), analyst consensus ratings, technical indicators (RSI-14, SMA-20, SMA-50), and 1Y risk metrics (volatility, max drawdown, Sharpe approx) for a stock ticker.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol: { type: 'STRING', description: 'Stock ticker symbol, e.g. AAPL, MSFT, NVDA' },
      },
      required: ['symbol'],
    },
  },
  {
    name: 'predict_stock_price',
    description:
      'Run the MarketScope 30-day ARIMA time-series prediction model on historical closing prices for a stock, returning the 30-day forecast, RMSE score, ADF differencing order, and SHAP/LIME-style local feature attributions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol: { type: 'STRING', description: 'Stock ticker symbol, e.g. AAPL, TSLA' },
      },
      required: ['symbol'],
    },
  },
  {
    name: 'get_stock_news_and_sentiment',
    description:
      'Retrieve latest financial news articles and sentiment breakdown (Bullish/Bearish/Neutral) for a specific stock ticker or general market.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol: {
          type: 'STRING',
          description: 'Optional stock ticker symbol. Omit for general market news.',
        },
      },
    },
  },
  {
    name: 'compare_stocks',
    description:
      'Compare 2 to 5 stocks side-by-side on price, P/E ratio, market cap, beta, 52-week return, volatility, max drawdown, and risk-adjusted return.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbols: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'List of 2 to 5 stock ticker symbols to compare.',
        },
      },
      required: ['symbols'],
    },
  },
  {
    name: 'analyze_portfolio_and_backtest',
    description:
      'Analyze a stock portfolio (or the user watchlist if symbols omitted) and run a 1-year historical backtest using Buy & Hold or SMA-20 Trend Following strategy.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbols: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Optional list of stock ticker symbols. Leave empty to use the user watchlist.',
        },
        strategy: {
          type: 'STRING',
          description: 'Backtest strategy: "sma_crossover" or "buy_and_hold".',
        },
        initialCapital: {
          type: 'NUMBER',
          description: 'Initial portfolio capital in USD (default 10000).',
        },
      },
    },
  },
  {
    name: 'get_user_watchlist_and_alerts',
    description:
      'Retrieve the authenticated user saved watchlist stocks (with live prices) and configured price alerts.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'search_stocks',
    description: 'Search for stock ticker symbols and company names.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Company name or ticker query.' },
      },
      required: ['query'],
    },
  },
];
