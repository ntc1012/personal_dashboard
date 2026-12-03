type Series = (number | null)[];
function period(n: number) {
  if (!Number.isInteger(n) || n < 1) throw new Error('Indicator period must be positive');
}
export function sma(values: number[], n: number): Series {
  period(n);
  return values.map((_, i) =>
    i < n - 1 ? null : values.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n,
  );
}
export function ema(values: number[], n: number): Series {
  period(n);
  let previous: number | null = null;
  return values.map((_, i) => {
    if (i < n - 1) return null;
    previous =
      previous === null
        ? values.slice(0, n).reduce((a, b) => a + b, 0) / n
        : values[i] * (2 / (n + 1)) + previous * (1 - 2 / (n + 1));
    return previous;
  });
}
export function rsi(values: number[], n = 14): Series {
  period(n);
  let gain = 0,
    loss = 0;
  return values.map((v, i) => {
    if (i === 0) return null;
    const d = v - values[i - 1];
    if (i <= n) {
      gain += Math.max(d, 0) / n;
      loss += Math.max(-d, 0) / n;
    } else {
      gain = (gain * (n - 1) + Math.max(d, 0)) / n;
      loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
    }
    return i < n ? null : loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
  });
}
export interface IndicatorOptions {
  sma?: number;
  ema?: number;
  rsi?: number;
  macd_fast?: number;
  macd_slow?: number;
  macd_signal?: number;
  bollinger?: number;
}
export function technicalSeries(
  values: number[] | { close: number }[],
  options: IndicatorOptions = {},
) {
  const closes = values.map((v) => (typeof v === 'number' ? v : v.close));
  if (closes.some((v) => !Number.isFinite(v))) throw new Error('Invalid indicator value');
  const fast = ema(closes, options.macd_fast ?? 12),
    slow = ema(closes, options.macd_slow ?? 26);
  const macd = closes.map((_, i) =>
    fast[i] === null || slow[i] === null ? null : fast[i]! - slow[i]!,
  );
  const compact = ema(
    macd.filter((v): v is number => v !== null),
    options.macd_signal ?? 9,
  );
  let cursor = 0;
  const signal = macd.map((v) => (v === null ? null : compact[cursor++]));
  const n = options.bollinger ?? 20,
    middle = sma(closes, n);
  const deviation = middle.map((m, i) =>
    m === null
      ? null
      : Math.sqrt(closes.slice(i - n + 1, i + 1).reduce((sum, v) => sum + (v - m) ** 2, 0) / n),
  );
  return {
    sma: sma(closes, options.sma ?? 20),
    ema: ema(closes, options.ema ?? 20),
    rsi: rsi(closes, options.rsi ?? 14),
    macd,
    signal,
    histogram: macd.map((v, i) => (v === null || signal[i] === null ? null : v - signal[i]!)),
    middle,
    upper: middle.map((v, i) => (v === null ? null : v + 2 * deviation[i]!)),
    lower: middle.map((v, i) => (v === null ? null : v - 2 * deviation[i]!)),
  };
}
