'use server';

import {
  evaluateModelDetailed,
  fitAndForecastARIMAWithCI,
  getDifferencingOrder,
  getRollingMean,
  inverseScale,
  standardScale,
} from '@/lib/prediction/arima';
import { fetchYahooHistoricalOHLC } from '@/lib/prediction/yahoo';

export type PredictionChartPoint = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  lower95?: number;
  upper95?: number;
  rollingMean?: number;
  isForecast: boolean;
};

export type StockPredictionResult = {
  symbol: string;
  rmse: number;
  priceRmse: number;
  mae: number;
  mape: number;
  directionalAccuracy: number;
  differencingOrder: number;
  adfPValue: number;
  lastClose: number;
  predictedEndPrice: number;
  predictedChangePercent: number;
  historical: PredictionChartPoint[];
  forecast: PredictionChartPoint[];
};

export async function getStockPrediction(symbol: string): Promise<StockPredictionResult | null> {
  const cleanSymbol = symbol.trim().toUpperCase();

  try {
    const rawOHLC = await fetchYahooHistoricalOHLC(cleanSymbol);
    if (rawOHLC.length < 60) {
      return null;
    }

    // 1. 7-day rolling mean (matches Python's get_rolling_mean)
    const rolling = getRollingMean(rawOHLC, 7);
    const rollingValues = rolling.map((r) => r.close);

    // 2. Stationarity check & differencing order
    const { d, pValue } = getDifferencingOrder(rollingValues);

    // 3. Standard scaling
    const { scaled, mean, std } = standardScale(rollingValues);

    // 4. Evaluate RMSE, MAE, MAPE & Directional Accuracy on last 30 points
    const evalMetrics = evaluateModelDetailed(scaled, d, mean, std);

    // 5. Fit ARIMA on full scaled rolling series and forecast 30 days with 95% CI
    const { predictions: scaledForecast, lower95: scaledLow, upper95: scaledHigh } =
      fitAndForecastARIMAWithCI(scaled, d, 30);
    const forecastPrices = inverseScale(scaledForecast, mean, std);
    const forecastLow = inverseScale(scaledLow, mean, std);
    const forecastHigh = inverseScale(scaledHigh, mean, std);

    // Average recent daily high-low spread ratio for realistic forecast candles/bars
    const recentBars = rawOHLC.slice(-30);
    const avgSpreadRatio =
      recentBars.reduce((acc, b) => acc + (b.high - b.low) / Math.max(b.close, 1), 0) /
      recentBars.length;

    const rollingMap = new Map(rolling.map((r) => [r.date, r.close]));

    // Historical slice (last ~180 trading days for crisp chart readability)
    const historicalSlice = rawOHLC.slice(-180);
    const historical: PredictionChartPoint[] = historicalSlice.map((bar) => ({
      date: bar.date,
      open: Number(bar.open.toFixed(2)),
      high: Number(bar.high.toFixed(2)),
      low: Number(bar.low.toFixed(2)),
      close: Number(bar.close.toFixed(2)),
      rollingMean:
        rollingMap.get(bar.date) !== undefined
          ? Number(rollingMap.get(bar.date)!.toFixed(2))
          : undefined,
      isForecast: false,
    }));

    // 6. Generate 30 future calendar dates starting from today
    const today = new Date();
    let prevClose = rawOHLC[rawOHLC.length - 1].close;
    const forecast: PredictionChartPoint[] = forecastPrices.map((rawPrice, idx) => {
      const forecastDate = new Date(today);
      forecastDate.setDate(today.getDate() + idx);
      const dateStr = forecastDate.toISOString().split('T')[0];

      const close = Math.max(0.01, Number(rawPrice.toFixed(2)));
      const open = Number(prevClose.toFixed(2));
      const halfSpread = close * (avgSpreadRatio * 0.5);
      const high = Number((Math.max(open, close) + halfSpread).toFixed(2));
      const low = Number(Math.max(0.01, Math.min(open, close) - halfSpread).toFixed(2));
      prevClose = close;

      return {
        date: dateStr,
        open,
        high,
        low,
        close,
        lower95: Math.max(0.01, Number((forecastLow[idx] ?? close).toFixed(2))),
        upper95: Math.max(0.01, Number((forecastHigh[idx] ?? close).toFixed(2))),
        rollingMean: close,
        isForecast: true,
      };
    });

    const lastClose = rawOHLC[rawOHLC.length - 1].close;
    const predictedEndPrice = forecast[forecast.length - 1]?.close ?? lastClose;
    const predictedChangePercent = ((predictedEndPrice - lastClose) / lastClose) * 100;

    return {
      symbol: cleanSymbol,
      rmse: evalMetrics.scaledRmse,
      priceRmse: evalMetrics.priceRmse,
      mae: evalMetrics.mae,
      mape: evalMetrics.mape,
      directionalAccuracy: evalMetrics.directionalAccuracy,
      differencingOrder: d,
      adfPValue: pValue,
      lastClose: Number(lastClose.toFixed(2)),
      predictedEndPrice: Number(predictedEndPrice.toFixed(2)),
      predictedChangePercent: Number(predictedChangePercent.toFixed(2)),
      historical,
      forecast,
    };
  } catch (err) {
    console.error('getStockPrediction error:', err);
    return null;
  }
}
