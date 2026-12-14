export interface WilsonInterval {
  wins: number;
  n: number;
  center: number;
  low: number;
  high: number;
}

const Z_95 = 1.959963984540054;

/**
 * Exact 95% Wilson score confidence interval for a binomial hit rate.
 */
export function wilsonInterval(wins: number, total: number, z = Z_95): WilsonInterval {
  if (!Number.isFinite(total) || total <= 0) {
    return { wins: 0, n: 0, center: 0, low: 0, high: 0 };
  }
  const n = Math.floor(total);
  const w = Math.max(0, Math.min(n, Math.floor(wins)));
  const p = w / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centerAdj = p + z2 / (2 * n);
  const radius = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));

  return {
    wins: w,
    n,
    center: p,
    low: Math.max(0, (centerAdj - radius) / denom),
    high: Math.min(1, (centerAdj + radius) / denom),
  };
}
