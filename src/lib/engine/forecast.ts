import { addDays, clamp, mean, stdDev, weekday } from "./util";

export interface ForecastOptions {
  /** Level smoothing (0–1). */
  alpha?: number;
  /** Trend smoothing (0–1). */
  beta?: number;
  /** Trend damping (0–1); < 1 keeps long horizons from exploding. */
  phi?: number;
  /** Multiplier applied to every forecast day (what-if demand surge). */
  multiplier?: number;
  /** Two-sided prediction-interval coverage, default 0.95 → z = 1.96. */
  intervalZ?: number;
}

export interface ForecastResult {
  /** Point forecast for day 0 (= as-of date) … horizon − 1. */
  daily: number[];
  lower: number[];
  upper: number[];
  /** Mean of the point forecast over the horizon. */
  meanDaily: number;
  /** Std-dev of one-step-ahead errors in units/day (demand volatility). */
  sigma: number;
  /** Fitted trend expressed as % change in daily demand per 30 days. */
  trendPct30d: number;
  /** Weekday multipliers, index 0 = Sunday. Mean is 1. */
  seasonal: number[];
  /** Mean daily consumption over the last 14 observed days. */
  recentMean: number;
}

/**
 * Weekday seasonal indices (multiplicative, mean 1). Shrunk towards 1 when there
 * are fewer than 8 weeks of history so a few noisy weeks cannot dominate.
 */
export function weekdayIndices(history: readonly number[], startDate: string): number[] {
  const overall = mean(history);
  if (history.length < 14 || overall <= 0) return [1, 1, 1, 1, 1, 1, 1];
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const startDow = weekday(startDate);
  history.forEach((y, i) => {
    const w = (startDow + i) % 7;
    sums[w]! += y;
    counts[w]! += 1;
  });
  const shrink = clamp(history.length / 7 / 8, 0, 1);
  const raw = sums.map((s, w) => (counts[w]! > 0 ? s / counts[w]! / overall : 1));
  const shrunk = raw.map((r) => clamp(1 + (r - 1) * shrink, 0.3, 1.7));
  const m = mean(shrunk);
  return shrunk.map((s) => s / m);
}

/**
 * Forecast daily demand with Holt's damped-trend exponential smoothing on the
 * weekday-deseasonalised series, then re-apply weekday seasonality.
 *
 *   level_t = α·x_t + (1 − α)(level_{t−1} + φ·trend_{t−1})
 *   trend_t = β(level_t − level_{t−1}) + (1 − β)·φ·trend_{t−1}
 *   ŷ_{t+h} = (level_t + Σ_{i=1..h} φ^i · trend_t) · s_{weekday(t+h)} · multiplier
 *
 * The 95 % prediction interval widens with the horizon: ŷ ± z·σ·√(1 + (h − 1)α²).
 *
 * @param history Observed daily consumption, oldest first, ending the day before `asOfDate`.
 * @param startDate ISO date of `history[0]`.
 * @param asOfDate ISO date of forecast day 0.
 * @param horizon Number of days to forecast.
 */
export function forecastDemand(
  history: readonly number[],
  startDate: string,
  asOfDate: string,
  horizon: number,
  options: ForecastOptions = {},
): ForecastResult {
  const { alpha = 0.3, beta = 0.08, phi = 0.97, multiplier = 1, intervalZ = 1.96 } = options;
  const seasonal = weekdayIndices(history, startDate);
  const startDow = weekday(startDate);
  const x = history.map((y, i) => y / seasonal[(startDow + i) % 7]!);
  const n = x.length;
  const recentMean = mean(history.slice(-14));

  let level = n > 0 ? mean(x.slice(0, Math.min(7, n))) : 0;
  let trend = n >= 14 ? (mean(x.slice(7, 14)) - mean(x.slice(0, 7))) / 7 : 0;
  const errors: number[] = [];
  for (let t = 0; t < n; t++) {
    const s = seasonal[(startDow + t) % 7]!;
    const fitted = level + phi * trend;
    if (t >= 7) errors.push((x[t]! - fitted) * s);
    const prevLevel = level;
    level = alpha * x[t]! + (1 - alpha) * (level + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }
  level = Math.max(0, level);
  const sigma = errors.length >= 2 ? stdDev(errors) : Math.sqrt(Math.max(level, 0));

  const daily: number[] = [];
  const lower: number[] = [];
  const upper: number[] = [];
  let damp = 0;
  for (let h = 1; h <= horizon; h++) {
    damp += phi ** h;
    const s = seasonal[weekday(addDays(asOfDate, h - 1))]!;
    const point = Math.max(0, (level + damp * trend) * s * multiplier);
    const half = intervalZ * sigma * multiplier * Math.sqrt(1 + (h - 1) * alpha * alpha);
    daily.push(point);
    lower.push(Math.max(0, point - half));
    upper.push(point + half);
  }
  return {
    daily,
    lower,
    upper,
    meanDaily: mean(daily),
    sigma,
    trendPct30d: level > 0 ? (30 * trend * 100) / level : 0,
    seasonal,
    recentMean,
  };
}
