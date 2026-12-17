export type HistoricalOHLC = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type RollingPoint = {
  date: string;
  close: number;
};

/**
 * Computes 7-day rolling mean of closing prices (equivalent to df.rolling(7).mean().dropna()).
 */
export function getRollingMean(data: HistoricalOHLC[], window = 7): RollingPoint[] {
  if (data.length < window) return [];
  const result: RollingPoint[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i].close;
    if (i >= window) {
      sum -= data[i - window].close;
    }
    if (i >= window - 1) {
      result.push({
        date: data[i].date,
        close: sum / window,
      });
    }
  }
  return result;
}

/**
 * Solves linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = row;
      }
    }

    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-12) continue;

    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const diag = M[i][i];
    x[i] = Math.abs(diag) < 1e-12 ? 0 : sum / diag;
  }
  return x;
}

/**
 * Ridge-regularized OLS: solves (X^T X + lambda * I) beta = X^T y.
 */
function fitRidgeOLS(X: number[][], y: number[], lambda = 1e-4): { beta: number[]; residuals: number[] } {
  const rows = X.length;
  const cols = X[0]?.length ?? 0;
  if (rows === 0 || cols === 0) {
    return { beta: [], residuals: [] };
  }

  const XtX: number[][] = Array.from({ length: cols }, () => new Array(cols).fill(0));
  const Xty: number[] = new Array(cols).fill(0);

  for (let i = 0; i < rows; i++) {
    const xi = X[i];
    const yi = y[i];
    for (let j = 0; j < cols; j++) {
      Xty[j] += xi[j] * yi;
      for (let k = j; k < cols; k++) {
        XtX[j][k] += xi[j] * xi[k];
      }
    }
  }

  for (let j = 0; j < cols; j++) {
    XtX[j][j] += lambda;
    for (let k = 0; k < j; k++) {
      XtX[j][k] = XtX[k][j];
    }
  }

  const beta = solveLinearSystem(XtX, Xty);
  const residuals = new Array(rows);
  for (let i = 0; i < rows; i++) {
    let pred = 0;
    for (let j = 0; j < cols; j++) {
      pred += X[i][j] * beta[j];
    }
    residuals[i] = y[i] - pred;
  }

  return { beta, residuals };
}

/**
 * Augmented Dickey-Fuller (ADF) stationarity check (with constant).
 * Returns approximate p-value (MacKinnon critical value interpolation at 5% threshold = -2.86).
 */
export function stationaryCheck(series: number[]): number {
  const n = series.length;
  if (n < 20) return 0;

  const diff = new Array(n - 1);
  for (let i = 1; i < n; i++) {
    diff[i - 1] = series[i] - series[i - 1];
  }

  const maxLag = Math.min(Math.floor(12 * Math.pow(n / 100, 0.25)), Math.floor((n - 5) / 3));
  const lag = Math.max(1, maxLag);

  const X: number[][] = [];
  const y: number[] = [];

  for (let t = lag; t < diff.length; t++) {
    const row = [1, series[t]]; // intercept + y_{t-1}
    for (let l = 1; l <= lag; l++) {
      row.push(diff[t - l]);
    }
    X.push(row);
    y.push(diff[t]);
  }

  if (X.length <= lag + 3) return 0;

  const { beta, residuals } = fitRidgeOLS(X, y, 1e-8);
  const df = X.length - X[0].length;
  if (df <= 0) return 0;

  const sse = residuals.reduce((acc, r) => acc + r * r, 0);
  const sigma2 = sse / df;

  // Compute (X^T X)^-1 diagonal for gamma (index 1)
  const cols = X[0].length;
  const XtX: number[][] = Array.from({ length: cols }, () => new Array(cols).fill(0));
  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < cols; j++) {
      for (let k = 0; k < cols; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }
  const e1 = new Array(cols).fill(0);
  e1[1] = 1;
  const invCol = solveLinearSystem(XtX, e1);
  const seGamma = Math.sqrt(Math.max(1e-12, sigma2 * invCol[1]));
  const tStat = beta[1] / seGamma;

  // Approximate MacKinnon p-value for ADF with constant:
  // 1% ≈ -3.43, 5% ≈ -2.86, 10% ≈ -2.57
  let pValue: number;
  if (tStat <= -3.43) pValue = 0.005;
  else if (tStat <= -2.86) pValue = 0.01 + ((tStat + 3.43) / 0.57) * 0.04;
  else if (tStat <= -2.57) pValue = 0.05 + ((tStat + 2.86) / 0.29) * 0.05;
  else if (tStat <= -1.94) pValue = 0.1 + ((tStat + 2.57) / 0.63) * 0.2;
  else pValue = Math.min(0.99, 0.3 + Math.max(0, tStat + 1.94) * 0.25);

  return Math.round(pValue * 1000) / 1000;
}

/**
 * Determines differencing order d until series is stationary (p <= 0.05).
 */
export function getDifferencingOrder(series: number[]): { d: number; pValue: number } {
  let current = [...series];
  let pValue = stationaryCheck(current);
  let d = 0;

  while (pValue > 0.05 && d < 3 && current.length > 25) {
    d += 1;
    const next: number[] = [];
    for (let i = 1; i < current.length; i++) {
      next.push(current[i] - current[i - 1]);
    }
    current = next;
    pValue = stationaryCheck(current);
  }

  return { d, pValue };
}

/**
 * StandardScaler equivalent: (x - mean) / std
 */
export function standardScale(values: number[]): { scaled: number[]; mean: number; std: number } {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance) || 1;
  return {
    scaled: values.map((v) => (v - mean) / std),
    mean,
    std,
  };
}

export function inverseScale(values: number[], mean: number, std: number): number[] {
  return values.map((v) => v * std + mean);
}

/**
 * Differences a series d times and keeps the tail state needed to integrate back.
 */
function differenceSeries(series: number[], d: number): { diffed: number[]; tails: number[] } {
  let current = [...series];
  const tails: number[] = [];
  for (let step = 0; step < d; step++) {
    tails.push(current[current.length - 1]);
    const next: number[] = [];
    for (let i = 1; i < current.length; i++) {
      next.push(current[i] - current[i - 1]);
    }
    current = next;
  }
  return { diffed: current, tails };
}

function integrateForecast(diffForecast: number[], tails: number[]): number[] {
  let current = [...diffForecast];
  for (let step = tails.length - 1; step >= 0; step--) {
    let running = tails[step];
    const integrated: number[] = [];
    for (let i = 0; i < current.length; i++) {
      running += current[i];
      integrated.push(running);
    }
    current = integrated;
  }
  return current;
}

export interface ArimaEvaluationMetrics {
  scaledRmse: number;
  priceRmse: number;
  mae: number;
  mape: number;
  directionalAccuracy: number;
}

export interface ArimaForecastOutput {
  predictions: number[];
  lower95: number[];
  upper95: number[];
}

/**
 * Fits ARIMA(p, d, q) using Hannan-Rissanen two-stage estimation
 * (adapts order=(30, d, 30) safely to available series length) and forecasts `steps` days ahead
 * with 95% prediction confidence intervals.
 */
export function fitAndForecastARIMAWithCI(
  data: number[],
  d: number,
  steps = 30
): ArimaForecastOutput {
  const { diffed, tails } = differenceSeries(data, d);
  const n = diffed.length;

  if (n < 15) {
    const last = data[data.length - 1] ?? 0;
    const flat = new Array(steps).fill(last);
    return { predictions: flat, lower95: flat, upper95: flat };
  }

  // Adaptive cap matching Python's (30, d, 30) when data permits
  const p = Math.min(30, Math.max(4, Math.floor(n / 6)));
  const q = Math.min(30, Math.max(4, Math.floor(n / 6)));

  // Stage 1: Long AR(L) to estimate innovation residuals
  const L = Math.min(p + 10, Math.max(p + 2, Math.floor(n / 3)));
  const X1: number[][] = [];
  const y1: number[] = [];

  for (let t = L; t < n; t++) {
    const row = [1];
    for (let i = 1; i <= L; i++) {
      row.push(diffed[t - i]);
    }
    X1.push(row);
    y1.push(diffed[t]);
  }

  const { residuals: stage1Resid } = fitRidgeOLS(X1, y1, 0.05);
  const eps = new Array(n).fill(0);
  for (let i = 0; i < stage1Resid.length; i++) {
    eps[L + i] = stage1Resid[i];
  }

  // Stage 2: ARMA(p, q) regression on lagged values + estimated innovations
  const startIdx = Math.max(p, q);
  const X2: number[][] = [];
  const y2: number[] = [];

  for (let t = startIdx; t < n; t++) {
    const row = [1];
    for (let i = 1; i <= p; i++) {
      row.push(diffed[t - i]);
    }
    for (let j = 1; j <= q; j++) {
      row.push(eps[t - j]);
    }
    X2.push(row);
    y2.push(diffed[t]);
  }

  // Stronger ridge penalty keeps high-order ARMA(30,30) forecasts smooth and bounded
  const { beta, residuals: stage2Resid } = fitRidgeOLS(X2, y2, 1.0);
  const intercept = beta[0] ?? 0;
  const arParams = beta.slice(1, 1 + p);
  const maParams = beta.slice(1 + p, 1 + p + q);

  const residDf = Math.max(1, stage2Resid.length - (1 + p + q));
  const residVar = stage2Resid.reduce((acc, r) => acc + r * r, 0) / residDf;
  const residStd = Math.sqrt(Math.max(1e-8, residVar));

  const wHistory = [...diffed];
  const eHistory = [...eps];
  const diffForecast: number[] = [];

  for (let h = 0; h < steps; h++) {
    let nextVal = intercept;
    for (let i = 0; i < p; i++) {
      const idx = wHistory.length - 1 - i;
      if (idx >= 0) nextVal += arParams[i] * wHistory[idx];
    }
    for (let j = 0; j < q; j++) {
      const idx = eHistory.length - 1 - j;
      if (idx >= 0) nextVal += maParams[j] * eHistory[idx];
    }

    if (!Number.isFinite(nextVal)) {
      nextVal = wHistory[wHistory.length - 1] ?? 0;
    }

    wHistory.push(nextVal);
    eHistory.push(0);
    diffForecast.push(nextVal);
  }

  const predictions = integrateForecast(diffForecast, tails);
  const z95 = 1.96;
  const lower95 = predictions.map((val, idx) => val - z95 * residStd * Math.sqrt(idx + 1));
  const upper95 = predictions.map((val, idx) => val + z95 * residStd * Math.sqrt(idx + 1));

  return { predictions, lower95, upper95 };
}

export function fitAndForecastARIMA(data: number[], d: number, steps = 30): number[] {
  return fitAndForecastARIMAWithCI(data, d, steps).predictions;
}

/**
 * Evaluates ARIMA model on last 30 points (train = [:-30], test = [-30:]),
 * returning scaled RMSE, price-space RMSE, MAE, MAPE %, and directional accuracy %.
 */
export function evaluateModelDetailed(
  scaledData: number[],
  d: number,
  mean: number,
  std: number
): ArimaEvaluationMetrics {
  if (scaledData.length <= 60) {
    return { scaledRmse: 0, priceRmse: 0, mae: 0, mape: 0, directionalAccuracy: 0 };
  }

  const train = scaledData.slice(0, -30);
  const test = scaledData.slice(-30);
  const predictions = fitAndForecastARIMA(train, d, 30);

  let scaledMse = 0;
  let priceMse = 0;
  let priceMae = 0;
  let mapeSum = 0;
  let dirHits = 0;

  const prevTrainPrice = train[train.length - 1] * std + mean;
  let prevActual = prevTrainPrice;
  let prevPred = prevTrainPrice;

  for (let i = 0; i < 30; i++) {
    const errScaled = test[i] - predictions[i];
    scaledMse += errScaled * errScaled;

    const actualPrice = test[i] * std + mean;
    const predPrice = predictions[i] * std + mean;
    const absErr = Math.abs(actualPrice - predPrice);

    priceMse += absErr * absErr;
    priceMae += absErr;
    if (actualPrice > 0) {
      mapeSum += (absErr / actualPrice) * 100;
    }

    if ((actualPrice - prevActual) * (predPrice - prevPred) >= 0) {
      dirHits += 1;
    }
    prevActual = actualPrice;
    prevPred = predPrice;
  }

  return {
    scaledRmse: Math.round(Math.sqrt(scaledMse / 30) * 100) / 100,
    priceRmse: Math.round(Math.sqrt(priceMse / 30) * 100) / 100,
    mae: Math.round((priceMae / 30) * 100) / 100,
    mape: Math.round((mapeSum / 30) * 100) / 100,
    directionalAccuracy: Math.round((dirHits / 30) * 100),
  };
}

export function evaluateModel(scaledData: number[], d: number): number {
  return evaluateModelDetailed(scaledData, d, 0, 1).scaledRmse;
}
