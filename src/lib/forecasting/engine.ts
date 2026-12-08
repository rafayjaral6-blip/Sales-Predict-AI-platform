export type ForecastTarget = 'revenue' | 'quantity' | 'orders';
export type ForecastHorizon = 7 | 30 | 60 | 90;

export interface TimeSeriesPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

export interface ForecastOutputPoint {
  date: string;
  predictedValue: number;
  lowerBound: number;
  upperBound: number;
}

export interface ModelEvaluationMetrics {
  mae: number;
  rmse: number;
  mape: number | null;
  r2Score: number | null;
  trainSize: number;
  testSize: number;
  notes: string;
}

export interface ForecastPipelineResult {
  modelName: string;
  algorithm: 'holt_winters' | 'ridge_ar' | 'linear_trend' | 'prophet';
  targetMetric: ForecastTarget;
  horizonDays: ForecastHorizon;
  historicalSeries: TimeSeriesPoint[];
  predictions: ForecastOutputPoint[];
  metrics: ModelEvaluationMetrics;
  trendDirection: 'upward' | 'downward' | 'stable';
  seasonalityStrength: number;
  generatedAt: string;
  disclaimer: string;
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Step 2: Clean & fill continuous daily calendar gaps so time-series models
 * see uniform daily spacing.
 */
export function buildContinuousDailySeries(points: TimeSeriesPoint[]): TimeSeriesPoint[] {
  if (points.length === 0) return [];
  const agg = new Map<string, number>();
  for (const p of points) {
    agg.set(p.date, (agg.get(p.date) ?? 0) + p.value);
  }
  const sortedDates = Array.from(agg.keys()).sort();
  const start = sortedDates[0];
  const end = sortedDates[sortedDates.length - 1];

  const series: TimeSeriesPoint[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 2000) {
    series.push({
      date: cursor,
      value: Number((agg.get(cursor) ?? 0).toFixed(2)),
    });
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return series;
}

function computeMetrics(actual: number[], predicted: number[], trainSize: number): ModelEvaluationMetrics {
  const n = actual.length;
  if (n === 0) {
    return {
      mae: 0,
      rmse: 0,
      mape: null,
      r2Score: null,
      trainSize,
      testSize: 0,
      notes: 'Insufficient holdout observations for validation split.',
    };
  }

  let absErrSum = 0;
  let sqErrSum = 0;
  let apeSum = 0;
  let apeCount = 0;

  for (let i = 0; i < n; i++) {
    const err = actual[i] - predicted[i];
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    if (actual[i] > 0.0001) {
      apeSum += Math.abs(err / actual[i]);
      apeCount += 1;
    }
  }

  const mae = Number((absErrSum / n).toFixed(4));
  const rmse = Number(Math.sqrt(sqErrSum / n).toFixed(4));
  const mape = apeCount > 0 ? Number(((apeSum / apeCount) * 100).toFixed(2)) : null;

  const meanActual = actual.reduce((a, b) => a + b, 0) / n;
  const ssTot = actual.reduce((sum, y) => sum + (y - meanActual) ** 2, 0);
  const r2Score =
    ssTot > 1e-6 ? Number(Math.max(-5, Math.min(1, 1 - sqErrSum / ssTot)).toFixed(4)) : null;

  return {
    mae,
    rmse,
    mape,
    r2Score,
    trainSize,
    testSize: n,
    notes:
      mape === null
        ? 'MAPE omitted because holdout period contains zero-value days.'
        : `Evaluated on ${n}-day chronological holdout split.`,
  };
}

/**
 * Gauss-Jordan solver for small linear system A * x = b
 */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) {
        pivotRow = r;
      }
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) {
      M[col][col] = 1e-6;
    }
    const div = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Model 1: Ridge-Regularized Autoregressive + Trend + Weekly Fourier ML Model
 */
function runRidgeAR(
  values: number[],
  horizon: number,
  lambda = 2.5,
): { forecast: number[]; residualStd: number } {
  const n = values.length;
  const lagMax = Math.min(7, Math.max(1, Math.floor(n / 3)));

  const buildFeatures = (t: number, history: number[]): number[] => {
    const tNorm = t / Math.max(1, n);
    const lag1 = history[t - 1] ?? history[history.length - 1] ?? 0;
    const lag7 = t >= 7 ? history[t - 7] : lag1;
    const rolling7 =
      history.slice(Math.max(0, t - lagMax), t).reduce((a, b) => a + b, 0) /
      Math.max(1, Math.min(t, lagMax));
    const angle = (2 * Math.PI * (t % 7)) / 7;
    return [
      1,
      tNorm,
      lag1,
      lag7,
      rolling7,
      Math.sin(angle),
      Math.cos(angle),
      Math.sin(2 * angle),
      Math.cos(2 * angle),
    ];
  };

  const X: number[][] = [];
  const y: number[] = [];
  const startIdx = Math.min(7, Math.max(1, Math.floor(n / 4)));

  for (let t = startIdx; t < n; t++) {
    X.push(buildFeatures(t, values));
    y.push(values[t]);
  }

  if (X.length < 3) {
    const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, n);
    return {
      forecast: Array.from({ length: horizon }, () => Math.max(0, mean)),
      residualStd: Math.max(1, mean * 0.15),
    };
  }

  const p = X[0].length;
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);

  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < p; j++) {
      Xty[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += X[i][j] * X[i][k];
      }
    }
  }

  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }

  const weights = solveLinearSystem(XtX, Xty);

  // In-sample residuals for empirical uncertainty intervals
  const residuals: number[] = [];
  for (let i = 0; i < X.length; i++) {
    const pred = X[i].reduce((sum, xij, j) => sum + xij * weights[j], 0);
    residuals.push(y[i] - pred);
  }
  const residualStd = Math.sqrt(
    residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, residuals.length - 1),
  );

  // Recursive multi-step forecast
  const extended = [...values];
  const forecast: number[] = [];
  for (let h = 0; h < horizon; h++) {
    const t = n + h;
    const feats = buildFeatures(t, extended);
    const rawPred = feats.reduce((sum, xj, j) => sum + xj * weights[j], 0);
    // Guard against runaway extrapolation by softly bounding to observed scale
    const maxObserved = Math.max(...values, 1);
    const bounded = Math.max(0, Math.min(maxObserved * 3.5, rawPred));
    extended.push(bounded);
    forecast.push(Number(bounded.toFixed(2)));
  }

  return { forecast, residualStd };
}

/**
 * Model 2: Additive Holt-Winters Seasonal Exponential Smoothing (period = 7 days)
 */
function runHoltWinters(
  values: number[],
  horizon: number,
  alpha = 0.3,
  beta = 0.08,
  gamma = 0.2,
): { forecast: number[]; residualStd: number } {
  const m = 7;
  const n = values.length;
  if (n < m * 2) {
    return runLinearTrend(values, horizon);
  }

  // Initialize level, trend, and 7-day seasonal components
  const firstSeasonMean = values.slice(0, m).reduce((a, b) => a + b, 0) / m;
  const secondSeasonMean = values.slice(m, m * 2).reduce((a, b) => a + b, 0) / m;

  let level = firstSeasonMean;
  let trend = (secondSeasonMean - firstSeasonMean) / m;
  const seasonal = values.slice(0, m).map((v) => v - firstSeasonMean);

  const fitted: number[] = [];
  const residuals: number[] = [];

  for (let t = 0; t < n; t++) {
    const sIdx = t % m;
    const prevSeasonal = seasonal[sIdx];
    const pred = level + trend + prevSeasonal;
    fitted.push(pred);
    residuals.push(values[t] - pred);

    const newLevel = alpha * (values[t] - prevSeasonal) + (1 - alpha) * (level + trend);
    const newTrend = beta * (newLevel - level) + (1 - beta) * trend;
    const newSeasonal = gamma * (values[t] - newLevel) + (1 - gamma) * prevSeasonal;

    level = newLevel;
    trend = newTrend;
    seasonal[sIdx] = newSeasonal;
  }

  const residualStd = Math.sqrt(
    residuals.slice(m).reduce((s, r) => s + r * r, 0) / Math.max(1, n - m - 1),
  );

  // Damped trend forecast to keep 60-90 day projections realistic
  const phi = 0.96;
  const forecast: number[] = [];
  let dampedSum = 0;
  for (let h = 1; h <= horizon; h++) {
    dampedSum += Math.pow(phi, h);
    const sIdx = (n + h - 1) % m;
    const pred = Math.max(0, level + dampedSum * trend + seasonal[sIdx]);
    forecast.push(Number(pred.toFixed(2)));
  }

  return { forecast, residualStd };
}

/**
 * Model 3: Ordinary Least Squares Linear Trend + Day-of-Week Baseline
 */
function runLinearTrend(
  values: number[],
  horizon: number,
): { forecast: number[]; residualStd: number } {
  const n = values.length;
  if (n === 0) {
    return { forecast: Array(horizon).fill(0), residualStd: 0 };
  }
  if (n === 1) {
    const v = Math.max(0, values[0]);
    return { forecast: Array(horizon).fill(v), residualStd: v * 0.2 };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  const residuals = values.map((v, i) => v - (intercept + slope * i));
  const residualStd = Math.sqrt(
    residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 1),
  );

  const forecast: number[] = [];
  for (let h = 0; h < horizon; h++) {
    const pred = Math.max(0, intercept + slope * (n + h));
    forecast.push(Number(pred.toFixed(2)));
  }

  return { forecast, residualStd };
}

function detectTrendAndSeasonality(values: number[]): {
  trendDirection: 'upward' | 'downward' | 'stable';
  seasonalityStrength: number;
} {
  if (values.length < 4) {
    return { trendDirection: 'stable', seasonalityStrength: 0 };
  }
  const half = Math.floor(values.length / 2);
  const firstAvg = values.slice(0, half).reduce((a, b) => a + b, 0) / Math.max(1, half);
  const secondAvg =
    values.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, values.length - half);

  const pctDiff = firstAvg > 0 ? (secondAvg - firstAvg) / firstAvg : 0;
  const trendDirection =
    pctDiff > 0.05 ? 'upward' : pctDiff < -0.05 ? 'downward' : 'stable';

  // Weekly seasonality strength via day-of-week variance ratio
  const dowMeans = Array(7).fill(0);
  const dowCounts = Array(7).fill(0);
  values.forEach((v, idx) => {
    const d = idx % 7;
    dowMeans[d] += v;
    dowCounts[d] += 1;
  });
  const globalMean = values.reduce((a, b) => a + b, 0) / values.length;
  const totalVar = values.reduce((s, v) => s + (v - globalMean) ** 2, 0) / values.length;
  let betweenVar = 0;
  for (let d = 0; d < 7; d++) {
    if (dowCounts[d] > 0) {
      const m = dowMeans[d] / dowCounts[d];
      betweenVar += (dowCounts[d] / values.length) * (m - globalMean) ** 2;
    }
  }
  const seasonalityStrength =
    totalVar > 1e-6 ? Number(Math.min(1, betweenVar / totalVar).toFixed(2)) : 0;

  return { trendDirection, seasonalityStrength };
}

export async function runForecastPipeline(params: {
  rawPoints: TimeSeriesPoint[];
  targetMetric: ForecastTarget;
  horizonDays: ForecastHorizon;
}): Promise<ForecastPipelineResult> {
  const { rawPoints, targetMetric, horizonDays } = params;
  const series = buildContinuousDailySeries(rawPoints);

  if (series.length < 3) {
    throw new Error(
      'At least 3 days of historical sales records are required to train a forecasting model.',
    );
  }

  // Optional external Python ML / Prophet worker delegation when configured
  if (process.env.ML_WORKER_URL) {
    try {
      const resp = await fetch(`${process.env.ML_WORKER_URL.replace(/\/$/, '')}/forecast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          series,
          horizon_days: horizonDays,
          target_metric: targetMetric,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (resp.ok) {
        const external = (await resp.json()) as ForecastPipelineResult;
        if (external?.predictions?.length) {
          return external;
        }
      }
    } catch (err) {
      console.warn('[ML Worker Fallback] External Python worker unavailable, using built-in engine:', err);
    }
  }

  const values = series.map((s) => s.value);
  const n = values.length;
  const testSize = Math.min(21, Math.max(2, Math.floor(n * 0.2)));
  const trainSize = n - testSize;
  const trainValues = values.slice(0, trainSize);
  const testValues = values.slice(trainSize);

  // Evaluate candidate models on chronological holdout window
  const candidates: Array<{
    algorithm: 'holt_winters' | 'ridge_ar' | 'linear_trend';
    name: string;
    runner: (vals: number[], h: number) => { forecast: number[]; residualStd: number };
  }> = [
    {
      algorithm: 'linear_trend',
      name: 'Linear Trend Baseline',
      runner: (v, h) => runLinearTrend(v, h),
    },
  ];

  if (trainValues.length >= 10) {
    candidates.push({
      algorithm: 'ridge_ar',
      name: 'Ridge Autoregressive + Fourier ML',
      runner: (v, h) => runRidgeAR(v, h),
    });
  }

  if (trainValues.length >= 14) {
    candidates.push({
      algorithm: 'holt_winters',
      name: 'Holt-Winters Seasonal Smoothing',
      runner: (v, h) => runHoltWinters(v, h),
    });
  }

  let bestCandidate = candidates[0];
  let bestMetrics = computeMetrics(
    testValues,
    bestCandidate.runner(trainValues, testSize).forecast,
    trainSize,
  );

  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i];
    const evalOut = candidate.runner(trainValues, testSize);
    const metrics = computeMetrics(testValues, evalOut.forecast, trainSize);
    if (metrics.rmse < bestMetrics.rmse) {
      bestCandidate = candidate;
      bestMetrics = metrics;
    }
  }

  // Step 7: Refit winning model on full historical dataset
  const finalModel = bestCandidate.runner(values, horizonDays);
  const lastDate = series[series.length - 1].date;
  const baseStd = Math.max(finalModel.residualStd, bestMetrics.rmse * 0.85, 0.5);

  const predictions: ForecastOutputPoint[] = finalModel.forecast.map((pred, idx) => {
    const h = idx + 1;
    // 95% empirical prediction interval widening over forecast horizon
    const margin = 1.96 * baseStd * Math.sqrt(1 + 0.05 * h);
    return {
      date: addDays(lastDate, h),
      predictedValue: Number(pred.toFixed(2)),
      lowerBound: Number(Math.max(0, pred - margin).toFixed(2)),
      upperBound: Number((pred + margin).toFixed(2)),
    };
  });

  const { trendDirection, seasonalityStrength } = detectTrendAndSeasonality(values);

  return {
    modelName: bestCandidate.name,
    algorithm: bestCandidate.algorithm,
    targetMetric,
    horizonDays,
    historicalSeries: series,
    predictions,
    metrics: bestMetrics,
    trendDirection,
    seasonalityStrength,
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Forecasts are statistical estimates derived from historical sales patterns and carry uncertainty. They are not guaranteed outcomes.',
  };
}
