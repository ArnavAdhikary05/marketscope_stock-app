import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateModelDetailed,
  fitAndForecastARIMAWithCI,
  getDifferencingOrder,
  getRollingMean,
  inverseScale,
  standardScale,
  stationaryCheck,
  type HistoricalOHLC,
} from '../lib/prediction/arima.ts';

function generateSyntheticSeries(length = 180): HistoricalOHLC[] {
  const bars: HistoricalOHLC[] = [];
  let price = 150;
  const start = new Date('2025-01-01T00:00:00Z');
  for (let i = 0; i < length; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const wave = Math.sin(i * 0.15) * 2.5 + 0.12;
    price = Math.max(10, price + wave);
    bars.push({
      date: d.toISOString().split('T')[0],
      open: price - 0.5,
      high: price + 1.2,
      low: price - 1.2,
      close: price,
    });
  }
  return bars;
}

test('getRollingMean computes 7-day moving average with expected length', () => {
  const bars = generateSyntheticSeries(30);
  const rolling = getRollingMean(bars, 7);
  assert.equal(rolling.length, 24);
  assert.equal(rolling[0].date, bars[6].date);
  assert.ok(Number.isFinite(rolling[0].close));
});

test('standardScale and inverseScale are exact inverses', () => {
  const values = [100, 105, 110, 120, 115];
  const { scaled, mean, std } = standardScale(values);
  const recovered = inverseScale(scaled, mean, std);
  for (let i = 0; i < values.length; i++) {
    assert.ok(Math.abs(recovered[i] - values[i]) < 1e-9);
  }
});

test('stationaryCheck and getDifferencingOrder identify differencing order d >= 0', () => {
  const bars = generateSyntheticSeries(180);
  const rolling = getRollingMean(bars, 7).map((r) => r.close);
  const p = stationaryCheck(rolling);
  assert.ok(p >= 0 && p <= 1);
  const { d, pValue } = getDifferencingOrder(rolling);
  assert.ok(d >= 0 && d <= 3);
  assert.ok(pValue >= 0 && pValue <= 1);
});

test('fitAndForecastARIMAWithCI produces 30 finite forecasts with valid 95% bounds', () => {
  const bars = generateSyntheticSeries(180);
  const rolling = getRollingMean(bars, 7).map((r) => r.close);
  const { d } = getDifferencingOrder(rolling);
  const { scaled, mean, std } = standardScale(rolling);

  const { predictions, lower95, upper95 } = fitAndForecastARIMAWithCI(scaled, d, 30);
  assert.equal(predictions.length, 30);
  assert.equal(lower95.length, 30);
  assert.equal(upper95.length, 30);

  const prices = inverseScale(predictions, mean, std);
  const lows = inverseScale(lower95, mean, std);
  const highs = inverseScale(upper95, mean, std);

  for (let i = 0; i < 30; i++) {
    assert.ok(Number.isFinite(prices[i]), `Forecast step ${i} should be finite`);
    assert.ok(lows[i] <= prices[i], `Lower bound should be <= forecast at step ${i}`);
    assert.ok(highs[i] >= prices[i], `Upper bound should be >= forecast at step ${i}`);
  }
});

test('evaluateModelDetailed computes valid RMSE, MAE, MAPE, and directional accuracy', () => {
  const bars = generateSyntheticSeries(180);
  const rolling = getRollingMean(bars, 7).map((r) => r.close);
  const { d } = getDifferencingOrder(rolling);
  const { scaled, mean, std } = standardScale(rolling);

  const metrics = evaluateModelDetailed(scaled, d, mean, std);
  assert.ok(metrics.scaledRmse >= 0);
  assert.ok(metrics.priceRmse >= 0);
  assert.ok(metrics.mae >= 0);
  assert.ok(metrics.mape >= 0);
  assert.ok(metrics.directionalAccuracy >= 0 && metrics.directionalAccuracy <= 100);
});
